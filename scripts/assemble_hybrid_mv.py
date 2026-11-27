#!/usr/bin/env python3
"""
Montagem híbrida automática (Three.js + Lyric Video + Remotion) usando FFmpeg xfade
a partir de config/timeline.json e config/edit_plan.json.

Exporta: output/usami_zero_to_one_hybrid.mp4
"""

from __future__ import annotations

import argparse
import json
import subprocess
from pathlib import Path
from typing import Any

from project_config import ROOT_DIR, add_project_arg, load_project, resolve_input, resolve_output


def expand_segments(timeline: dict[str, Any], edit_plan: dict[str, Any]) -> list[dict[str, Any]]:
    sections_by_id = {s["id"]: s for s in timeline["sections"]}
    bpm = float(timeline["bpm"])
    sec_per_bar = (60.0 / bpm) * 4.0

    segments: list[dict[str, Any]] = []
    for item in edit_plan["plan"]:
        sec_id = item["section"]
        sec = sections_by_id[sec_id]
        t_start = float(sec["start"])
        t_end = float(sec["end"])
        trans = item.get("transition", "fade")
        trans_dur = float(item.get("transition_dur", 0.30))

        if item.get("mode") == "alternate_bars":
            sources = item["sources"]
            step_sec = sec_per_bar * float(item.get("bars_per_cut", 4))
            inner_trans = item.get("inner_transition", "fade")
            inner_dur = float(item.get("inner_transition_dur", 0.20))
            cursor = t_start
            idx = 0
            while cursor < t_end - 1e-4:
                seg_end = min(t_end, cursor + step_sec)
                segments.append({
                    "section": sec_id,
                    "source": sources[idx % len(sources)],
                    "start": round(cursor, 4),
                    "end": round(seg_end, 4),
                    "transition": trans if idx == 0 else inner_trans,
                    "transition_dur": trans_dur if idx == 0 else inner_dur,
                })
                cursor = seg_end
                idx += 1
        else:
            segments.append({
                "section": sec_id,
                "source": item["source"],
                "start": round(t_start, 4),
                "end": round(t_end, 4),
                "transition": trans,
                "transition_dur": trans_dur,
            })

    return segments


def build_ffmpeg_command(
    segments: list[dict[str, Any]],
    source_paths: dict[str, Path],
    audio_path: Path,
    out_path: Path,
    fps: int = 60,
) -> list[str]:
    unique_sources = sorted({seg["source"] for seg in segments})
    source_to_idx = {src: i for i, src in enumerate(unique_sources)}

    cmd: list[str] = ["ffmpeg", "-y"]
    for src in unique_sources:
        cmd.extend(["-i", str(source_paths[src])])
    audio_idx = len(unique_sources)
    cmd.extend(["-i", str(audio_path)])

    filter_parts: list[str] = []

    # Primeiro segmento sem overlap prévio
    s0 = segments[0]
    in0 = source_to_idx[s0["source"]]
    filter_parts.append(
        f"[{in0}:v]trim=start={s0['start']}:end={s0['end']},"
        f"setpts=PTS-STARTPTS,fps={fps},format=yuv420p,settb=1/{fps * 1000}[v0]"
    )

    acc_label = "v0"
    for i in range(1, len(segments)):
        seg = segments[i]
        in_idx = source_to_idx[seg["source"]]
        d = max(1.0 / fps, float(seg.get("transition_dur", 0.30)))
        trans = seg.get("transition", "fade")
        if trans == "cut":
            trans = "fade"
            d = 1.0 / fps

        # Recorte do segmento i começa d segundos antes da fronteira para manter sincronia exata após xfade
        trim_start = max(0.0, round(seg["start"] - d, 4))
        offset = trim_start
        seg_label = f"v{i}"
        next_acc = "vout" if i == len(segments) - 1 else f"acc{i}"

        filter_parts.append(
            f"[{in_idx}:v]trim=start={trim_start}:end={seg['end']},"
            f"setpts=PTS-STARTPTS,fps={fps},format=yuv420p,settb=1/{fps * 1000}[{seg_label}]"
        )
        filter_parts.append(
            f"[{acc_label}][{seg_label}]xfade=transition={trans}:duration={d:.4f}:offset={offset:.4f}[{next_acc}]"
        )
        acc_label = next_acc

    cmd.extend([
        "-filter_complex", ";".join(filter_parts),
        "-map", f"[{acc_label}]",
        "-map", f"{audio_idx}:a",
        "-c:v", "libx264",
        "-crf", "16",
        "-pix_fmt", "yuv420p",
        "-c:a", "aac",
        "-b:a", "320k",
        "-shortest",
        str(out_path),
    ])
    return cmd


def main() -> None:
    parser = argparse.ArgumentParser(description="Montagem híbrida automática via project.json")
    add_project_arg(parser)
    parser.add_argument("--out", default=None, help="Caminho opcional do MP4 final")
    parser.add_argument("--dry-run", action="store_true", help="Apenas imprime plano de cortes e comando FFmpeg")
    args = parser.parse_args()

    cfg, base_dir, _ = load_project(args.project)
    outputs = cfg.get("outputs", {})
    timeline_path = resolve_input(base_dir, outputs.get("timeline", "config/timeline.json"))
    edit_plan_path = resolve_input(base_dir, outputs.get("editPlan", "config/edit_plan.json"))
    audio_path = resolve_input(base_dir, cfg.get("audio", {}).get("full", "assets/Zero to One.wav"))
    default_out = resolve_output(base_dir, outputs.get("hybridMp4", "output/usami_zero_to_one_hybrid.mp4"))

    timeline = json.loads(timeline_path.read_text(encoding="utf-8"))
    edit_plan = json.loads(edit_plan_path.read_text(encoding="utf-8"))
    segments = expand_segments(timeline, edit_plan)

    output_source_map = {
        "threejs": outputs.get("stageRaw"),
        "remotion": outputs.get("remotionRaw"),
        "lyric_video": outputs.get("lyricRaw"),
    }
    source_paths = {
        k: resolve_input(base_dir, output_source_map.get(k) or v)
        for k, v in edit_plan["sources"].items()
    }
    missing = [f"{k} ({p})" for k, p in source_paths.items() if not p.exists()]

    print("=== PLANO DE MONTAGEM HÍBRIDA (XFADE) ===")
    for i, seg in enumerate(segments, 1):
        print(
            f"  {i:02d}. {seg['section']:<14} | {seg['source']:<11} | "
            f"{seg['start']:7.3f}s -> {seg['end']:7.3f}s | {seg['transition']} ({seg['transition_dur']:.2f}s)"
        )

    out_path = resolve_output(base_dir, args.out) if args.out else default_out
    out_path.parent.mkdir(parents=True, exist_ok=True)
    fps = int(cfg.get("fps", edit_plan.get("fps", 60)))
    cmd = build_ffmpeg_command(segments, source_paths, audio_path, out_path, fps=fps)

    if args.dry_run:
        print("\n[dry-run] Comando FFmpeg:")
        print(" ".join(cmd))
        return

    if missing:
        raise FileNotFoundError(
            "Fontes de vídeo ausentes para montagem:\n  - " + "\n  - ".join(missing)
        )

    subprocess.run(cmd, check=True)
    print(f"[ok] Vídeo híbrido exportado: {out_path}")


if __name__ == "__main__":
    main()
