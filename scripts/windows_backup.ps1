# Local, encrypted backup for the linked project. Requires the Windows credential and PostgreSQL 17 tools.
param(
  [Parameter(Mandatory=$true)][string]$PgBin,
  [string]$VerifyDirectory
)
$ErrorActionPreference='Stop'
$bin=(Resolve-Path -LiteralPath $PgBin).Path
$project=(Get-Content supabase/.temp/project-ref -Raw).Trim()
if ($project -notmatch '^[a-z0-9]{20}$') { throw 'Expected a linked Supabase project' }
$root=Join-Path $env:LOCALAPPDATA "CaliPartner/Backups/$project"
if ($VerifyDirectory) {
  $dir=(Resolve-Path -LiteralPath $VerifyDirectory).Path
  if (-not $dir.StartsWith([System.IO.Path]::GetFullPath($root)+'\',[StringComparison]::OrdinalIgnoreCase)) {throw 'Use a local CaliPartner backup directory'}
} else {
  $dir=Join-Path $root ([datetime]::UtcNow.ToString('yyyyMMddTHHmmssfffZ'))
  New-Item -ItemType Directory -Path $dir | Out-Null
}
$keyFile=Join-Path $dir 'key.dpapi'
$wrappedNames=@('PGUSER','PGHOST','PGPASSWORD','PGPORT','PGDATABASE','SUPABASE_ACCESS_TOKEN','CP_BACKUP_KEY')
$old=@{}
foreach ($name in $wrappedNames) { $old[$name]=[Environment]::GetEnvironmentVariable($name) }
try {
  if (-not $VerifyDirectory) {
    if (-not ('CaliSupabaseCredential' -as [type])) {
      Add-Type -Path (Join-Path $env:LOCALAPPDATA 'CaliPartner/SupabaseCredential.cs')
    }
    $env:SUPABASE_ACCESS_TOKEN=[CaliSupabaseCredential]::Read()
    # Read temporary login details from the linked CLI in memory. Never execute its shell output.
    $ErrorActionPreference='Continue'
    $lines=(& .\node_modules\.bin\supabase.cmd db dump --linked --dry-run 2>$null)
    $code=$LASTEXITCODE
    $ErrorActionPreference='Stop'
    if ($code -ne 0) { throw 'Could not obtain a temporary database login' }
    $settings=@{}
    foreach($line in $lines) {
      if($line -match '^(?:export )?(PGHOST|PGPORT|PGDATABASE|PGUSER|PGPASSWORD)=["'']([^"'']+)["'']$') {
        $settings[$Matches[1]]=$Matches[2]
      }
    }
    $env:SUPABASE_ACCESS_TOKEN=$null
    $lines=$null
    if ($settings.Count -ne 5 -or $settings.PGHOST -notmatch '^(?:[a-z0-9-]+[.]pooler[.]supabase[.]com|db[.][a-z0-9]+[.]supabase[.]co)$' -or
       ($settings.PGUSER -notlike "*.$project" -and $settings.PGHOST -ne "db.$project.supabase.co")) { throw 'Unexpected linked database settings' }
    foreach ($name in $settings.Keys) { [Environment]::SetEnvironmentVariable($name,$settings[$name]) }
    $bytes=New-Object byte[] 32
    $rng=[Security.Cryptography.RandomNumberGenerator]::Create()
    try { $rng.GetBytes($bytes) } finally { $rng.Dispose() }
    ConvertTo-SecureString ([Convert]::ToBase64String($bytes)) -AsPlainText -Force | Export-Clixml -LiteralPath $keyFile
  }
  $env:CP_BACKUP_KEY=[Net.NetworkCredential]::new('backup',(Import-Clixml -LiteralPath $keyFile)).Password
  $mode=if ($VerifyDirectory) {'verify'} else {'backup'}
  node "$PSScriptRoot/encrypted_backup.mjs" $mode $dir $bin
  if ($LASTEXITCODE -ne 0) { throw 'Backup verification did not complete' }
  Write-Output "Verified local archive $dir"
} finally {
  foreach ($name in $wrappedNames) { [Environment]::SetEnvironmentVariable($name,$old[$name]) }
}
