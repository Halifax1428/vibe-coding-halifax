import json, io, subprocess, os

FFPROBE = r"D:\vibecoding杯\.tools\ffmpeg\ffmpeg-9.0.2-essentials_build\bin\ffprobe.exe"
work = os.path.dirname(os.path.abspath(__file__))
man = json.load(io.open(os.path.join(work, "tts-manifest.json"), encoding="utf-8-sig"))


def dur(path):
    out = subprocess.run(
        [FFPROBE, "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", path],
        capture_output=True, text=True)
    return float(out.stdout.strip())


def ts(t):
    h = int(t // 3600)
    m = int((t % 3600) // 60)
    s = t % 60
    return "%02d:%02d:%06.3f" % (h, m, s)


def wrap(text, limit=16):
    if len(text) <= limit:
        return text
    for i, ch in enumerate(text):
        if ch in "，。；：、" and 7 <= i <= limit:
            return text[:i + 1] + "\n" + text[i + 1:]
    mid = len(text) // 2
    return text[:mid] + "\n" + text[mid:]


blocks = []
for i, m in enumerate(man, start=1):
    d = dur(m["file"])
    start = float(m["start"])
    end = min(float(m["end"]), start + d + 0.25)
    blocks.append("%d\n%s --> %s\n%s\n" % (i, ts(start), ts(end), wrap(m["text"])))

io.open(os.path.join(work, "subs.srt"), "w", encoding="utf-8", newline="\n").write("\n".join(blocks))
print("SRT cues:", len(blocks))
