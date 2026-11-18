# Rebuild the narrated video: TTS -> subtitles -> audio mix -> burn.
# ASCII-only: PowerShell 5.1 misdecodes BOM-less UTF-8, so no Chinese literals here.

param(
    [double]$FontSize = 10,
    [int]$MarginV = 24
)

$ErrorActionPreference = "Continue"  # ffmpeg writes progress to stderr
$work = $PSScriptRoot
$root = Split-Path (Split-Path $work -Parent) -Parent
$ff = Join-Path $root ".tools\ffmpeg\ffmpeg-9.0.2-essentials_build\bin\ffmpeg.exe"
$python = "C:\Users\14289\.dsh\dsh-runtimes\dsh-primary-runtime\dependencies\python\python.exe"

Write-Host "[1/4] TTS"
& powershell -NoProfile -ExecutionPolicy Bypass -File (Join-Path $work "make-tts.ps1")

Write-Host "[2/4] Subtitles"
& $python (Join-Path $work "mk_srt.py")

Write-Host "[3/4] Audio mix"
$man = Get-Content (Join-Path $work "tts-manifest.json") -Raw -Encoding UTF8 | ConvertFrom-Json
$ffArgs = @("-y", "-f", "lavfi", "-t", "154", "-i", "anullsrc=r=16000:cl=mono")
$filters = @()
$mixIns = "[0:a]"
for ($i = 0; $i -lt $man.Count; $i++) {
    $m = $man[$i]
    $ffArgs += @("-i", ("tts/cue{0:D2}.wav" -f ($i + 1)))
    $ms = [int]([double]$m.start * 1000)
    $filters += ("[{0}:a]adelay={1}:all=1[a{0}]" -f ($i + 1), $ms)
    $mixIns += ("[a{0}]" -f ($i + 1))
}
$fc = ($filters -join ";") + ";" + $mixIns +
      ("amix=inputs={0}:normalize=0,loudnorm=I=-16:TP=-1.5:LRA=11[aout]" -f ($man.Count + 1))
$ffArgs += @("-filter_complex", $fc, "-map", "[aout]", "-c:a", "aac", "-b:a", "192k", "mix.m4a")

Push-Location $work
& $ff @ffArgs 2>&1 | Select-Object -Last 1
if ($LASTEXITCODE -ne 0) { Pop-Location; throw "audio mix failed" }

Write-Host "[4/4] Burn subtitles"
$style = "FontName=Microsoft YaHei,FontSize=$FontSize,PrimaryColour=&H00FFFFFF,OutlineColour=&H00000000," +
         "BorderStyle=1,Outline=1.4,Shadow=0,MarginV=$MarginV,Alignment=2"
$vf = "scale=1920:-2,subtitles=subs.srt:force_style='$style'"
& $ff -y -i "src.mp4" -i "mix.m4a" -map 0:v:0 -map 1:a:0 -vf $vf `
    -c:v libx264 -crf 21 -preset medium -pix_fmt yuv420p -c:a aac -b:a 160k `
    -movflags +faststart -shortest "out.mp4" 2>&1 | Select-Object -Last 1
if ($LASTEXITCODE -ne 0) { Pop-Location; throw "burn failed" }
Pop-Location

$out = Join-Path $work "out.mp4"
Write-Host ("done: {0:N1} MB" -f ((Get-Item $out).Length / 1MB))
