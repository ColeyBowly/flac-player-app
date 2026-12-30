# Builds Faceplate into publish\Faceplate. Needs Node and the .NET 10 SDK.
param([string]$Version = '1.0.0')
$ErrorActionPreference = 'Stop'
Push-Location "$PSScriptRoot\ui"
try { npm ci --no-audit --no-fund; if ($LASTEXITCODE) { throw 'npm ci failed' }; npm run build; if ($LASTEXITCODE) { throw 'The UI build failed' } } finally { Pop-Location }
# The voice separator behind the singing skull: Spleeter by Deezer (MIT), converted by the sherpa-onnx project. Fetched once.
$models = "$PSScriptRoot\models"
if (-not (Test-Path "$models\vocals.fp16.onnx") -or -not (Test-Path "$models\accompaniment.fp16.onnx")) {
    $tmp = New-Item -ItemType Directory -Force "$env:TEMP\faceplate-models-$PID"; $pack = "$tmp\m.tar.bz2"; $ProgressPreference = 'SilentlyContinue'
    Invoke-WebRequest 'https://github.com/k2-fsa/sherpa-onnx/releases/download/source-separation-models/sherpa-onnx-spleeter-2stems-fp16.tar.bz2' -OutFile $pack -UseBasicParsing
    if ((Get-FileHash $pack).Hash -ne 'D54561979BD2E08A51E7DBD99AC36BB47564E089EEFD403636DBCA93E811BBA2') { throw 'The voice model download does not match what was expected.' }
    & "$env:SystemRoot\System32\tar.exe" -xf $pack -C $tmp; if ($LASTEXITCODE) { throw 'Unpacking the voice model failed' }
    New-Item -ItemType Directory -Force $models | Out-Null; Copy-Item "$tmp\sherpa-onnx-spleeter-2stems-fp16\*.onnx" $models; Remove-Item $tmp -Recurse -Force
}
dotnet publish "$PSScriptRoot\src\App\App.csproj" -c Release -r win-x64 --self-contained true -p:Version=$Version -o "$PSScriptRoot\publish\Faceplate"
if ($LASTEXITCODE) { throw 'The app build failed' }
Write-Host "`nReady: $PSScriptRoot\publish\Faceplate\Faceplate.exe"
