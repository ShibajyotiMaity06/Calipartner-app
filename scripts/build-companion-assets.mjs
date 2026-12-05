import { execFileSync } from 'node:child_process';
import { createHash, createHmac } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const MAX_CLIP_BYTES = 150 * 1024;
const MAX_POSTER_BYTES = 20 * 1024;
const MAX_BUNDLED_TOTAL_BYTES = 1500 * 1024;
const MANIFEST_VERSION = 1;
const TILE_BG_HEX = '0x241E18';
const COLORKEY_BG_HEX = '0x0C0B04';

const CHARACTER_SPECS = [
  {
    id: 'ember',
    name: 'Ember',
    species: 'Red fox',
    trait: 'Quick and curious',
    shortDesc: 'Ember hops along when you log steps and sprints when you run.',
    squadDesc: 'Ember sets the pace and keeps streaks moving fast.',
    bundled: true,
    isFree: true,
    priceInrMinor: 0,
    priceUsdMinor: 0,
    storeProductId: null,
    states: {
      idle: {
        prefix: 'Generating_video_animation_instr',
        suffix: '_c55fc2a2_1080p.mp4',
        loop: true,
        durationMs: 2800,
        speed: 1,
        posterAtSec: 0.8,
        returnTo: null,
      },
      water: {
        prefix: 'Character_drinking_from_water_bo',
        suffix: '_bc488ef8_1080p.mp4',
        loop: false,
        durationMs: 2800,
        speed: 1,
        posterAtSec: 1.2,
        returnTo: 'idle',
      },
      steps: {
        prefix: 'Character_generating_walk_cycle_',
        suffix: '_41f50f3c_1080p.mp4',
        loop: true,
        durationMs: 2600,
        speed: 1,
        posterAtSec: 0.9,
        returnTo: null,
      },
      run: {
        prefix: 'Character_jogging_in_place_anima',
        suffix: '_424b9761_1080p.mp4',
        loop: true,
        durationMs: 2400,
        speed: 1,
        posterAtSec: 0.9,
        returnTo: null,
      },
    },
  },
  {
    id: 'marlo',
    name: 'Marlo',
    species: 'Sea otter',
    trait: 'Playful',
    shortDesc: 'Marlo cheers every step goal and splashes happily with each glass of water.',
    squadDesc: 'Marlo brings playful momentum to daily group check-ins.',
    bundled: false,
    isFree: false,
    priceInrMinor: 19900,
    priceUsdMinor: 400,
    storeProductId: 'companion_marlo',
    states: {
      idle: {
        prefix: 'Animated_character_gentle_breath',
        suffix: '_3a72121d_1080p.mp4',
        loop: true,
        durationMs: 2800,
        speed: 1,
        posterAtSec: 0.8,
        returnTo: null,
      },
      water: {
        prefix: 'Vector_bottle_lifting_and_sippin',
        suffix: '_f1668be9_1080p.mp4',
        loop: false,
        durationMs: 2800,
        speed: 1,
        posterAtSec: 1.2,
        returnTo: 'idle',
      },
      steps: {
        prefix: 'Animated_character_jogging_in_place',
        suffix: '_af6dba59_1080p.mp4',
        loop: true,
        durationMs: 2800,
        speed: 1,
        posterAtSec: 0.9,
        returnTo: null,
      },
      run: {
        prefix: 'Animated_character_jogging_in_place',
        suffix: '_af6dba59_1080p.mp4',
        loop: true,
        durationMs: 2200,
        speed: 1.35,
        posterAtSec: 0.7,
        returnTo: null,
      },
    },
  },
  {
    id: 'bean',
    name: 'Bean',
    species: 'Capybara',
    trait: 'Calm',
    shortDesc: 'Bean takes it slow and steady, and lounges happily with every glass of water.',
    squadDesc: 'Bean is calm and unbothered, and likes steady weeks.',
    bundled: false,
    isFree: false,
    priceInrMinor: 19900,
    priceUsdMinor: 400,
    storeProductId: 'companion_bean',
    states: {
      idle: {
        prefix: 'Animated_character_breathing_and',
        suffix: '_42e93894_1080p.mp4',
        loop: true,
        durationMs: 2800,
        speed: 1,
        posterAtSec: 0.8,
        returnTo: null,
      },
      water: {
        prefix: 'Bottle_animation_with_water_sips',
        suffix: '_0939dffa_1080p.mp4',
        loop: false,
        durationMs: 2800,
        speed: 1,
        posterAtSec: 1.2,
        returnTo: 'idle',
      },
      steps: {
        prefix: 'Animated_character_walking_in_place',
        suffix: '_9265213a_1080p.mp4',
        loop: true,
        durationMs: 2800,
        speed: 1,
        posterAtSec: 0.9,
        returnTo: null,
      },
      run: {
        prefix: 'Animated_character_walking_in_place',
        suffix: '_9265213a_1080p.mp4',
        loop: true,
        durationMs: 2200,
        speed: 1.35,
        posterAtSec: 0.7,
        returnTo: null,
      },
    },
  },
];

