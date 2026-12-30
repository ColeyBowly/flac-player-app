# Builds Faceplate into publish\Faceplate. Needs Node and the .NET 10 SDK.
$ErrorActionPreference = 'Stop'
Push-Location "$PSScriptRoot\ui"
try { npm ci --no-audit --no-fund; if ($LASTEXITCODE) { throw 'npm ci failed' }; npm run build; if ($LASTEXITCODE) { throw 'The UI build failed' } } finally { Pop-Location }
dotnet publish "$PSScriptRoot\src\App\App.csproj" -c Release -r win-x64 --self-contained true -o "$PSScriptRoot\publish\Faceplate"
if ($LASTEXITCODE) { throw 'The app build failed' }
Write-Host "`nReady: $PSScriptRoot\publish\Faceplate\Faceplate.exe"
