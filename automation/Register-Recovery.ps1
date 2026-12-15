# Run interactively in the office checkout after the check-only and session tests.
param([switch]$Activate)
$ErrorActionPreference='Stop'
$repo=(Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$node=(Get-Command node -CommandType Application).Source
$script=(Join-Path $PSScriptRoot 'recovery.mjs')
Push-Location $repo
try { $state=& $node $script; if ($LASTEXITCODE -ne 0) { throw 'Recovery check failed.' } }
finally { Pop-Location }
if (!$Activate) { Write-Output "Check only: $state"; return }
if ($state -ne 'eligible') { throw "Recovery is not eligible: $state" }
$name='Corex ERP recovery'
if (Get-ScheduledTask -TaskName $name -ErrorAction SilentlyContinue) { throw 'Inspect the existing task before changing registration.' }
$identity=[System.Security.Principal.WindowsIdentity]::GetCurrent().Name
$action=New-ScheduledTaskAction -Execute $node -Argument ('"'+$script+'" --run') -WorkingDirectory $repo
$hourly=New-ScheduledTaskTrigger -Once -At (Get-Date).AddMinutes(1) -RepetitionInterval (New-TimeSpan -Hours 1)
$logon=New-ScheduledTaskTrigger -AtLogOn -User $identity
$settings=New-ScheduledTaskSettingsSet -MultipleInstances IgnoreNew -StartWhenAvailable -ExecutionTimeLimit ([TimeSpan]::Zero)
Register-ScheduledTask -TaskName $name -Action $action -Trigger @($hourly,$logon) -Settings $settings -User $identity -RunLevel Limited
