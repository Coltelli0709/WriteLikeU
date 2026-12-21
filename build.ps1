param([string]$ElectronDist = "$PSScriptRoot\electron\node_modules\electron\dist")
$ErrorActionPreference = "Stop"
if (!(Test-Path -LiteralPath "$ElectronDist\electron.exe")) {
    throw "Run npm install --prefix electron or specify -ElectronDist."
}
$out = Join-Path $PSScriptRoot 'version\WriteLikeU'
$resources = Join-Path $out 'resources\app'
New-Item -ItemType Directory -Force -Path $resources | Out-Null
Get-ChildItem -LiteralPath $ElectronDist -File | ForEach-Object {
    $name = if ($_.Name -eq 'electron.exe') { 'WriteLikeU.exe' } else { $_.Name }
    Copy-Item -LiteralPath $_.FullName -Destination (Join-Path $out $name) -Force
}
node "$PSScriptRoot\electron\icon.mjs" "$out\WriteLikeU.exe"
if ($LASTEXITCODE -ne 0) { throw "Icon build failed." }
Copy-Item -LiteralPath "$ElectronDist\locales" -Destination $out -Recurse -Force
foreach ($file in 'electron\package.json','electron\main.js','electron\server.py','app.py','handwriting.py','sheets.py','requirements.txt','static') {
    Copy-Item -LiteralPath (Join-Path $PSScriptRoot $file) -Destination $resources -Recurse -Force
}
Get-Item "$out\WriteLikeU.exe"
