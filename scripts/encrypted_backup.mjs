// Windows launcher wraps a fresh 256-bit key with the current user's DPAPI profile.
import { createCipheriv, createDecipheriv, randomBytes, X509Certificate } from 'node:crypto';
import { spawn } from 'node:child_process';
import { createReadStream, createWriteStream } from 'node:fs';
import { readFile, writeFile, rm, stat, rename } from 'node:fs/promises';
import { join } from 'node:path';
import { pipeline } from 'node:stream/promises';

const [mode, dir, bin] = process.argv.slice(2);
if (!['backup', 'verify'].includes(mode) || process.platform !== 'win32')
  throw Error('Use windows_backup.ps1');
const key = Buffer.from(process.env.CP_BACKUP_KEY || '', 'base64');
delete process.env.CP_BACKUP_KEY;
if (key.length !== 32) throw Error('Missing archive key');
const archive = join(dir, 'database.dump.gcm'),
  meta = join(dir, 'metadata.json');
const roots = join(dir, 'public-ca.pem');
const baseEnv = {
  SystemRoot: process.env.SystemRoot,
  TEMP: process.env.TEMP,
  TMP: process.env.TMP,
  PATH: process.env.PATH,
};
function run(tool, args, env) {
  const proc = spawn(join(bin, tool + '.exe'), args, {
    windowsHide: true,
    env: { ...baseEnv, ...env },
    stdio: ['pipe', 'pipe', 'pipe'],
  });
  // No raw database diagnostics, query text or credentials in log output.
  let category = 'tool failure';
  proc.stderr.on('data', (data) => {
    const s = String(data);
    for (const word of [
      'SSL error',
      'certificate verify failed',
      'permission denied',
      'timeout',
      'password authentication failed',
      'server closed',
      'tenant or user not found',
      'connection failed',
      'operation not permitted',
      'unknown parameter',
      'invalid value',
      'connection refused',
      'not supported',
      'does not exist',
      'could not connect',
      'no matching',
      'could not translate',
    ])
      if (s.toLowerCase().includes(word.toLowerCase())) category = word;
    const m = s.match(/permission denied for (?:table|schema|relation|sequence) [a-z_]{1,54}/i);
    if (m) category = m[0];
  });
  const done = new Promise((resolve, reject) => {
    proc.once('error', () => reject(Error('Postgres tool missing')));
    proc.once('close', (code) => (code === 0 ? resolve() : reject(Error(tool + ' / ' + category))));
  });
  return { proc, done };
}
async function snapshot() {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  const response = await fetch(
    'https://supabase-downloads.s3-ap-southeast-1.amazonaws.com/prod/ssl/prod-ca-2021.crt',
    { signal: AbortSignal.timeout(12000) },
  );
  if (!response.ok) throw Error('Could not load Supabase CA');
  const ca = new X509Certificate(await response.text());
  if (
    !ca.ca ||
    ca.fingerprint256 !==
      '80:70:25:AD:50:D4:ED:21:9D:2C:9C:7D:29:9C:00:4F:82:4E:B0:0C:F7:F6:5A:FE:F6:07:D0:7B:72:E6:CA:FA'
  )
    throw Error('Review Supabase CA rotation');
  await writeFile(roots, ca.toString(), { flag: 'wx' });
  try {
    const { proc, done } = run(
      'pg_dump',
      [
        '--no-password',
        '--role=postgres',
        '--format=custom',
        '--lock-wait-timeout=5s',
        '--schema=public',
        '--schema=private',
        '--schema=auth',
        '--schema=storage',
        '--exclude-table=auth.schema_migrations',
        '--exclude-table=storage.migrations',
        '--exclude-table-data=auth.sessions',
        '--exclude-table-data=auth.refresh_tokens',
        '--exclude-table-data=auth.flow_state',
        '--exclude-table-data=auth.one_time_tokens',
        '--exclude-table-data=auth.mfa_challenges',
      ],
      {
        PGHOST: process.env.PGHOST,
        PGPORT: process.env.PGPORT,
        PGUSER: process.env.PGUSER,
        PGDATABASE: process.env.PGDATABASE,
        PGPASSWORD: process.env.PGPASSWORD,
        PGSSLMODE: 'verify-full',
        PGSSLROOTCERT: roots,
        PGCONNECT_TIMEOUT: '12',
        PGOPTIONS: '-c default_transaction_read_only=on',
      },
    );
    proc.stdin.end();
    await Promise.all([
      done,
      pipeline(proc.stdout, cipher, createWriteStream(archive + '.part', { flags: 'wx' })),
    ]);
    await writeFile(
      meta,
      JSON.stringify({ iv: iv.toString('base64'), tag: cipher.getAuthTag().toString('base64') }),
      { flag: 'wx' },
    );
    await rename(archive + '.part', archive);
  } finally {
    await rm(roots, { force: true });
  }
}
if (mode === 'backup') await snapshot();
const { iv, tag } = JSON.parse(await readFile(meta, 'utf8'));
function decoder() {
  const d = createDecipheriv('aes-256-gcm', key, Buffer.from(iv, 'base64'));
  d.setAuthTag(Buffer.from(tag, 'base64'));
  return d;
}
// Authenticate every byte before giving the decrypted archive to the local parser.
for await (const chunk of createReadStream(archive).pipe(decoder())) {
  void chunk;
}
for (const args of [['--list'], ['--file=NUL', '--no-owner', '--no-acl']]) {
  const { proc, done } = run('pg_restore', args, {});
  let list = '';
  proc.stdout.on('data', (data) => {
    if (args[0] === '--list') list += data.toString();
  });
  // --list stops reading at the end of the table of contents. The second pass must consume the entire archive.
  const feed = pipeline(createReadStream(archive), decoder(), proc.stdin).catch((e) => {
    if (args[0] !== '--list' || !['EOF', 'EPIPE', 'ERR_STREAM_PREMATURE_CLOSE'].includes(e.code))
      throw e;
  });
  await Promise.all([done, feed]);
  if (args[0] === '--list') {
    const tables = list.split('\n').filter((row) => row.includes(' TABLE DATA '));
    for (const name of [
      'auth users',
      'public profiles',
      'public entitlements',
      'public water_logs',
      'public rooms',
    ])
      if (!tables.some((t) => t.includes('TABLE DATA ' + name + ' ')))
        throw Error('Missing required table');
    console.log('Archive table-data entries', tables.length);
  }
}
console.log('Verified encrypted bytes', (await stat(archive)).size);
key.fill(0);