function parseArg(flag, fallback) {
  const idx = process.argv.indexOf(flag);
  if (idx !== -1 && process.argv[idx + 1]) {
    return process.argv[idx + 1];
  }
  return fallback;
}

function findRawFile(dir, prefix, suffix) {
  const candidates = fs
    .readdirSync(dir)
    .filter((name) => name.startsWith(prefix) && name.endsWith(suffix));
  if (candidates.length === 0) {
    throw new Error(`Missing raw clip matching ${prefix}*${suffix} in ${dir}`);
  }
  return path.join(dir, candidates[0]);
}

function sha256File(filePath) {
  return createHash('sha256').update(fs.readFileSync(filePath)).digest('hex');
}

function encodeClipWithBudget(inputPath, outMp4, spec) {
  const durationSec = (spec.durationMs / 1000).toFixed(2);
  const ptsFactor = (1 / spec.speed).toFixed(4);
  const filterGraph = [
    `[0:v]setpts=${ptsFactor}*PTS,fps=15,crop=960:960:(iw-960)/2:(ih-960)/2,scale=320:320:flags=lanczos,colorkey=${COLORKEY_BG_HEX}:0.06:0.04[fg]`,
    `color=c=${TILE_BG_HEX}:s=320x320:r=15:d=${durationSec}[bg]`,
    `[bg][fg]overlay=shortest=1:format=auto,format=yuv420p[out]`,
  ].join(';');

  for (const crf of [28, 30, 32, 34, 36]) {
    execFileSync(
      'ffmpeg',
      [
        '-v',
        'error',
        '-y',
        '-i',
        inputPath,
        '-t',
        durationSec,
        '-filter_complex',
        filterGraph,
        '-map',
        '[out]',
        '-an',
        '-c:v',
        'libx264',
        '-preset',
        'slow',
        '-profile:v',
        'baseline',
        '-level',
        '3.1',
        '-crf',
        String(crf),
        '-movflags',
        '+faststart',
        outMp4,
      ],
      { stdio: 'pipe' },
    );

    const bytes = fs.statSync(outMp4).size;
    if (bytes <= MAX_CLIP_BYTES) {
      return { bytes, crf };
    }
  }

  const finalBytes = fs.statSync(outMp4).size;
  throw new Error(
    `Clip ${path.basename(outMp4)} exceeded ${MAX_CLIP_BYTES} byte budget (${finalBytes} bytes)`,
  );
}

function encodePoster(inputMp4, outWebp, atSec) {
  for (const quality of [82, 72, 60]) {
    execFileSync(
      'ffmpeg',
      [
        '-v',
        'error',
        '-y',
        '-ss',
        String(atSec),
        '-i',
        inputMp4,
        '-vframes',
        '1',
        '-c:v',
        'libwebp',
        '-lossless',
        '0',
        '-compression_level',
        '6',
        '-q:v',
        String(quality),
        outWebp,
      ],
      { stdio: 'pipe' },
    );
    const bytes = fs.statSync(outWebp).size;
    if (bytes <= MAX_POSTER_BYTES) {
      return bytes;
    }
  }
  const finalBytes = fs.statSync(outWebp).size;
  throw new Error(
    `Poster ${path.basename(outWebp)} exceeded ${MAX_POSTER_BYTES} byte budget (${finalBytes} bytes)`,
  );
}

