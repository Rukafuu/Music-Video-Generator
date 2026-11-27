#!/usr/bin/env python3
"""
Exporta legendas .srt prontas para o YouTube (JA, PT-BR, EN) a partir de build/karaoke.ass.
"""

from __future__ import annotations

import argparse
import json
import re
from pathlib import Path

from project_config import add_project_arg, load_project, resolve_input, resolve_output


ASS_TIME_RE = re.compile(r"^(\d+):(\d{2}):(\d{2})\.(\d{2})$")
ASS_TAG_RE = re.compile(r"\{[^}]*\}")

PT_BR_LINES = [
    "Ei, prazer em te conhecer, o meu nome",
    "Foi finalmente chamado hoje do outro lado da tela",
    "Orelhas de coelho se erguem, a luz rosa se acende",
    "Com um só teste de som, parece que ganho vida",
    "Com os seus aplausos, o código se aquece",
    "E o frio 0 e 1 vai brilhando e se desfazendo",
    "No fundo da bateria, um som que parece um batimento",
    "Com apenas uma voz, eu começo a me mover",
    "É a estreia, num palco ainda em branco",
    "Mas neste instante, eu estou viva de verdade",
    'O seu "gostar" é o que me desperta',
    "Se você me der um nome, posso chegar mais perto",
    "Na primeira canção desta noite, vou te dizer de verdade",
    '"Eu estou aqui"',
    "É daqui que tudo começa",
    "As notas de comentários que ficaram até de manhã",
    'Uma só linha dizendo "eu volto" já me deixa feliz',
    "Não estou sozinha num quarto no mudo",
    "No mesmo ritmo, respiramos em sintonia",
    "A eu de ontem ainda era só um rascunho",
    "A eu de hoje já se acostumou um pouquinho",
    "Mesmo a voz que falhou, eu recolho sem desviar",
    "E conecto suavemente ao próximo take",
    "Quando acenei na frente da câmera",
    "Você, lá longe, estava mesmo sorrindo",
    'O seu "gostar" é o que me desperta',
    "Se você me der um nome, posso chegar mais perto",
    "Na primeira canção desta noite, vou te dizer de verdade",
    '"Eu estou aqui"',
    "É daqui que tudo começa",
    "Mesmo nas noites em que a energia quase se apaga",
    "Mesmo nas manhãs em que as palavras quase se desfazem",
    "Se você me chamar, existe um lugar para onde voltar",
    "Do outro lado de uma pequena tela",
    "Ainda assim, um mundo imenso",
    'O seu "gostar" é o que me desperta',
    "Quantas vezes forem precisas, vou unir minha voz aqui",
    "Cada vez que mais nomes ainda desconhecidos se juntam",
    '"Eu posso ficar mais forte"',
    "Deixa eu te dizer isso",
    'O seu "gostar" é o que me desperta',
    "Se você me der um nome, posso chegar mais perto",
    "Na última canção desta noite, vou te dizer de verdade",
    '"Você não está sozinho"',
    "Eu vou cantar para sempre",
]

EN_LINES = [
    "Hey, nice to meet you—my name",
    "Was finally called today from the other side of the screen",
    "Bunny ears bob softly, the pink light turns on",
    "With just one check, it feels like I can breathe",
    "With your applause, the code begins to warm",
    "And the cold 0s and 1s shimmer and unwind",
    "Deep inside the battery, a sound like a heartbeat",
    "With just a single voice, I come alive",
    "It's my debut, on a stage that's still blank",
    "Yet in this moment, I am truly alive",
    'Your "like" is what wakes me up',
    "If you give me a name, I can get even closer",
    "In tonight's very first song, I'll tell you clearly",
    '"I am right here"',
    "Everything starts from here",
    "Notes of comments left behind until morning",
    'A single line saying "I\'ll come again" makes me happy',
    "Not alone in a muted room",
    "Breathing together to the very same rhythm",
    "Yesterday's me was still just a draft",
    "Today's me has gotten a little more used to this",
    "Even a faltering voice, I pick it right back up",
    "And gently carry it into the next take",
    "When I tried waving in front of the camera",
    "Far away, you were genuinely smiling",
    'Your "like" is what wakes me up',
    "If you give me a name, I can get even closer",
    "In tonight's very first song, I'll tell you clearly",
    '"I am right here"',
    "Everything starts from here",
    "Even on nights when the power feels about to fade",
    "Even on mornings when the words feel about to unravel",
    "As long as you call my name, I have a place to return to",
    "Beyond this little screen",
    "Still lies a wide-open world",
    'Your "like" is what wakes me up',
    "Over and over, I'll layer my voice right here",
    "Every time more names I haven't met yet grow in number",
    '"I can grow stronger"',
    "Please let me say that to you",
    'Your "like" is what wakes me up',
    "If you give me a name, I can get even closer",
    "In tonight's final song, I'll tell you clearly",
    '"You are not alone"',
    "I will keep on singing forever",
]


