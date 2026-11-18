# -*- coding: utf-8 -*-
"""用 edge-tts（微软神经语音）重建解说，替换 SAPI 老音库。

流程：合成 mp3 → 转 16k 单声道 wav → 超窗则 atempo 适配 → 混音 → 字幕 → 烧录。
前置：visual.mp4（已含定格的视觉轨）必须存在。
"""
import asyncio, io, json, os, subprocess, sys
import edge_tts

ROOT = r"D:\vibecoding杯"
WORK = os.path.join(ROOT, "video", "work")
FF = os.path.join(ROOT, r".tools\ffmpeg\ffmpeg-9.0.2-essentials_build\bin\ffmpeg.exe")
FP = os.path.join(ROOT, r".tools\ffmpeg\ffmpeg-9.0.2-essentials_build\bin\ffprobe.exe")
VISUAL = os.path.join(WORK, "visual.mp4")

VOICE = "zh-CN-XiaoxiaoNeural"
RATE = "+6%"

RAW = os.path.join(WORK, "edge_raw")
FIT = os.path.join(WORK, "edge_fit")
os.makedirs(RAW, exist_ok=True)
os.makedirs(FIT, exist_ok=True)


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


async def synth_all(items):
    """串行 + 重试：edge 服务对并发请求会返回 NoAudioReceived。"""
    for i, it in enumerate(items, start=1):
        mp3 = os.path.join(RAW, "c%02d.mp3" % i)
        last = None
        for attempt in range(1, 4):
            try:
                c = edge_tts.Communicate(it["text"], VOICE, rate=RATE)
                await c.save(mp3)
                if os.path.exists(mp3) and os.path.getsize(mp3) > 2000:
                    print("  tts %02d ok (%d B, try %d)" % (i, os.path.getsize(mp3), attempt))
                    break
                last = "empty file"
            except Exception as e:
                last = str(e)
            await asyncio.sleep(1.5 * attempt)
        else:
            print("  tts %02d FAILED: %s" % (i, last))
            sys.exit(1)


def main():
    if not os.path.exists(VISUAL):
        print("缺少 visual.mp4，请先运行：$env:VISUAL_ONLY=1; python video/work/add-holds.py")
        sys.exit(1)

    total = dur(VISUAL)
    print("视觉轨: %.2fs  音色: %s" % (total, VOICE))

    items = json.load(io.open(os.path.join(WORK, "narration_long.json"), encoding="utf-8-sig"))
    asyncio.run(synth_all(items))
    print("合成完成: %d 段" % len(items))

    fitted = []
    for i, it in enumerate(items, start=1):
        mp3 = os.path.join(RAW, "c%02d.mp3" % i)
        wav = os.path.join(RAW, "c%02d.wav" % i)
        run([FF, "-y", "-i", mp3, "-ar", "16000", "-ac", "1", wav])
        d = dur(wav)
        win = it["end"] - it["start"]
        out = os.path.join(FIT, "c%02d.wav" % i)
        if d > win - 0.3:
            tempo = min(1.4, d / max(0.5, win - 0.3))
            run([FF, "-y", "-i", wav, "-filter:a", "atempo=%.3f" % tempo, out])
            print("  cue %02d: %.2fs > %.2fs → atempo %.2f → %.2fs" % (i, d, win, tempo, dur(out)))
        else:
            run([FF, "-y", "-i", wav, "-c", "copy", out])
            print("  cue %02d: %.2fs / %.2fs" % (i, d, win))
        fitted.append({"start": it["start"], "file": out, "text": it["text"], "win": win})

    # 混音
    args = [FF, "-y", "-f", "lavfi", "-t", "%.3f" % total, "-i", "anullsrc=r=16000:cl=mono"]
    filters, mix = [], "[0:a]"
    for i, f in enumerate(fitted, start=1):
        args += ["-i", f["file"]]
        filters.append("[%d:a]adelay=%d:all=1[a%d]" % (i, int(f["start"] * 1000), i))
        mix += "[a%d]" % i
    fc = ";".join(filters) + ";" + mix + "amix=inputs=%d:normalize=0,loudnorm=I=-16:TP=-1.5:LRA=11[aout]" % (len(fitted) + 1)
    args += ["-filter_complex", fc, "-map", "[aout]", "-c:a", "aac", "-b:a", "192k",
             os.path.join(WORK, "mix_edge.m4a")]
    run(args)

    # 字幕
    blocks = []
    for i, f in enumerate(fitted, start=1):
        d = dur(f["file"])
        end = min(f["start"] + d + 0.3, f["start"] + f["win"])
        blocks.append("%d\n%s --> %s\n%s\n" % (i, ts(f["start"]), ts(end), wrap(f["text"])))
    io.open(os.path.join(WORK, "subs_edge.srt"), "w", encoding="utf-8", newline="\n").write("\n".join(blocks))
    print("字幕: %d 条" % len(blocks))

    # 烧录
    style = ("FontName=Microsoft YaHei,FontSize=10,PrimaryColour=&H00FFFFFF,OutlineColour=&H00000000,"
             "BorderStyle=1,Outline=1.4,Shadow=0,MarginV=24,Alignment=2")
    out_mp4 = os.path.join(WORK, "final_edge.mp4")
    run([FF, "-y", "-i", VISUAL, "-i", os.path.join(WORK, "mix_edge.m4a"),
         "-map", "0:v:0", "-map", "1:a:0",
         "-vf", "subtitles=subs_edge.srt:force_style='%s'" % style,
         "-c:v", "libx264", "-crf", "21", "-preset", "medium", "-pix_fmt", "yuv420p",
         "-c:a", "aac", "-b:a", "160k", "-movflags", "+faststart", "-shortest", out_mp4])
    print("成片: %.2fs, %.1f MB" % (dur(out_mp4), os.path.getsize(out_mp4) / 1024 / 1024))


if __name__ == "__main__":
    main()
