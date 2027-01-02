# Re-renders the sculpted theme artwork, with -Scenes gems the game's notes and with -Scenes band -Models <folder> the musicians on its stage, into ui\src\scenes. Needs Blender 5.3 and ffmpeg.
param([string]$Blender = 'C:\Program Files\Blender Foundation\Blender 5.3\blender.exe', [string[]]$Scenes = @('machine', 'tabby', 'space', 'dash', 'startup', 'aquarium', 'arcade', 'helmet', 'haunted', 'lava', 'cassette', 'pinball', 'submarine', 'jukebox', 'neon', 'wizard'), [string]$Models)
$ErrorActionPreference = 'Stop'
$tmp = New-Item -ItemType Directory -Force "$PSScriptRoot\out"
foreach ($s in $Scenes) {
    if ($s -eq 'venues') {
        $dest = New-Item -ItemType Directory -Force "$PSScriptRoot\..\ui\src\scenes\venues"
        $names = 'machine tabby space dash startup aquarium arcade helmet haunted lava cassette pinball submarine jukebox neon wizard'
        $argsBlender = "-b --factory-startup -t 4 --python-exit-code 1 -P `"$PSScriptRoot\venues.py`" -- `"$tmp`" $names"
        $job = Start-Process -FilePath $Blender -ArgumentList $argsBlender -WindowStyle Hidden -PassThru -RedirectStandardOutput "$tmp\venues.log" -RedirectStandardError "$tmp\venues.err"
        $job.PriorityClass = 'BelowNormal'
        $job.WaitForExit()
        if ($job.ExitCode) { throw "Blender failed. See $tmp\venues.log and $tmp\venues.err" }
        foreach ($name in $names.Split(' ')) {
            ffmpeg -v error -y -i "$tmp\$name.png" -c:v libwebp -quality 82 "$dest\$name.webp"
            if ($LASTEXITCODE) { throw "Encoding failed for $name" }
        }
        continue
    }
    if ($s -eq 'gems') { & $Blender -b --factory-startup -P "$PSScriptRoot\make_gems.py" -- "$tmp\gems.png" 320; ffmpeg -v error -y -i "$tmp\gems.png" -c:v libwebp -quality 90 "$PSScriptRoot\..\ui\src\scenes\gems.webp"; continue }
    if ($s -eq 'band') {
        # The figures come from finished models (Kit.glb, Sol.glb, Dex.glb and Rue.glb), which are too big to keep here; their instruments are built from nothing.
        $dest = "$PSScriptRoot\..\ui\src\band3d"; $work = New-Item -ItemType Directory -Force "$tmp\band"; Copy-Item "$PSScriptRoot\band\*.py" $work; Push-Location $work
        & $Blender -b --factory-startup -P gear.py -- "$dest\gear.bin"
        if ($Models) { $u = 'run', '--no-project', '--with', 'numpy', '--with', 'scipy', '--with', 'scikit-image', '--with', 'pillow', 'python'; uv @u mesh.py $Models; uv @u rig.py; uv @u pack.py $dest }
        Pop-Location
        continue
    }
    $parts = ('frame,crest,key,thumb,bg,' + @{ machine = 'jaw'; tabby = 'pawl,pawr,lids,tail'; space = 'arm'; dash = 'orb'; startup = 'tower'; aquarium = 'finl,finr,reef,weed,fish'; arcade = 'crita,critb'; helmet = 'body'; haunted = 'ears'; lava = ''; cassette = 'hub'; pinball = 'batl,batr,marble'; submarine = 'scope'; jukebox = 'record,hand'; neon = 'train'; wizard = 'owl,quill' }[$s]).TrimEnd(',')
    & $Blender -b --factory-startup -P "$PSScriptRoot\make_skins.py" -- $s "$tmp\$s" $parts
    foreach ($p in $parts.Split(',')) { ffmpeg -v error -y -i "$tmp\$s\$p.png" -c:v libwebp -quality 86 "$PSScriptRoot\..\ui\src\scenes\$s\$p.webp" }
}