function hmac(key, data) {
  return createHmac('sha256', key).update(data).digest();
}

function sha256Hex(buf) {
  return createHash('sha256').update(buf).digest('hex');
}

async function putR2Object(key, body, contentType, creds) {
  const { accountId, bucket, accessKeyId, secretAccessKey } = creds;
  const host = `${accountId}.r2.cloudflarestorage.com`;
  const encodedPath = `/${bucket}/${key.split('/').map(encodeURIComponent).join('/')}`;
  const now = new Date();
  const amzDate = now.toISOString().replace(/[:-]|\.\d{3}/g, '');
  const dateStamp = amzDate.slice(0, 8);
  const payloadHash = sha256Hex(body);

  const canonicalHeaders =
    `content-type:${contentType}\n` +
    `host:${host}\n` +
    `x-amz-content-sha256:${payloadHash}\n` +
    `x-amz-date:${amzDate}\n`;
  const signedHeaders = 'content-type;host;x-amz-content-sha256;x-amz-date';
  const canonicalRequest = [
    'PUT',
    encodedPath,
    '',
    canonicalHeaders,
    signedHeaders,
    payloadHash,
  ].join('\n');

  const scope = `${dateStamp}/auto/s3/aws4_request`;
  const stringToSign = [
    'AWS4-HMAC-SHA256',
    amzDate,
    scope,
    sha256Hex(Buffer.from(canonicalRequest)),
  ].join('\n');
  const kDate = hmac(Buffer.from(`AWS4${secretAccessKey}`, 'utf8'), dateStamp);
  const kRegion = hmac(kDate, 'auto');
  const kService = hmac(kRegion, 's3');
  const kSigning = hmac(kService, 'aws4_request');
  const signature = createHmac('sha256', kSigning).update(stringToSign).digest('hex');

  const auth = `AWS4-HMAC-SHA256 Credential=${accessKeyId}/${scope}, SignedHeaders=${signedHeaders}, Signature=${signature}`;
  const res = await fetch(`https://${host}${encodedPath}`, {
    method: 'PUT',
    headers: {
      'Content-Type': contentType,
      'x-amz-content-sha256': payloadHash,
      'x-amz-date': amzDate,
      Authorization: auth,
    },
    body,
  });
  if (!res.ok) {
    throw new Error(`R2 upload failed for ${key}: ${res.status} ${await res.text()}`);
  }
}

