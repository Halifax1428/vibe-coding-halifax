# TTS + subtitle generation for the demo video.
# ASCII-only on purpose: PowerShell 5.1 reads BOM-less UTF-8 as ANSI and would
# corrupt any Chinese literal in this file. All Chinese text lives in narration.json.

Add-Type -AssemblyName System.Speech

$work   = $PSScriptRoot
$ttsDir = Join-Path $work "tts"
New-Item -ItemType Directory -Force -Path $ttsDir | Out-Null

$items = Get-Content (Join-Path $work "narration.json") -Raw -Encoding UTF8 | ConvertFrom-Json

$fmt = New-Object System.Speech.AudioFormat.SpeechAudioFormatInfo(
    16000,
    [System.Speech.AudioFormat.AudioBitsPerSample]::Sixteen,
    [System.Speech.AudioFormat.AudioChannel]::Mono)

$index = 0
$meta = @()
foreach ($it in $items) {
    $index++
    $name = "cue{0:D2}.wav" -f $index
    $path = Join-Path $ttsDir $name
    $synth = New-Object System.Speech.Synthesis.SpeechSynthesizer
    $synth.SelectVoice("Microsoft Huihui Desktop")
    $synth.Rate = 1
    $synth.Volume = 100
    $synth.SetOutputToWaveFile($path, $fmt)
    $synth.Speak($it.text)
    $synth.Dispose()

    $meta += [pscustomobject]@{
        index = $index
        file  = $path
        start = [double]$it.start
        end   = [double]$it.end
        text  = $it.text
    }
}

$meta | ConvertTo-Json -Depth 3 | Set-Content (Join-Path $work "tts-manifest.json") -Encoding UTF8
Write-Host ("TTS done: {0} cues" -f $meta.Count)

