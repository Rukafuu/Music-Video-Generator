#!/usr/bin/env python3
"""
Helper compartilhado para carregar project.json e resolver caminhos relativos.
Permite que todos os scripts do pipeline aceitem `--project <caminho>`.
"""

from __future__ import annotations

import argparse
import json
from pathlib import Path
from typing import Any


ROOT_DIR = Path(__file__).resolve().parent.parent
DEFAULT_PROJECT_PATH = ROOT_DIR / "project.json"


def add_project_arg(parser: argparse.ArgumentParser) -> None:
    """Adiciona flag padrão `--project` ao parser CLI."""
    parser.add_argument(
        "--project",
        default=str(DEFAULT_PROJECT_PATH),
        help="Caminho para o arquivo project.json (padrão: project.json na raiz)",
    )


def load_project(project_path: str | Path | None = None) -> tuple[dict[str, Any], Path, Path]:
    """
    Carrega project.json e retorna (config, base_dir, resolved_project_path).
    `base_dir` é o diretório do próprio project.json.
    """
    p = Path(project_path) if project_path else DEFAULT_PROJECT_PATH
    if not p.is_absolute():
        candidate = (Path.cwd() / p).resolve()
        p = candidate if candidate.exists() else (ROOT_DIR / p).resolve()
    else:
        p = p.resolve()

    if not p.is_file():
        raise FileNotFoundError(f"Arquivo de projeto não encontrado: {p}")

    cfg = json.loads(p.read_text(encoding="utf-8"))
    return cfg, p.parent, p


def resolve_input(base_dir: Path, rel_or_abs: str | Path) -> Path:
    """Resolve caminho de entrada: relativo a `base_dir` (com fallback para `ROOT_DIR`)."""
    p = Path(rel_or_abs)
    if p.is_absolute():
        return p
    local = (base_dir / p).resolve()
    if local.exists():
        return local
    root_candidate = (ROOT_DIR / p).resolve()
    return root_candidate if root_candidate.exists() else local


def resolve_output(base_dir: Path, rel_or_abs: str | Path) -> Path:
    """Resolve caminho de saída sempre relativo a `base_dir` (ou absoluto se já for)."""
    p = Path(rel_or_abs)
    return p if p.is_absolute() else (base_dir / p).resolve()
