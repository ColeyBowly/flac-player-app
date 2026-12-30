# Re-renders the sculpted theme artwork into ui\src\scenes. Needs Blender 5.3 and ffmpeg.
param([string]$Blender = 'C:\Program Files\Blender Foundation\Blender 5.3\blender.exe', [string[]]$Scenes = @('machine', 'tabby', 'space', 'dash'))
$ErrorActionPreference = 'Stop'
$tmp = New-Item -ItemType Directory -Force "$PSScriptRoot\out"
foreach ($s in $Scenes) {
    $parts = 'frame,crest,key,thumb,bg,' + @{ machine = 'jaw'; tabby = 'pawl,pawr,lids,tail'; space = 'arm'; dash = 'orb' }[$s]
    & $Blender -b --factory-startup -P "$PSScriptRoot\make_skins.py" -- $s "$tmp\$s" $parts
    foreach ($p in $parts.Split(',')) { ffmpeg -v error -y -i "$tmp\$s\$p.png" -c:v libwebp -quality 86 "$PSScriptRoot\..\ui\src\scenes\$s\$p.webp" }
}
