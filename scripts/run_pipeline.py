#!/usr/bin/env python3
"""
Orquestrador unificado do pipeline de MV / AMV Híbrido dirigido por project.json.

Exemplos:
  python scripts/run_pipeline.py --project project.json --steps all --dry-run
  python scripts/run_pipeline.py --project project.json --steps analyze,choreography,render,assemble,shorts,subtitles
"""

from __future__ import annotations

import argparse
import os
import subprocess
import sys
from pathlib import Path

from project_config import ROOT_DIR, add_project_arg, load_project, resolve_output


ALL_STEPS = ("analyze", "choreography", "render", "assemble", "shorts", "subtitles")


def run_step_cmd(cmd: list[str], cwd: Path, dry_run: bool) -> None:
    printable = " ".join(f'"{c}"' if " " in str(c) else str(c) for c in cmd)
    if dry_run:
        print(f"  [dry-run] ({cwd.name}) $ {printable}")
        return
    print(f"  [run] ({cwd.name}) $ {printable}")
    # Em Windows, npx precisa de shell=True ou npx.cmd
    use_shell = os.name == "nt" and cmd[0] in ("npx", "npm")
    subprocess.run(cmd, cwd=str(cwd), check=True, shell=use_shell)


def parse_steps(steps_arg: str) -> list[str]:
    if steps_arg.strip().lower() == "all":
        return list(ALL_STEPS)
    selected = [s.strip() for s in steps_arg.split(",") if s.strip()]
    invalid = [s for s in selected if s not in ALL_STEPS]
    if invalid:
        raise ValueError(f"Etapas inválidas: {invalid}. Válidas: {', '.join(ALL_STEPS)}, all")
    return selected


def main() -> None:
    parser = argparse.ArgumentParser(description="Executa etapas do pipeline AMV a partir de project.json")
    add_project_arg(parser)
    parser.add_argument(
        "--steps",
        default="all",
        help="Etapas separadas por vírgula (analyze,choreography,render,assemble,shorts,subtitles) ou 'all'",
    )
    parser.add_argument("--dry-run", action="store_true", help="Apenas exibe os comandos sem executar")
    parser.add_argument("--blender", default="blender", help="Executável do Blender (padrão: blender)")
    args = parser.parse_args()

    cfg, base_dir, project_path = load_project(args.project)
    steps = parse_steps(args.steps)
    outputs = cfg.get("outputs", {})
    rem_cfg = cfg.get("remotion", {})
    shorts_cfg = cfg.get("shorts", {})
    py = sys.executable

    print(f"=== Pipeline AMV: {cfg.get('title', 'Zero to One')} ({project_path.name}) ===")
    print(f"Etapas: {', '.join(steps)}")

    for step in steps:
        print(f"\n--- Etapa: {step} ---")
        if step == "analyze":
            run_step_cmd([py, "scripts/sync_audio.py", "--project", str(project_path)], ROOT_DIR, args.dry_run)
            run_step_cmd([py, "scripts/extract_beats.py", "--project", str(project_path)], ROOT_DIR, args.dry_run)
            run_step_cmd([py, "scripts/extract_audio_energy.py", "--project", str(project_path)], ROOT_DIR, args.dry_run)
            run_step_cmd([py, "scripts/prepare_remotion_data.py", "--project", str(project_path)], ROOT_DIR, args.dry_run)

        elif step == "choreography":
            run_step_cmd(
                [args.blender, "-b", "-P", "scripts/build_choreography.py", "--", "--project", str(project_path)],
                ROOT_DIR,
                args.dry_run,
            )

        elif step == "render":
            stage_out = resolve_output(base_dir, outputs.get("stageRaw", "build/stage_raw.mp4"))
            lyric_out = resolve_output(base_dir, outputs.get("lyricRaw", "build/lyric_raw.mp4"))
            remotion_out = resolve_output(base_dir, outputs.get("remotionRaw", "build/remotion_raw.mp4"))
            comp_id = rem_cfg.get("compositionId", "ZeroToOneRemotion")

            run_step_cmd(
                ["node", "renderer/render.mjs", "--full", "--project", str(project_path), "--out", str(stage_out)],
                ROOT_DIR,
                args.dry_run,
            )
            run_step_cmd(
                ["node", "lyric-video/render.mjs", "--full", "--project", str(project_path), "--out", str(lyric_out)],
                ROOT_DIR,
                args.dry_run,
            )
            run_step_cmd(
                ["npx", "remotion", "render", comp_id, str(remotion_out)],
                ROOT_DIR / "remotion-scenes",
                args.dry_run,
            )

        elif step == "assemble":
            run_step_cmd([py, "scripts/assemble_hybrid_mv.py", "--project", str(project_path)], ROOT_DIR, args.dry_run)

        elif step == "shorts":
            if not shorts_cfg.get("enabled", False):
                print("  [skip] shorts.enabled == false neste project.json")
                continue
            shorts_dir = resolve_output(base_dir, outputs.get("shortsDir", "build/shorts"))
            sw = str(int(shorts_cfg.get("width", 1080)))
            sh = str(int(shorts_cfg.get("height", 1920)))
            bridge_comp = rem_cfg.get("shortsBridgeCompositionId", "ZeroToOneShortsBridge")

            for seg in shorts_cfg.get("segments", []):
                seg_out = shorts_dir / seg["file"]
                src = seg["source"]
                if src == "remotion_bridge":
                    run_step_cmd(
                        ["npx", "remotion", "render", bridge_comp, str(seg_out)],
                        ROOT_DIR / "remotion-scenes",
                        args.dry_run,
                    )
                elif src == "threejs":
                    run_step_cmd(
                        [
                            "node",
                            "renderer/render.mjs",
                            "--preview",
                            "--project",
                            str(project_path),
                            "--start",
                            str(seg["fileStart"]),
                            "--duration",
                            str(seg["renderDuration"]),
                            "--width",
                            sw,
                            "--height",
                            sh,
                            "--out",
                            str(seg_out),
                        ],
                        ROOT_DIR,
                        args.dry_run,
                    )
                elif src == "lyric_video":
                    run_step_cmd(
                        [
                            "node",
                            "lyric-video/render.mjs",
                            "--preview",
                            "--project",
                            str(project_path),
                            "--start",
                            str(seg["fileStart"]),
                            "--duration",
                            str(seg["renderDuration"]),
                            "--width",
                            sw,
                            "--height",
                            sh,
                            "--out",
                            str(seg_out),
                        ],
                        ROOT_DIR,
                        args.dry_run,
                    )
                else:
                    raise ValueError(f"Fonte de short desconhecida: {src}")

            run_step_cmd([py, "scripts/assemble_vertical_short.py", "--project", str(project_path)], ROOT_DIR, args.dry_run)

        elif step == "subtitles":
            run_step_cmd([py, "scripts/export_subtitles.py", "--project", str(project_path)], ROOT_DIR, args.dry_run)

    print("\n[ok] Orquestração concluída.")


if __name__ == "__main__":
    main()
