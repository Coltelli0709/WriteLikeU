param(
    [string]$ElectronDist,
    [string]$AndroidSdk = $env:ANDROID_HOME
)
$ErrorActionPreference = 'Stop'
$configFile = Join-Path $PSScriptRoot 'config\build.local.json'
if (Test-Path -LiteralPath $configFile) {
    $prefs = Get-Content -Raw -LiteralPath $configFile | ConvertFrom-Json
    if (!$ElectronDist) { $ElectronDist = $prefs.electronDist }
    if (!$AndroidSdk) { $AndroidSdk = $prefs.androidSdk }
}
if (!$ElectronDist) { $ElectronDist = Join-Path $PSScriptRoot 'electron\node_modules\electron\dist' }
if (!$AndroidSdk) { $AndroidSdk = $env:ANDROID_SDK_ROOT }
if (!$AndroidSdk) { $AndroidSdk = Join-Path $HOME 'AppData\Local\Android\Sdk' }
python "$PSScriptRoot\release.py" "$ElectronDist" "$AndroidSdk"
if ($LASTEXITCODE -ne 0) { throw 'Dual build failed. No new release was published.' }
