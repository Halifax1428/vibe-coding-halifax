# Build part 2 (narration + subtitles) and concatenate with part 1.
# ASCII-only by design: PowerShell 5.1 misdecodes BOM-less UTF-8 literals.

param(
    [string]$Part1 = "C:\Users\14289\Desktop\海洲-配音字幕版.mp4",
    [string]$Part2 = "C:\Users\14289\Desktop\1111.mp4",
    [double]$FontSize = 10,
    [int]$MarginV = 24
)

$ErrorActionPreference = "Continue"   # ffmpeg writes progress to stderr
$work = $PSScriptRoot
$root = Split-Path (Split-Path $work -Parent) -Parent
$ff = Join-Path $root ".tools\ffmpeg\ffmpeg-9.0.2-essentials_build\bin\ffmpeg.exe"
$fp = Join-Path $root ".tools\ffmpeg\ffmpeg-9.0.2-essentials_build\bin\ffprobe.exe"

$dur2 = [double](& $fp -v error -show_entries format=duration -of csv=p=0 $Part2)
Write-Host ("part2 duration: {0:N2}s" -f $dur2)

# --- 1. TTS for part 2 ---
Add-Type -AssemblyName System.Speech
$items = Get-Content (Join-Path $work "narration2.json") -Raw -Encoding UTF8 | ConvertFrom-Json
$tts2 = Join-Path $work "tts2"
New-Item -ItemType Directory -Force -Path $tts2 | Out-Null
$fmt = New-Object System.Speech.AudioFormat.SpeechAudioFormatInfo(
    16000,
    [System.Speech.AudioFormat.AudioBitsPerSample]::Sixteen,
    [System.Speech.AudioFormat.AudioChannel]::Mono)

$idx = 0
$meta = @()
foreach ($it in $items) {
    $idx++
    $path = Join-Path $tts2 ("p{0:D2}.wav" -f $idx)
    $s = New-Object System.Speech.Synthesis.SpeechSynthesizer
    $s.SelectVoice("Microsoft Huihui Desktop")
    $s.Rate = 1
    $s.Volume = 100
    $s.SetOutputToWaveFile($path, $fmt)
    $s.Speak($it.text)
    $s.Dispose()
    $d = [double](& $fp -v error -show_entries format=duration -of csv=p=0 $path)
    $slot = [double]$it.end - [double]$it.start
    Write-Host ("  cue {0}: audio {1:N2}s slot {2:N2}s{3}" -f $idx, $d, $slot, $(if ($d -gt $slot) { "  OVER" } else { "" }))
    $meta += [pscustomobject]@{ index = $idx; file = $path; start = [double]$it.start; end = [double]$it.end; text = $it.text }
}

# --- 2. SRT ---
function Ts([double]$t) { "{0:00}:{1:00}:{2:00.000}" -f [int][math]::Floor($t/3600), [int][math]::Floor(($t%3600)/60), ($t%60) }
$blocks = @()
foreach ($m in $meta) {
    $d = [double](& $fp -v error -show_entries format=duration -of csv=p=0 $m.file)
    $st = $m.start
    $en = [math]::Min($m.end, $m.start + $d + 0.25)
    $text = $m.text
    if ($text.Length -gt 16) {
        $cut = [int]($text.Length / 2)
        $text = $text.Substring(0, $cut) + "`n" + $text.Substring($cut)
    }
    $blocks += ("{0}`n{1} --> {2}`n{3}`n" -f $m.index, (Ts $st), (Ts $en), $text)
}
[System.IO.File]::WriteAllText((Join-Path $work "subs2.srt"), ($blocks -join "`n"), (New-Object System.Text.UTF8Encoding($false)))
Write-Host "srt2 written"

# --- 3. Mix audio for part 2 ---
$ffArgs = @("-y", "-f", "lavfi", "-t", "$dur2", "-i", "anullsrc=r=16000:cl=mono")
$filters = @()
$mixIns = "[0:a]"
for ($i = 0; $i -lt $meta.Count; $i++) {
    $m = $meta[$i]
    $ffArgs += @("-i", ("tts2/{0}" -f (Split-Path $m.file -Leaf)))
    $ms = [int]($m.start * 1000)
    $filters += ("[{0}:a]adelay={1}:all=1[a{0}]" -f ($i + 1), $ms)
    $mixIns += ("[a{0}]" -f ($i + 1))
}
$fc = ($filters -join ";") + ";" + $mixIns +
      ("amix=inputs={0}:normalize=0,loudnorm=I=-16:TP=-1.5:LRA=11[aout]" -f ($meta.Count + 1))
$ffArgs += @("-filter_complex", $fc, "-map", "[aout]", "-c:a", "aac", "-b:a", "192k", "mix2.m4a")

Push-Location $work
& $ff @ffArgs 2>&1 | Select-Object -Last 1
if ($LASTEXITCODE -ne 0) { Pop-Location; throw "mix2 failed" }

# --- 4. Burn part 2 ---
$style = "FontName=Microsoft YaHei,FontSize=$FontSize,PrimaryColour=&H00FFFFFF,OutlineColour=&H00000000," +
         "BorderStyle=1,Outline=1.4,Shadow=0,MarginV=$MarginV,Alignment=2"
$vf = "scale=1920:1196,subtitles=subs2.srt:force_style='$style'"
& $ff -y -i "src2.mp4" -i "mix2.m4a" -map 0:v:0 -map 1:a:0 -vf $vf `
    -r 30 -c:v libx264 -crf 21 -preset medium -pix_fmt yuv420p -c:a aac -b:a 160k `
    -movflags +faststart -shortest "seg2.mp4" 2>&1 | Select-Object -Last 1
if ($LASTEXITCODE -ne 0) { Pop-Location; throw "seg2 failed" }

# --- 5. Concatenate part1 + part2 ---
if (-not (Test-Path (Join-Path $work "seg1.mp4"))) { throw "seg1.mp4 missing" }
& $ff -y -i "seg1.mp4" -i "seg2.mp4" `
    -filter_complex "[0:v]scale=1920:1196,setsar=1,fps=30[v0];[1:v]scale=1920:1196,setsar=1,fps=30[v1];[v0][0:a][v1][1:a]concat=n=2:v=1:a=1[v][a]" `
    -map "[v]" -map "[a]" -c:v libx264 -crf 21 -preset medium -pix_fmt yuv420p `
    -c:a aac -b:a 160k -movflags +faststart "final.mp4" 2>&1 | Select-Object -Last 1
if ($LASTEXITCODE -ne 0) { Pop-Location; throw "concat failed" }
Pop-Location

$final = Join-Path $work "final.mp4"
$fd = [double](& $fp -v error -show_entries format=duration -of csv=p=0 $final)
Write-Host ("final: {0:N1}s, {1:N1} MB" -f $fd, ((Get-Item $final).Length / 1MB))