async function main() {
  const inputDir = parseArg(
    '--input-dir',
    process.env.COMPANION_RAW_DIR || path.join(os.homedir(), 'Downloads'),
  );
  const uploadR2 = process.argv.includes('--upload-r2');
  const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const bundledDir = path.join(repoRoot, 'app', 'assets', 'companions');
  const r2StageDir = path.join(repoRoot, 'app', 'build', 'companions-r2', `v${MANIFEST_VERSION}`);

  fs.mkdirSync(bundledDir, { recursive: true });
  fs.mkdirSync(r2StageDir, { recursive: true });

  const report = [];
  const manifest = {
    version: MANIFEST_VERSION,
    generatedAt: new Date().toISOString(),
    tileBackgroundHex: '#241E18',
    characters: {},
  };

  let bundledTotalBytes = 0;

  for (const charSpec of CHARACTER_SPECS) {
    const statesOut = {};
    for (const [stateName, stateSpec] of Object.entries(charSpec.states)) {
      const rawFile = findRawFile(inputDir, stateSpec.prefix, stateSpec.suffix);
      const mp4Name = `${charSpec.id}_${stateName}.mp4`;
      const webpName = `${charSpec.id}_${stateName}.webp`;
      const r2Key = `companions/v${MANIFEST_VERSION}/${mp4Name}`;
      const targetMp4 = charSpec.bundled
        ? path.join(bundledDir, mp4Name)
        : path.join(r2StageDir, mp4Name);
      const targetWebp = path.join(bundledDir, webpName);

      const { bytes: mp4Bytes, crf } = encodeClipWithBudget(rawFile, targetMp4, stateSpec);
      const posterBytes = encodePoster(targetMp4, targetWebp, stateSpec.posterAtSec);
      const sha256 = sha256File(targetMp4);

      if (charSpec.bundled) {
        bundledTotalBytes += mp4Bytes;
      }
      bundledTotalBytes += posterBytes;

      statesOut[stateName] = {
        file: charSpec.bundled ? mp4Name : r2Key,
        poster: webpName,
        loop: stateSpec.loop,
        durationMs: stateSpec.durationMs,
        returnTo: stateSpec.returnTo,
        sizeBytes: mp4Bytes,
        posterSizeBytes: posterBytes,
        sha256,
        bundled: charSpec.bundled,
      };

      report.push({
        character: charSpec.id,
        state: stateName,
        bundled: charSpec.bundled ? 'app' : 'r2',
        crf,
        mp4KB: (mp4Bytes / 1024).toFixed(1),
        posterKB: (posterBytes / 1024).toFixed(1),
        sha256: sha256.slice(0, 12),
      });
    }

    manifest.characters[charSpec.id] = {
      id: charSpec.id,
      name: charSpec.name,
      species: charSpec.species,
      trait: charSpec.trait,
      shortDesc: charSpec.shortDesc,
      squadDesc: charSpec.squadDesc,
      bundled: charSpec.bundled,
      isFree: charSpec.isFree,
      priceInrMinor: charSpec.priceInrMinor,
      priceUsdMinor: charSpec.priceUsdMinor,
      storeProductId: charSpec.storeProductId,
      states: statesOut,
    };
  }

  const manifestJson = `${JSON.stringify(manifest, null, 2)}\n`;
  fs.writeFileSync(path.join(bundledDir, 'manifest.json'), manifestJson, 'utf8');
  fs.writeFileSync(path.join(r2StageDir, 'manifest.json'), manifestJson, 'utf8');
  bundledTotalBytes += Buffer.byteLength(manifestJson, 'utf8');

  console.table(report);
  console.log(
    `Total bundled companion asset size: ${(bundledTotalBytes / 1024).toFixed(1)} KB (budget ${(MAX_BUNDLED_TOTAL_BYTES / 1024).toFixed(0)} KB)`,
  );

  if (bundledTotalBytes > MAX_BUNDLED_TOTAL_BYTES) {
    throw new Error(
      `Bundled assets (${bundledTotalBytes} bytes) exceeded ${(MAX_BUNDLED_TOTAL_BYTES / 1024).toFixed(0)} KB budget!`,
    );
  }

  if (uploadR2) {
    const accountId = process.env.R2_ACCOUNT_ID;
    const bucket = process.env.R2_CHAT_BUCKET || 'calipartner-chat-private';
    const accessKeyId = process.env.R2_ACCESS_KEY_ID;
    const secretAccessKey = process.env.R2_SECRET_ACCESS_KEY;
    if (!accountId || !accessKeyId || !secretAccessKey) {
      throw new Error(
        'Missing R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, or R2_SECRET_ACCESS_KEY env vars for --upload-r2',
      );
    }
    for (const file of fs.readdirSync(r2StageDir)) {
      const full = path.join(r2StageDir, file);
      const key = `companions/v${MANIFEST_VERSION}/${file}`;
      const contentType = file.endsWith('.mp4') ? 'video/mp4' : 'application/json';
      await putR2Object(key, fs.readFileSync(full), contentType, {
        accountId,
        bucket,
        accessKeyId,
        secretAccessKey,
      });
      console.log(`Uploaded ${key}`);
    }
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
