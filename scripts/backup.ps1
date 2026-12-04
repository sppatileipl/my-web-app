<#
  Backs up the TestLab database and uploaded files into a new dated folder.
  Run from PowerShell:
    powershell -ExecutionPolicy Bypass -File .\scripts\backup.ps1 -Destination "D:\TestLab-Backups"

  The database password is NOT stored here. pg_dump asks for it, or reads it from the PostgreSQL
  password file (%APPDATA%\postgresql\pgpass.conf) for unattended runs.
  This script deletes nothing. It does not copy backend\.env; keep that separately and securely.
#>
param(
  [Parameter(Mandatory = $true)][string]$Destination,
  [string]$PgBin = 'C:\Program Files\PostgreSQL\16\bin',
  [string]$DbHost = 'localhost',
  [int]$DbPort = 5432,
  [string]$DbName = 'testlab',
  [string]$DbUser = 'testlab',
  # Set this if UPLOAD_DIR in backend\.env is not the default.
  [string]$UploadDir = ''
)
$ErrorActionPreference = 'Stop'

if (-not $UploadDir) { $UploadDir = Join-Path $PSScriptRoot '..\backend\storage\uploads' }
$pgDump = Join-Path $PgBin 'pg_dump.exe'
$pgRestore = Join-Path $PgBin 'pg_restore.exe'
if (-not (Test-Path -LiteralPath $pgDump)) { throw "pg_dump.exe not found in $PgBin. Use -PgBin." }
if (-not (Test-Path -LiteralPath $UploadDir)) { throw "Upload folder not found: $UploadDir. Use -UploadDir." }

$target = Join-Path $Destination ('testlab-' + (Get-Date -Format 'yyyy-MM-dd_HHmmss'))
New-Item -ItemType Directory -Path $target | Out-Null

# The database is saved first: files uploaded during the backup are then extra, never missing.
$dump = Join-Path $target 'database.dump'
& $pgDump -h $DbHost -p $DbPort -U $DbUser -Fc -f $dump $DbName
if ($LASTEXITCODE -ne 0) { throw 'The database backup FAILED. Do not rely on this backup folder.' }

# Confirms that the dump file can be read. It does not replace a test restore.
& $pgRestore --list $dump | Out-Null
if ($LASTEXITCODE -ne 0) { throw 'The database dump cannot be read. Do not rely on this backup folder.' }

# robocopy exit codes below 8 mean success.
robocopy $UploadDir (Join-Path $target 'uploads') /E /R:2 /W:5 /NP /NFL /NDL
if ($LASTEXITCODE -ge 8) { throw 'Copying the uploaded files FAILED. Do not rely on this backup folder.' }

Write-Host "Backup completed: $target"
exit 0