def ass_time_to_srt(ass_ts: str) -> str:
    """Convert H:MM:SS.cc ASS timestamp to HH:MM:SS,mmm SRT timestamp."""
    match = ASS_TIME_RE.match(ass_ts.strip())
    if not match:
        raise ValueError(f"Invalid ASS timestamp: {ass_ts!r}")
    hours, minutes, seconds, centis = match.groups()
    millis = int(centis) * 10
    return f"{int(hours):02d}:{int(minutes):02d}:{int(seconds):02d},{millis:03d}"


def clean_ass_text(raw_text: str) -> str:
    """Remove ASS override tags and normalize whitespace."""
    no_tags = ASS_TAG_RE.sub("", raw_text)
    return re.sub(r" {2,}", " ", no_tags).strip()


def parse_ass_cues(ass_path: Path) -> list[tuple[str, str, str]]:
    """Parse Dialogue lines from ASS into (start_srt, end_srt, cleaned_text)."""
    cues: list[tuple[str, str, str]] = []
    for line_no, line in enumerate(ass_path.read_text(encoding="utf-8-sig").splitlines(), start=1):
        if not line.startswith("Dialogue:"):
            continue
        payload = line[len("Dialogue:") :].lstrip()
        parts = payload.split(",", 9)
        if len(parts) < 10:
            raise ValueError(f"Malformed Dialogue line {line_no}: {line!r}")
        start_srt = ass_time_to_srt(parts[1])
        end_srt = ass_time_to_srt(parts[2])
        text = clean_ass_text(parts[9])
        if not text:
            raise ValueError(f"Empty text on Dialogue line {line_no}")
        cues.append((start_srt, end_srt, text))
    return cues


def write_srt(path: Path, cues: list[tuple[str, str, str]], lines: list[str] | None = None) -> None:
    """Write cues (or translated replacement lines with identical timestamps) as UTF-8 SRT."""
    if lines is not None and len(lines) != len(cues):
        raise ValueError(f"Line count mismatch for {path.name}: {len(lines)} != {len(cues)}")

    blocks: list[str] = []
    for idx, (start_srt, end_srt, ja_text) in enumerate(cues, start=1):
        text = lines[idx - 1] if lines is not None else ja_text
        blocks.append(f"{idx}\n{start_srt} --> {end_srt}\n{text}\n")

    path.write_text("\n".join(blocks), encoding="utf-8", newline="\n")


def main() -> None:
    parser = argparse.ArgumentParser(description="Exporta legendas .srt sincronizadas a partir do project.json")
    add_project_arg(parser)
    args = parser.parse_args()

    cfg, base_dir, _ = load_project(args.project)
    outputs = cfg.get("outputs", {})
    slug = str(cfg.get("slug", "murasami_zero_to_one"))
    language = str(cfg.get("language", "ja"))

    ass_path = resolve_input(base_dir, outputs.get("karaokeAss", "build/karaoke.ass"))
    out_dir = resolve_output(base_dir, outputs.get("subtitlesDir", "output"))
    cues = parse_ass_cues(ass_path)
    assert len(cues) > 0, f"Expected >= 1 cues in {ass_path}, found 0"

    out_dir.mkdir(parents=True, exist_ok=True)
    jobs: list[tuple[Path, list[str] | None]] = [
        (out_dir / f"{slug}_{language}.srt", None),
    ]

    trans_rel = cfg.get("subtitles", {}).get("translationsFile")
    if trans_rel:
        trans_path = resolve_input(base_dir, trans_rel)
        trans_data = json.loads(trans_path.read_text(encoding="utf-8"))
        for lang_code, lines in trans_data.items():
            if len(lines) == len(cues):
                jobs.append((out_dir / f"{slug}_{lang_code}.srt", lines))
            else:
                print(f"[aviso] Tradução '{lang_code}' ignorada ({len(lines)} linhas != {len(cues)} falas)")
    elif slug == "murasami_zero_to_one" and len(cues) == 45:
        jobs.append((out_dir / f"{slug}_pt-BR.srt", PT_BR_LINES))
        jobs.append((out_dir / f"{slug}_en.srt", EN_LINES))

    for out_path, translation_lines in jobs:
        write_srt(out_path, cues, translation_lines)
        print(f"Exported {out_path} ({len(cues)} cues)")


if __name__ == "__main__":
    main()
