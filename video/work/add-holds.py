# -*- coding: utf-8 -*-
"""给关键画面插入定格，把成片补到 5 分钟以上，并重建解说与字幕时间轴。

要点：
1. 视觉轨从**无字幕的原始素材**重建，避免定格帧冻住半句字幕。
2. 定格插入后，所有解说与字幕时间点按"插入点之前累计的定格时长"整体后移。
3. 音频、字幕、画面用同一套时间轴生成，保证音画同步。
"""
import json, io, os, subprocess, sys

ROOT = r"D:\vibecoding杯"
WORK = os.path.join(ROOT, "video", "work")
FF = os.path.join(ROOT, r".tools\ffmpeg\ffmpeg-9.0.2-essentials_build\bin\ffmpeg.exe")
FP = os.path.join(ROOT, r".tools\ffmpeg\ffmpeg-9.0.2-essentials_build\bin\ffprobe.exe")

W, H, FPS = 1920, 1196, 30

# (插入时刻秒, 定格时长秒, 说明)
HOLDS = [
    (0.6, 12, "首页三张卡"),
    (20.0, 12, "子项目清单"),
    (50.0, 14, "列表与代码徽标"),
    (78.0, 14, "详情页打分"),
    (108.0, 12, "偏好画像"),
    (118.0, 16, "折半两半对比"),
    (148.0, 14, "收敛与收尾"),
    (158.0, 12, "AI 计划要点"),
    (176.0, 15, "未验证与隐性风险"),
    (183.0, 14, "撞到并修掉的问题"),
]


def run(args, quiet=True):
    r = subprocess.run(args, capture_output=True, text=True, encoding="utf-8", errors="replace")
    if r.returncode != 0:
        print("FFMPEG FAILED:", " ".join(args)[:300])
        print(r.stderr[-1200:])
        sys.exit(1)
    return r


def dur(path):
    out = subprocess.run([FP, "-v", "error", "-show_entries", "format=duration",
                          "-of", "csv=p=0", path], capture_output=True, text=True)
    return float(out.stdout.strip())


