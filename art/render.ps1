# Re-renders the sculpted theme artwork, and with -Scenes gems the game's notes, into ui\src\scenes. Needs Blender 5.3 and ffmpeg.
param([string]$Blender = 'C:\Program Files\Blender Foundation\Blender 5.3\blender.exe', [string[]]$Scenes = @('machine', 'tabby', 'space', 'dash', 'startup', 'aquarium', 'arcade', 'helmet', 'haunted', 'lava', 'cassette', 'pinball', 'submarine', 'jukebox', 'neon', 'wizard'))
$ErrorActionPreference = 'Stop'
$tmp = New-Item -ItemType Directory -Force "$PSScriptRoot\out"
foreach ($s in $Scenes) {
    if ($s -eq 'gems') { & $Blender -b --factory-startup -P "$PSScriptRoot\make_gems.py" -- "$tmp\gems.png" 320; ffmpeg -v error -y -i "$tmp\gems.png" -c:v libwebp -quality 90 "$PSScriptRoot\..\ui\src\scenes\gems.webp"; continue }
    $parts = ('frame,crest,key,thumb,bg,' + @{ machine = 'jaw'; tabby = 'pawl,pawr,lids,tail'; space = 'arm'; dash = 'orb'; startup = 'tower'; aquarium = 'finl,finr,reef,weed,fish'; arcade = 'crita,critb'; helmet = 'body'; haunted = 'ears'; lava = ''; cassette = 'hub'; pinball = 'batl,batr,marble'; submarine = 'scope'; jukebox = 'record,hand'; neon = 'train'; wizard = 'owl,quill' }[$s]).TrimEnd(',')
    & $Blender -b --factory-startup -P "$PSScriptRoot\make_skins.py" -- $s "$tmp\$s" $parts
    foreach ($p in $parts.Split(',')) { ffmpeg -v error -y -i "$tmp\$s\$p.png" -c:v libwebp -quality 86 "$PSScriptRoot\..\ui\src\scenes\$s\$p.webp" }
}
