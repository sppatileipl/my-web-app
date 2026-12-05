<#
  Backs up the TestLab database and uploaded files from the Docker setup into a new dated folder.
  Run from PowerShell in the project root (where docker-compose.yml is):
    powershell -ExecutionPolicy Bypass -File .\scripts\backup-docker.ps1 -Destination "D:\TestLab-Backups"

  No password is needed or stored: pg_dump runs inside the database container.
  Old backups are kept unless you pass -KeepLast (for example -KeepLast 14).
  It does not copy .env; keep that separately and securely.
#>
param(
  [Parameter(Mandatory = $true)][string]$Destination,
  # 0 keeps every backup. Otherwise only the newest N testlab-docker-* folders are kept.
  [int]$KeepLast = 0
)
$ErrorActionPreference = 'Stop'
Set-Location (Join-Path $PSScriptRoot '..')

$target = Join-Path $Destination ('testlab-docker-' + (Get-Date -Format 'yyyy-MM-dd_HHmmss'))
New-Item -ItemType Directory -Path $target | Out-Null
$inContainer = '/tmp/testlab-backup.dump'

# The database is saved first: files uploaded during the backup are then extra, never missing.
# The dump is written inside the container and copied out, because PowerShell 5.1 damages binary pipe output.
docker compose exec -T db pg_dump -U testlab -Fc -f $inContainer testlab
if ($LASTEXITCODE -ne 0) { throw 'The database backup FAILED. Do not rely on this backup folder.' }
docker compose exec -T db pg_restore --list $inContainer | Out-Null
if ($LASTEXITCODE -ne 0) { throw 'The database dump cannot be read. Do not rely on this backup folder.' }
docker compose cp "db:$inContainer" (Join-Path $target 'database.dump')
if ($LASTEXITCODE -ne 0) { throw 'Copying the database dump FAILED. Do not rely on this backup folder.' }
docker compose exec -T db rm -f $inContainer | Out-Null

docker compose cp backend:/app/storage/uploads (Join-Path $target 'uploads')
if ($LASTEXITCODE -ne 0) { throw 'Copying the uploaded files FAILED. Do not rely on this backup folder.' }

Write-Host "Backup completed: $target"

if ($KeepLast -gt 0) {
  # Only folders this script made are considered, newest first by their dated name.
  Get-ChildItem -LiteralPath $Destination -Directory -Filter 'testlab-docker-*' |
    Where-Object { $_.Name -match '^testlab-docker-\d{4}-\d{2}-\d{2}_\d{6}$' } |
    Sort-Object Name -Descending | Select-Object -Skip $KeepLast |
    ForEach-Object { Write-Host "Removing old backup: $($_.FullName)"; Remove-Item -LiteralPath $_.FullName -Recurse -Force }
}
exit 0
