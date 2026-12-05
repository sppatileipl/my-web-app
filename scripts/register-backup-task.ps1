<#
  Creates (or replaces) a Windows scheduled task named "TestLab nightly backup" that runs
  backup.ps1 (Windows install) or backup-docker.ps1 (Docker install) every night.
  Run once, from an administrator PowerShell in the project root:
    powershell -ExecutionPolicy Bypass -File .\scripts\register-backup-task.ps1 -Destination "D:\TestLab-Backups"
    powershell -ExecutionPolicy Bypass -File .\scripts\register-backup-task.ps1 -Destination "D:\TestLab-Backups" -Docker -KeepLast 14

  The task runs as the current user, only when that user is signed in, unless you change it in Task Scheduler.
  Windows install: create %APPDATA%\postgresql\pgpass.conf for this user first (see docs/DEPLOYMENT.md).
  Check the first run in Task Scheduler (Last Run Result 0x0) and that a new dated folder appeared.
#>
param(
  [Parameter(Mandatory = $true)][string]$Destination,
  [string]$At = '01:30',
  [switch]$Docker,
  [int]$KeepLast = 0
)
$ErrorActionPreference = 'Stop'
$root = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path

if ($Docker) {
  $script = Join-Path $PSScriptRoot 'backup-docker.ps1'
  $extra = " -KeepLast $KeepLast"
} else {
  $script = Join-Path $PSScriptRoot 'backup.ps1'
  if ($KeepLast -gt 0) { Write-Warning 'backup.ps1 never deletes old backups; -KeepLast is ignored. Watch the disk space.' }
  $extra = ''
}
$log = Join-Path $Destination 'backup-task.log'
New-Item -ItemType Directory -Force -Path $Destination | Out-Null

$arguments = "-NoProfile -ExecutionPolicy Bypass -Command `"& '$script' -Destination '$Destination'$extra *>> '$log'; exit `$LASTEXITCODE`""
$action = New-ScheduledTaskAction -Execute 'powershell.exe' -Argument $arguments -WorkingDirectory $root
$trigger = New-ScheduledTaskTrigger -Daily -At $At
$settings = New-ScheduledTaskSettingsSet -StartWhenAvailable -ExecutionTimeLimit (New-TimeSpan -Hours 2)
Register-ScheduledTask -TaskName 'TestLab nightly backup' -Action $action -Trigger $trigger -Settings $settings `
  -Description 'TestLab database and uploaded files backup' -Force | Out-Null

Write-Host "Scheduled 'TestLab nightly backup' daily at $At. Output goes to $log"
Write-Host "Run it now to test:  Start-ScheduledTask -TaskName 'TestLab nightly backup'"