def ts(t):
    h = int(t // 3600); m = int((t % 3600) // 60); s = t % 60
    return "%02d:%02d:%06.3f" % (h, m, s)


def wrap(text, limit=16):
    if len(text) <= limit:
        return text
    for i, ch in enumerate(text):
        if ch in "，。；：、" and 7 <= i <= limit:
            return text[:i + 1] + "\n" + text[i + 1:]
    mid = len(text) // 2
    return text[:mid] + "\n" + text[mid:]


# ---------- 1. 无字幕原始视觉轨 ----------
src1 = os.path.join(WORK, "raw1.mp4")
src2 = os.path.join(WORK, "raw2.mp4")
raw = os.path.join(WORK, "raw.mp4")

for src in (src1, src2):
    if not os.path.exists(src):
        print("缺少原始素材:", src); sys.exit(1)

d1, d2 = dur(src1), dur(src2)
print("原始段长: %.2fs + %.2fs" % (d1, d2))

run([FF, "-y", "-i", src1, "-i", src2,
     "-filter_complex",
     "[0:v]scale=%d:%d,setsar=1,fps=%d[v0];[1:v]scale=%d:%d,setsar=1,fps=%d[v1];[v0][v1]concat=n=2:v=1:a=0[v]"
     % (W, H, FPS, W, H, FPS),
     "-map", "[v]", "-an", "-c:v", "libx264", "-crf", "20", "-preset", "veryfast",
     "-pix_fmt", "yuv420p", raw])

total_raw = dur(raw)
print("原始视觉轨: %.2fs" % total_raw)

# ---------- 2. 切片 + 定格 ----------
pieces = []
cuts = [0.0] + [t for t, _, _ in HOLDS] + [total_raw]
tmpdir = os.path.join(WORK, "pieces")
os.makedirs(tmpdir, exist_ok=True)
for f in os.listdir(tmpdir):
    os.remove(os.path.join(tmpdir, f))

idx = 0
for i in range(len(cuts) - 1):
    start, end = cuts[i], cuts[i + 1]
    if end - start > 0.05:
        idx += 1
        p = os.path.join(tmpdir, "c%02d.mp4" % idx)
        run([FF, "-y", "-ss", "%.3f" % start, "-to", "%.3f" % end, "-i", raw,
             "-an", "-r", str(FPS), "-c:v", "libx264", "-crf", "20", "-preset", "veryfast",
             "-pix_fmt", "yuv420p", p])
        pieces.append(p)
    # 在该切点插入定格（最后一段之后不再插）
    if i < len(HOLDS):
        t, hold, _ = HOLDS[i]
        frame = os.path.join(tmpdir, "f%02d.png" % (i + 1))
        run([FF, "-y", "-ss", "%.3f" % max(0.0, t - 0.05), "-i", raw, "-frames:v", "1", frame])
        hp = os.path.join(tmpdir, "h%02d.mp4" % (i + 1))
        run([FF, "-y", "-loop", "1", "-t", "%.3f" % hold, "-i", frame,
             "-r", str(FPS), "-c:v", "libx264", "-crf", "20", "-preset", "veryfast",
             "-pix_fmt", "yuv420p", hp])
        pieces.append(hp)

listfile = os.path.join(tmpdir, "list.txt")
with io.open(listfile, "w", encoding="utf-8", newline="\n") as f:
    for p in pieces:
        f.write("file '%s'\n" % p.replace("\\", "/"))

visual = os.path.join(WORK, "visual.mp4")
run([FF, "-y", "-f", "concat", "-safe", "0", "-i", listfile, "-c", "copy", visual])
total = dur(visual)
print("加定格的视觉轨: %.2fs (新增 %.1fs)" % (total, total - total_raw))
if os.environ.get("VISUAL_ONLY") == "1":
    print("VISUAL_ONLY=1，只建视觉轨，结束")
    sys.exit(0)

# ---------- 3. 时间轴 ----------
def shift(t):
    """插入点严格早于 t 的定格，累计后移"""
    return t + sum(h for ht, h, _ in HOLDS if ht < t)


cues = []
for name in ("narration.json", "narration2.json"):
    data = json.load(io.open(os.path.join(WORK, name), encoding="utf-8-sig"))
    offset = 0.0 if name == "narration.json" else d1
    for item in data:
        cues.append({
            "start": shift(item["start"] + offset),
            "end": shift(item["end"] + offset),
            "text": item["text"],
        })

# 音频：从既有 tts 目录按顺序取（13 + 5）
wavs = []
for i in range(1, 14):
    wavs.append(os.path.join(WORK, "tts", "cue%02d.wav" % i))
for i in range(1, 6):
    wavs.append(os.path.join(WORK, "tts2", "p%02d.wav" % i))

assert len(wavs) == len(cues), "cue 数与音频数不一致"

args = [FF, "-y", "-f", "lavfi", "-t", "%.3f" % total, "-i", "anullsrc=r=16000:cl=mono"]
filters, mix = [], "[0:a]"
for i, (cue, wav) in enumerate(zip(cues, wavs), start=1):
    args += ["-i", wav]
    filters.append("[%d:a]adelay=%d:all=1[a%d]" % (i, int(cue["start"] * 1000), i))
    mix += "[a%d]" % i
fc = ";".join(filters) + ";" + mix + "amix=inputs=%d:normalize=0,loudnorm=I=-16:TP=-1.5:LRA=11[aout]" % (len(cues) + 1)
args += ["-filter_complex", fc, "-map", "[aout]", "-c:a", "aac", "-b:a", "192k",
         os.path.join(WORK, "mix_long.m4a")]
run(args)

# ---------- 4. 字幕 ----------
blocks = []
for i, (cue, wav) in enumerate(zip(cues, wavs), start=1):
    d = dur(wav)
    end = min(cue["end"], cue["start"] + d + 0.25)
    blocks.append("%d\n%s --> %s\n%s\n" % (i, ts(cue["start"]), ts(end), wrap(cue["text"])))
io.open(os.path.join(WORK, "subs_long.srt"), "w", encoding="utf-8", newline="\n").write("\n".join(blocks))

# ---------- 5. 烧字幕 + 合成 ----------
style = ("FontName=Microsoft YaHei,FontSize=10,PrimaryColour=&H00FFFFFF,OutlineColour=&H00000000,"
         "BorderStyle=1,Outline=1.4,Shadow=0,MarginV=24,Alignment=2")
final = os.path.join(WORK, "final_long.mp4")
run([FF, "-y", "-i", visual, "-i", os.path.join(WORK, "mix_long.m4a"),
     "-map", "0:v:0", "-map", "1:a:0",
     "-vf", "subtitles=subs_long.srt:force_style='%s'" % style,
     "-c:v", "libx264", "-crf", "21", "-preset", "medium", "-pix_fmt", "yuv420p",
     "-c:a", "aac", "-b:a", "160k", "-movflags", "+faststart", "-shortest", final])

print("成片: %.2fs, %.1f MB" % (dur(final), os.path.getsize(final) / 1024 / 1024))
