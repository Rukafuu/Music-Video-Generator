#!/usr/bin/env python3
"""
Prepara remotion-scenes/src/data/songData.json a partir de:
  - config/timeline.json
  - build/beats.json
  - build/karaoke.ass
  - build/audio_energy.json
"""

from __future__ import annotations

import argparse
import json
import re
from pathlib import Path
from typing import Any

from project_config import add_project_arg, load_project, resolve_input, resolve_output


def parse_ass_time(ts: str) -> float:
    h, m, s_cs = ts.strip().split(":")
    s, cs = s_cs.split(".")
    return int(h) * 3600 + int(m) * 60 + int(s) + int(cs) / 100.0


def parse_karaoke_ass(ass_path: Path) -> list[dict[str, Any]]:
    lines: list[dict[str, Any]] = []
    for raw in ass_path.read_text(encoding="utf-8").splitlines():
        if not raw.startswith("Dialogue:"):
            continue
        parts = raw.split(",", 9)
        if len(parts) < 10:
            continue
        start = parse_ass_time(parts[1])
        end = parse_ass_time(parts[2])
        raw_text = parts[9]
        # Extrair tokens {\kf...} ou {\k...}
        words: list[dict[str, Any]] = []
        cursor = start
        pattern = re.compile(r"\{\\(kf|k)(\d+)\}([^\{]*)")
        for m in pattern.finditer(raw_text):
            tag_type, cs_str, token = m.group(1), m.group(2), m.group(3)
            dur = int(cs_str) / 100.0
            if tag_type == "k" and not token.strip():
                cursor += dur
                continue
            w_start = round(cursor, 4)
            w_end = round(cursor + dur, 4)
            if token:
                words.append({"text": token, "start": w_start, "end": w_end})
            cursor += dur

        clean_text = re.sub(r"\{[^}]*\}", "", raw_text).strip()
        lines.append({
            "start": round(start, 4),
            "end": round(end, 4),
            "text": clean_text,
            "words": words,
        })
    return lines


def main() -> None:
    parser = argparse.ArgumentParser(description="Prepara songData.json para o Remotion a partir do project.json")
    add_project_arg(parser)
    args = parser.parse_args()

    cfg, base_dir, _ = load_project(args.project)
    outputs = cfg.get("outputs", {})
    timeline_path = resolve_input(base_dir, outputs.get("timeline", "config/timeline.json"))
    beats_path = resolve_input(base_dir, outputs.get("beats", "build/beats.json"))
    ass_path = resolve_input(base_dir, outputs.get("karaokeAss", "build/karaoke.ass"))
    energy_path = resolve_input(base_dir, outputs.get("audioEnergy", "build/audio_energy.json"))
    out_path = Path(__file__).resolve().parent.parent / "remotion-scenes" / "src" / "data" / "songData.json"

    timeline = json.loads(timeline_path.read_text(encoding="utf-8"))
    beats_raw = json.loads(beats_path.read_text(encoding="utf-8"))
    lyrics = parse_karaoke_ass(ass_path)

    # Compactar energia de áudio para 30fps (metade do tamanho, interpolação suave no Remotion)
    energy_raw = json.loads(energy_path.read_text(encoding="utf-8"))
    rms_60 = energy_raw.get("rms", [])
    bands_60 = energy_raw.get("bands", [])
    rms_30 = [round(float(rms_60[i]), 3) for i in range(0, len(rms_60), 2)]
    # Reduzir 16 bandas -> 8 bandas para o visualizador minimalista
    bands_30 = []
    for i in range(0, len(bands_60), 2):
        row = bands_60[i]
        reduced = [round(float((row[j * 2] + row[j * 2 + 1]) * 0.5), 3) for j in range(8)]
        bands_30.append(reduced)

    kicks = [round(float(k["t"]), 4) for k in beats_raw.get("kicks", [])]
    claps = [round(float(c["t"]), 4) for c in beats_raw.get("claps", [])]

    project_meta = {
        "slug": cfg.get("slug", "zero_to_one"),
        "title": cfg.get("title", timeline.get("track", "Zero to One")),
        "subtitle": cfg.get("subtitle", "0 と 1"),
        "subtitleCompact": cfg.get("subtitleCompact", "0と1"),
        "edition": cfg.get("edition", "MURASAMI EDITION"),
        "artist": cfg.get("artist", "Murasami"),
        "artistRole": cfg.get("artistRole", "Murasami (Usami Counterpart)"),
        "producer": cfg.get("producer", "Reskyume"),
        "fps": int(cfg.get("fps", 60)),
        "palette": cfg.get("palette", {}),
        "remotion": cfg.get("remotion", {}),
        "credits": cfg.get("credits", {}),
        "shorts": cfg.get("shorts", {}),
    }

    payload = {
        "track": timeline.get("track", cfg.get("title", "Zero to One")),
        "duration": timeline["duration"],
        "bpm": timeline["bpm"],
        "sections": [
            {
                "id": s["id"],
                "type": s["type"],
                "start": s["start"],
                "end": s["end"],
                "duration": s["duration"],
            }
            for s in timeline["sections"]
        ],
        "kicks": kicks,
        "claps": claps,
        "lyrics": lyrics,
        "energyFps": 30,
        "rms": rms_30,
        "bands": bands_30,
        "project": project_meta,
    }

    out_path.parent.mkdir(parents=True, exist_ok=True)
    out_path.write_text(json.dumps(payload, ensure_ascii=False), encoding="utf-8")
    print(f"[ok] Salvo: {out_path} ({len(lyrics)} linhas, {len(kicks)} kicks, {len(rms_30)} frames de energia @ 30fps)")


if __name__ == "__main__":
    main()
