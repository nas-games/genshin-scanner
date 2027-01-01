<#
.SYNOPSIS
    Manage Windows Task Scheduler auto-start for Paimon Live Guide (RunLevel Highest).

.DESCRIPTION
    Because PaimonLiveGuide.exe requests Administrator elevation (requireAdministrator)
    so GenshinScanner inputs reach the elevated game window, standard Windows Startup
    folder shortcuts cannot launch it silently at logon. This script registers, checks,
    or removes a per-user Scheduled Task running at logon with RunLevel Highest.

.PARAMETER Action
    Install, Remove, or Status (default: Status).
#>
param(
    [ValidateSet("Install", "Remove", "Status")]
    [string]$Action = "Status",
    [string]$TaskName = "Paimon Live Guide"
)

$ErrorActionPreference = "Stop"
$srcDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$repoRoot = Resolve-Path (Join-Path $srcDir "..\..") | Select-Object -ExpandProperty Path
$exePath = Join-Path $repoRoot "tools\PaimonLiveGuide\PaimonLiveGuide.exe"
$workDir = Split-Path -Parent $exePath

switch ($Action) {
    "Status" {
        $task = Get-ScheduledTask -TaskName $TaskName -ErrorAction SilentlyContinue
        if ($null -eq $task) {
            Write-Host "Task '$TaskName' is NOT registered."
            exit 0
        }
        $info = Get-ScheduledTaskInfo -TaskName $TaskName
        Write-Host "Task '$TaskName' IS registered."
        Write-Host "  State:      $($task.State)"
        Write-Host "  RunLevel:   $($task.Principal.RunLevel)"
        Write-Host "  Executable: $($task.Actions[0].Execute)"
        Write-Host "  LastRun:    $($info.LastRunTime)"
        Write-Host "  LastResult: $($info.LastTaskResult)"
    }

    "Install" {
        if (-not (Test-Path $exePath)) {
            throw "PaimonLiveGuide.exe not found at $exePath. Run tools\PaimonLiveGuide_src\build.ps1 first."
        }
        $userId = "$env:USERDOMAIN\$env:USERNAME"
        $taskAction = New-ScheduledTaskAction -Execute $exePath -WorkingDirectory $workDir
        $trigger = New-ScheduledTaskTrigger -AtLogOn -User $userId
        $principal = New-ScheduledTaskPrincipal -UserId $userId -LogonType Interactive -RunLevel Highest
        $settings = New-ScheduledTaskSettingsSet `
            -AllowStartIfOnBatteries `
            -DontStopIfGoingOnBatteries `
            -ExecutionTimeLimit ([TimeSpan]::Zero) `
            -MultipleInstances IgnoreNew

        Register-ScheduledTask `
            -TaskName $TaskName `
            -Action $taskAction `
            -Trigger $trigger `
            -Principal $principal `
            -Settings $settings `
            -Description "Launches Paimon Live Guide system tray app elevated at logon." `
            -Force | Out-Null

        Write-Host "Registered Scheduled Task '$TaskName' for $userId (RunLevel Highest) -> $exePath"
        Write-Host "Tip: Run this script from an elevated PowerShell prompt if access is denied."
    }

    "Remove" {
        $task = Get-ScheduledTask -TaskName $TaskName -ErrorAction SilentlyContinue
        if ($null -eq $task) {
            Write-Host "Task '$TaskName' is not registered (nothing to remove)."
            exit 0
        }
        Unregister-ScheduledTask -TaskName $TaskName -Confirm:$false
        Write-Host "Removed Scheduled Task '$TaskName'."
    }
}
