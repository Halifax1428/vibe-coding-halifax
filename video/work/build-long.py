# -*- coding: utf-8 -*-
"""在已加定格的视觉轨（visual.mp4）上重建长版解说、字幕与混音。

时间轴由 narration_long.json 直接给出（已按定格后的新时间计算）。
若某句语音超过窗口，用 atempo 压缩到窗口内（上限 1.3 倍），保证不串词。
"""
import json, io, os, subprocess, sys

ROOT = r"D:\vibecoding杯"
WORK = os.path.join(ROOT, "video", "work")
FF = os.path.join(ROOT, r".tools\ffmpeg\ffmpeg-9.0.2-essentials_build\bin\ffmpeg.exe")
FP = os.path.join(ROOT, r".tools\ffmpeg\ffmpeg-9.0.2-essentials_build\bin\ffprobe.exe")

VISUAL = os.path.join(WORK, "visual.mp4")
FIT = os.path.join(WORK, "tts_long")
OUT_WAV = os.path.join(WORK, "tts_long_fit")
os.makedirs(FIT, exist_ok=True)
os.makedirs(OUT_WAV, exist_ok=True)


def run(args):
    r = subprocess.run(args, capture_output=True, text=True, encoding="utf-8", errors="replace")
    if r.returncode != 0:
        print("FAILED:", " ".join(args)[:200]); print(r.stderr[-800:]); sys.exit(1)


def dur(p):
    out = subprocess.run([FP, "-v", "error", "-show_entries", "format=duration",
                          "-of", "csv=p=0", p], capture_output=True, text=True)
    return float(out.stdout.strip())


def ts(t):
    return "%02d:%02d:%06.3f" % (int(t // 3600), int((t % 3600) // 60), t % 60)


def wrap(text, limit=16):
    if len(text) <= limit:
        return text
    for i, ch in enumerate(text):
        if ch in "，。；：、" and 7 <= i <= limit:
            return text[:i + 1] + "\n" + text[i + 1:]
    mid = len(text) // 2
    return text[:mid] + "\n" + text[mid:]


total = dur(VISUAL)
print("视觉轨: %.2fs" % total)

items = json.load(io.open(os.path.join(WORK, "narration_long.json"), encoding="utf-8-sig"))

# --- TTS ---
def synth(text, path):
    """用 SAPI 合成；走 PowerShell 更稳，这里直接调用系统语音对象。"""
    import html
    body = html.escape(text)
    ssml = (
        '<speak version="1.0" xmlns="http://www.w3.org/2001/10/synthesis" xml:lang="zh-CN">'
        '<voice name="Microsoft Huihui Desktop"><prosody rate="1">%s</prosody></voice></speak>' % body
    )
    ssml_path = path + ".ssml"
    io.open(ssml_path, "w", encoding="utf-8").write(ssml)
    ps = (
        "Add-Type -AssemblyName System.Speech;"
        "$s=New-Object System.Speech.Synthesis.SpeechSynthesizer;"
        "$fmt=New-Object System.Speech.AudioFormat.SpeechAudioFormatInfo(16000,"
        "[System.Speech.AudioFormat.AudioBitsPerSample]::Sixteen,"
        "[System.Speech.AudioFormat.AudioChannel]::Mono);"
        "$s.SetOutputToWaveFile('%s',$fmt);"
        "$s.SpeakSsml([IO.File]::ReadAllText('%s',[Text.Encoding]::UTF8));$s.Dispose()"
        % (path.replace("\\", "\\\\"), ssml_path.replace("\\", "\\\\"))
    )
    r = subprocess.run(["powershell", "-NoProfile", "-ExecutionPolicy", "Bypass", "-Command", ps],
                       capture_output=True, text=True, encoding="utf-8", errors="replace")
    if r.returncode != 0 or not os.path.exists(path):
        print("TTS failed:", text[:30]); print(r.stderr[-500:]); sys.exit(1)


fitted = []
for i, it in enumerate(items, start=1):
    raw = os.path.join(FIT, "c%02d.wav" % i)
    synth(it["text"], raw)
    d = dur(raw)
    win = it["end"] - it["start"]
    out = os.path.join(OUT_WAV, "c%02d.wav" % i)
    if d > win - 0.3:
        tempo = min(1.36, d / max(0.5, win - 0.3))
        run([FF, "-y", "-i", raw, "-filter:a", "atempo=%.3f" % tempo, out])
        nd = dur(out)
        print("  cue %02d: %.2fs > 窗口 %.2fs → atempo %.2f → %.2fs" % (i, d, win, tempo, nd))
    else:
        run([FF, "-y", "-i", raw, "-c", "copy", out])
        print("  cue %02d: %.2fs / 窗口 %.2fs" % (i, d, win))
    fitted.append({"start": it["start"], "file": out, "text": it["text"], "win": win})

# --- 混音 ---
args = [FF, "-y", "-f", "lavfi", "-t", "%.3f" % total, "-i", "anullsrc=r=16000:cl=mono"]
filters, mix = [], "[0:a]"
for i, f in enumerate(fitted, start=1):
    args += ["-i", f["file"]]
    filters.append("[%d:a]adelay=%d:all=1[a%d]" % (i, int(f["start"] * 1000), i))
    mix += "[a%d]" % i
fc = ";".join(filters) + ";" + mix + "amix=inputs=%d:normalize=0,loudnorm=I=-16:TP=-1.5:LRA=11[aout]" % (len(fitted) + 1)
args += ["-filter_complex", fc, "-map", "[aout]", "-c:a", "aac", "-b:a", "192k",
         os.path.join(WORK, "mix_long2.m4a")]
run(args)

# --- 字幕 ---
blocks = []
for i, f in enumerate(fitted, start=1):
    d = dur(f["file"])
    end = min(f["start"] + d + 0.3, f["start"] + f["win"])
    blocks.append("%d\n%s --> %s\n%s\n" % (i, ts(f["start"]), ts(end), wrap(f["text"])))
io.open(os.path.join(WORK, "subs_long.srt"), "w", encoding="utf-8", newline="\n").write("\n".join(blocks))
print("字幕 %d 条" % len(blocks))
