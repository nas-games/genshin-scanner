<#
.SYNOPSIS
    Compiles Paimon Live Guide (Windows system tray app) into tools\PaimonLiveGuide\PaimonLiveGuide.exe
    using the built-in .NET Framework csc.exe compiler (zero external SDK or NuGet dependencies).
#>
param(
    [string]$OutDir = ""
)

$ErrorActionPreference = "Stop"
$srcDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$repoRoot = Resolve-Path (Join-Path $srcDir "..\..") | Select-Object -ExpandProperty Path
if ([string]::IsNullOrWhiteSpace($OutDir)) {
    $OutDir = Join-Path $repoRoot "tools\PaimonLiveGuide"
}

$csc = "C:\Windows\Microsoft.NET\Framework64\v4.0.30319\csc.exe"
if (-not (Test-Path $csc)) {
    throw "csc.exe not found at $csc"
}

$icoPath = Join-Path $srcDir "assets\paimon_live_guide.ico"
if (-not (Test-Path $icoPath)) {
    throw "App icon not found at $icoPath"
}

$pngPath = Join-Path $srcDir "assets\paimon_live_guide.png"
if (-not (Test-Path $pngPath)) {
    throw "App PNG icon not found at $pngPath"
}

New-Item -ItemType Directory -Force -Path $OutDir | Out-Null
$outExe = Join-Path $OutDir "PaimonLiveGuide.exe"

$sources = @(
    (Join-Path $srcDir "AssemblyInfo.cs"),
    (Join-Path $srcDir "AppLog.cs"),
    (Join-Path $srcDir "MenuIcons.cs"),
    (Join-Path $srcDir "DarkMenuRenderer.cs"),
    (Join-Path $srcDir "ServiceManager.cs"),
    (Join-Path $srcDir "ScannerLauncher.cs"),
    (Join-Path $srcDir "InstallExtensionForm.cs"),
    (Join-Path $srcDir "TrayAppContext.cs"),
    (Join-Path $srcDir "Program.cs")
)

$manifest = Join-Path $srcDir "app.manifest"

& $csc `
    /nologo `
    /target:winexe `
    /platform:anycpu `
    /optimize+ `
    /out:$outExe `
    "/win32icon:$icoPath" `
    "/win32manifest:$manifest" `
    "/resource:$pngPath,paimon_live_guide.png" `
    /r:System.dll `
    /r:System.Core.dll `
    /r:System.Drawing.dll `
    /r:System.Management.dll `
    /r:System.Windows.Forms.dll `
    /r:System.Web.Extensions.dll `
    $sources

if ($LASTEXITCODE -ne 0) {
    throw "csc.exe failed with exit code $LASTEXITCODE"
}

Copy-Item -Force $icoPath (Join-Path $OutDir "paimon_live_guide.ico")
Write-Host "Built $outExe ($([math]::Round((Get-Item $outExe).Length / 1KB, 1)) KB)"
