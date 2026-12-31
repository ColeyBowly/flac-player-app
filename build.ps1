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
# What hears the melody of guitar solos: Basic Pitch by Spotify (Apache-2.0), from its release 0.4.0.
$pitch = "$PSScriptRoot\models\pitch\nmp.onnx"; $sum = '2C3C1D144BFA61AD236E92E169C13535C880469A12A047D4E73451F2C059A0EC'; New-Item -ItemType Directory -Force (Split-Path $pitch) | Out-Null
if (-not (Test-Path $pitch) -or (Get-FileHash $pitch).Hash -ne $sum) {
    Invoke-WebRequest 'https://raw.githubusercontent.com/spotify/basic-pitch/9991303bba609a3b93089d13ec80d1d495083596/basic_pitch/saved_models/icassp_2022/nmp.onnx' -OutFile "$pitch.part" -UseBasicParsing
    if ((Get-FileHash "$pitch.part").Hash -ne $sum) { throw 'The pitch model download does not match what was expected.' }
    Move-Item "$pitch.part" $pitch -Force
}
# What writes the game's notes: the engine of Autochart (AGPL-3.0, github.com/dvar0/autochart), a separate program, unchanged. Its networks and what it runs on
# are in notes\files.json, and Faceplate fetches those only when somebody asks for them.
$engine = "$PSScriptRoot\notes\engine"; $commit = '45c1cdb6c7547ce983ec40d5878604d5b1418a73'
if (-not (Test-Path "$engine\$commit")) {
    $got = "$PSScriptRoot\notes\.source"; foreach ($old in $got, $engine) { if (Test-Path $old) { Remove-Item $old -Recurse -Force } }
    # Fetched by commit, which git checks against the contents.
    git init -q $got; if ($LASTEXITCODE) { throw 'git is needed to fetch Autochart' }
    git -C $got -c core.autocrlf=false fetch -q --depth 1 https://github.com/dvar0/autochart.git $commit; if ($LASTEXITCODE) { throw 'Autochart could not be fetched' }
    git -C $got -c core.autocrlf=false -c advice.detachedHead=false checkout -q FETCH_HEAD; if ((git -C $got rev-parse HEAD) -ne $commit) { throw 'Autochart is not the expected version' }
    foreach ($f in 'engine\bin', 'engine\lib', 'engine\licenses', 'engine\manifest.json', 'electron\demucsWorkspace.cjs', 'electron\fileSafety.cjs', 'electron\pathSafety.cjs', 'electron\runtimeDiagnostics.cjs', 'electron\ffmpegPath.cjs', 'config\supported-targets.cjs', 'config\supported-targets.json', 'shared\chartWriter.js', 'shared\starPowerRules.js', 'package.json', 'LICENSE', 'LICENSE-MODELS.md', 'NOTICE') {
        New-Item -ItemType Directory -Force (Split-Path "$engine\$f") | Out-Null; Copy-Item "$got\$f" "$engine\$f" -Recurse
    }
    "Autochart, https://github.com/dvar0/autochart, commit $commit. Only the parts that write notes, unchanged. The full source is there." | Out-File "$engine\SOURCE.txt" -Encoding ascii
    Remove-Item $got -Recurse -Force; New-Item "$engine\$commit" | Out-Null
}
dotnet publish "$PSScriptRoot\src\App\App.csproj" -c Release -r win-x64 --self-contained true -p:Version=$Version -o "$PSScriptRoot\publish\Faceplate"
if ($LASTEXITCODE) { throw 'The app build failed' }
Write-Host "`nReady: $PSScriptRoot\publish\Faceplate\Faceplate.exe"
