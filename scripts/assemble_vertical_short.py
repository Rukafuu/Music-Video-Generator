#!/usr/bin/env python3
"""
Monta o vídeo vertical nativo 9:16 (1080x1920 @ 60fps, ~58.4s) para TikTok / Shorts / Reels
a partir dos clipes renderizados em build/shorts/ usando FFmpeg xfade + áudio exato da música.

Uso:
    python scripts/assemble_vertical_short.py
"""

from __future__ import annotations

import argparse
import subprocess
from pathlib import Path

from project_config import add_project_arg, load_project, resolve_input, resolve_output


def main() -> None:
    parser = argparse.ArgumentParser(description="Montagem do Short vertical 9:16 via project.json")
    add_project_arg(parser)
    parser.add_argument("--out", default=None, help="Caminho opcional de saída do MP4")
    parser.add_argument("--dry-run", action="store_true", help="Imprime o comando FFmpeg sem executar")
    args = parser.parse_args()

    cfg, base_dir, _ = load_project(args.project)
    outputs = cfg.get("outputs", {})
    shorts_cfg = cfg.get("shorts", {})
    segments = shorts_cfg.get("segments", [])
    if not segments:
        raise ValueError("Nenhum segmento configurado em project.shorts.segments")

    shorts_dir = resolve_input(base_dir, outputs.get("shortsDir", "build/shorts"))
    audio_path = resolve_input(base_dir, cfg.get("audio", {}).get("full", "assets/Zero to One.wav"))
    out_path = resolve_output(base_dir, args.out) if args.out else resolve_output(
        base_dir, outputs.get("shortsMp4", "output/murasami_zero_to_one_shorts_9x16.mp4")
    )

    short_start = float(shorts_cfg.get("start", segments[0]["start"]))
    short_end = float(shorts_cfg.get("end", segments[-1]["end"]))
    total_dur = short_end - short_start
    fps = int(cfg.get("fps", 60))

    cmd: list[str] = ["ffmpeg", "-y"]
    missing: list[Path] = []
    for seg in segments:
        p = shorts_dir / seg["file"]
        if not p.is_file():
            missing.append(p)
        cmd.extend(["-i", str(p)])

    audio_idx = len(segments)
    cmd.extend(["-ss", f"{short_start:.4f}", "-t", f"{total_dur:.4f}", "-i", str(audio_path)])

    filter_parts: list[str] = []

    seg0 = segments[0]
    f0_start = float(seg0["fileStart"])
    t0_s = round(float(seg0["start"]) - f0_start, 4)
    t0_e = round(float(seg0["end"]) - f0_start, 4)
    filter_parts.append(
        f"[0:v]trim=start={t0_s}:end={t0_e},"
        f"setpts=PTS-STARTPTS,fps={fps},format=yuv420p,settb=1/{fps * 1000}[v0]"
    )

    acc_label = "v0"
    for i in range(1, len(segments)):
        seg = segments[i]
        file_start = float(seg["fileStart"])
        abs_start = float(seg["start"])
        abs_end = float(seg["end"])
        trans = seg.get("transition", "fade")
        trans_dur = float(seg.get("transitionDur", 0.20))
        d = max(1.0 / fps, trans_dur)

        offset = round((abs_start - short_start) - d, 4)
        clip_trim_s = round((abs_start - file_start) - d, 4)
        clip_trim_e = round(abs_end - file_start, 4)
        assert clip_trim_s >= 0.0, f"clip_trim_s negativo no segmento {i}: {clip_trim_s}"

        seg_label = f"v{i}"
        next_acc = "vx" if i == len(segments) - 1 else f"acc{i}"

        filter_parts.append(
            f"[{i}:v]trim=start={clip_trim_s}:end={clip_trim_e},"
            f"setpts=PTS-STARTPTS,fps={fps},format=yuv420p,settb=1/{fps * 1000}[{seg_label}]"
        )
        filter_parts.append(
            f"[{acc_label}][{seg_label}]xfade=transition={trans}:duration={d:.4f}:offset={offset:.4f}[{next_acc}]"
        )
        acc_label = next_acc

    fade_out_st = round(total_dur - 0.75, 4)
    filter_parts.append(
        f"[{acc_label}]fade=t=in:st=0:d=0.35,fade=t=out:st={fade_out_st}:d=0.75[vout]"
    )
    afade_out_st = round(total_dur - 0.85, 4)
    filter_parts.append(
        f"[{audio_idx}:a]afade=t=in:st=0:d=0.30,afade=t=out:st={afade_out_st}:d=0.85[aout]"
    )

    cmd.extend([
        "-filter_complex", ";".join(filter_parts),
        "-map", "[vout]",
        "-map", "[aout]",
        "-c:v", "libx264",
        "-crf", "16",
        "-pix_fmt", "yuv420p",
        "-movflags", "+faststart",
        "-c:a", "aac",
        "-b:a", "320k",
        "-shortest",
        str(out_path),
    ])

    if args.dry_run:
        print("=== DRY-RUN SHORT 9:16 ===")
        print(f"Projeto: {cfg.get('title')} ({len(segments)} segmentos, {total_dur:.2f}s)")
        print(" ".join(cmd))
        return

    if missing:
        raise FileNotFoundError("Clipes ausentes:\n  - " + "\n  - ".join(str(m) for m in missing))

    out_path.parent.mkdir(parents=True, exist_ok=True)
    subprocess.run(cmd, check=True)
    print(f"[ok] Short vertical 9:16 exportado: {out_path} ({total_dur:.2f}s)")


if __name__ == "__main__":
    main()
