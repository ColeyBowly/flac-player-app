# Builds Faceplate into publish\Faceplate. Needs Node and the .NET 10 SDK.
param([string]$Version = '1.0.0')
$ErrorActionPreference = 'Stop'
Push-Location "$PSScriptRoot\ui"
try { npm ci --no-audit --no-fund; if ($LASTEXITCODE) { throw 'npm ci failed' }; npm run build; if ($LASTEXITCODE) { throw 'The UI build failed' } } finally { Pop-Location }
# What takes songs apart for the game and the singing skull: Spleeter's four stems by Deezer (MIT), converted by Best-Practice (Apache-2.0). Fetched once.
$stems = "$PSScriptRoot\models\stems"; $from = 'https://huggingface.co/Best-Practice/spleeter-4stems-onnx/resolve/486643021f18a4d057d282fff1d11b89a30e9887'
$want = @{
    vocals = 'DB47148AB1C52709CE694893F532C91ABFE3EDC4D46238939570E036A22878CA'; drums = '7AE4002E5633634674F74DC3356D5875B0DA894D59CE0F60E844BB8F9CB8AA92'
    bass = 'BA4C4949A27222492CCA49859901A873B4B71461DC48C7C5A51F93D31EB11F55'; other = '3CC59116CB7195946AB9596D8CA25984D09C0F8A70DB8CF85D063132F97BC61D'
}
New-Item -ItemType Directory -Force $stems | Out-Null; $ProgressPreference = 'SilentlyContinue'
foreach ($name in $want.Keys) {
    $file = "$stems\$name.fp16.onnx"; if ((Test-Path $file) -and (Get-FileHash $file).Hash -eq $want[$name]) { continue }
    Invoke-WebRequest "$from/$name.fp16.onnx" -OutFile "$file.part" -UseBasicParsing
    if ((Get-FileHash "$file.part").Hash -ne $want[$name]) { throw "The $name model download does not match what was expected." }
    Move-Item "$file.part" $file -Force
}
dotnet publish "$PSScriptRoot\src\App\App.csproj" -c Release -r win-x64 --self-contained true -p:Version=$Version -o "$PSScriptRoot\publish\Faceplate"
if ($LASTEXITCODE) { throw 'The app build failed' }
Write-Host "`nReady: $PSScriptRoot\publish\Faceplate\Faceplate.exe"
