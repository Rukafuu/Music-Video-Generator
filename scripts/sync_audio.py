#!/usr/bin/env python3
"""
Extração automática de timestamps, karaokê (.ass) e lip-sync 60fps (.json)
para o AMV "Zero to One" (Usami).

Entradas:
  - assets/Zero to One.wav
  - assets/acapella.wav
  - assets/usami lyrics.txt

Saídas:
  - config/timeline.json
  - build/karaoke.ass
  - build/lipsync.json
"""

from __future__ import annotations

import argparse
import json
import re
from pathlib import Path
from typing import Any

import librosa
import numpy as np
import stable_whisper
import torch

from project_config import add_project_arg, load_project, resolve_input, resolve_output


ROOT_DIR = Path(__file__).resolve().parent.parent


TAG_MAP = {
    "Verse 1": "verse_1",
    "Pre-Chorus": ["pre_chorus_1", "pre_chorus_2"],
    "Chorus": ["chorus_1", "chorus_2"],
    "Verse 2": "verse_2",
    "Bridge": "bridge",
    "Final Chorus": "final_chorus",
}


def parse_lyrics(path: Path) -> list[dict[str, Any]]:
    """Lê usami lyrics.txt e retorna blocos ordenados com suas linhas."""
    text = path.read_text(encoding="utf-8")
    sections: list[dict[str, Any]] = []
    seen_counts: dict[str, int] = {}
    current: dict[str, Any] | None = None

    for raw_line in text.splitlines():
        line = raw_line.strip()
        if not line:
            continue
        match = re.fullmatch(r"\[(.+?)\]", line)
        if match:
            tag = match.group(1).strip()
            mapped = TAG_MAP.get(tag)
            if isinstance(mapped, list):
                idx = seen_counts.get(tag, 0)
                seen_counts[tag] = idx + 1
                sec_id = mapped[idx] if idx < len(mapped) else f"{tag.lower().replace(' ', '_')}_{idx + 1}"
            elif isinstance(mapped, str):
                sec_id = mapped
            else:
                sec_id = re.sub(r"[^a-z0-9]+", "_", tag.lower()).strip("_")

            current = {"id": sec_id, "tag": tag, "lines": []}
            sections.append(current)
        else:
            if current is None:
                current = {"id": "intro_vocals", "tag": "Intro", "lines": []}
                sections.append(current)
            current["lines"].append(line)

    return [s for s in sections if s["lines"]]


def normalize_jp_char(ch: str) -> str:
    """Normaliza caractere para comparação entre letra original e saída do Whisper."""
    if ch.isspace() or ch in "、。！？「」『』・,.!?\"'()（）":
        return ""
    return ch


def align_vocals(acapella_path: Path, sections: list[dict[str, Any]], language: str = "ja") -> list[dict[str, Any]]:
    """
    Executa alinhamento forçado com stable-ts (model.align) no idioma configurado e
    mapeia os timestamps de palavras de volta para cada linha e seção.
    """
    device = "cuda" if torch.cuda.is_available() else "cpu"
    model_name = "small"
    print(f"[stable-ts] Carregando modelo Whisper '{model_name}' em {device} (lang={language})...")
    model = stable_whisper.load_model(model_name, device=device)

    all_lines: list[dict[str, Any]] = []
    for sec in sections:
        for line_text in sec["lines"]:
            all_lines.append({
                "section_id": sec["id"],
                "text": line_text,
                "words": [],
            })

    full_text = "\n".join(item["text"] for item in all_lines)
    print(f"[stable-ts] Executando model.align() em {acapella_path.name} ({len(all_lines)} linhas)...")
    result = model.align(str(acapella_path), full_text, language=language, vad=True)

    # Extrair todas as palavras alinhadas em ordem
    aligned_words: list[dict[str, Any]] = []
    for seg in result.segments:
        for w in seg.words:
            aligned_words.append({
                "word": w.word,
                "start": float(w.start),
                "end": float(w.end),
            })

    if not aligned_words:
        raise RuntimeError("Nenhuma palavra foi alinhada pelo stable-ts.")

    # Mapear palavras alinhadas sequencialmente para as linhas originais
    # Contando caracteres não-pontuação para manter correspondência exata
    word_idx = 0
    total_words = len(aligned_words)

    for line_item in all_lines:
        target_chars = "".join(normalize_jp_char(c) for c in line_item["text"])
        target_len = len(target_chars)
        collected_len = 0
        line_words: list[dict[str, Any]] = []

        while word_idx < total_words and collected_len < target_len:
            w = aligned_words[word_idx]
            norm_w = "".join(normalize_jp_char(c) for c in w["word"])
            line_words.append(w)
            collected_len += len(norm_w)
            word_idx += 1

        # Se a última palavra tiver pontuação pendente na próxima, não avançar além
        if not line_words and word_idx < total_words:
            line_words.append(aligned_words[word_idx])
            word_idx += 1

        line_item["words"] = line_words
        line_item["start"] = line_words[0]["start"]
        line_item["end"] = line_words[-1]["end"]

    # Se sobrarem palavras no final (ex: pontuação final), anexar à última linha
    if word_idx < total_words and all_lines:
        all_lines[-1]["words"].extend(aligned_words[word_idx:])
        all_lines[-1]["end"] = all_lines[-1]["words"][-1]["end"]

    # Corrigir palavras iniciais esticadas sobre pausas instrumentais (ex: dance_break)
    for line_item in all_lines:
        words = line_item["words"]
        for i in range(len(words) - 1):
            gap = words[i + 1]["start"] - words[i]["end"]
            if gap > 2.0 and i < max(1, len(words) // 2):
                anchor = words[i + 1]["start"]
                prefix = words[: i + 1]
                step = min(0.45, max(0.2, 1.0 / len(prefix)))
                t_cursor = anchor - step * len(prefix)
                for pw in prefix:
                    pw["start"] = round(t_cursor, 4)
                    pw["end"] = round(t_cursor + step, 4)
                    t_cursor += step
                line_item["start"] = words[0]["start"]
                break

    return all_lines


def analyze_full_track(full_audio_path: Path, first_vocal_start: float) -> dict[str, Any]:
    """Extrai BPM, beat_times, duração exata e pico do chime na introdução."""
    print(f"[librosa] Analisando {full_audio_path.name}...")
    y, sr = librosa.load(str(full_audio_path), sr=None, mono=True)
    duration = float(len(y) / sr)

    tempo, beat_frames = librosa.beat.beat_track(y=y, sr=sr, units="frames")
    if isinstance(tempo, np.ndarray):
        bpm = float(tempo.item())
    else:
        bpm = float(tempo)

    beat_times = librosa.frames_to_time(beat_frames, sr=sr).tolist()
    beat_times = [round(float(t), 4) for t in beat_times]

    # Detectar pico do chime de transição na intro (entre 0.5s e first_vocal_start)
    intro_end_sample = int(min(first_vocal_start, duration) * sr)
    intro_start_sample = int(min(0.5, first_vocal_start * 0.25) * sr)
    chime_peak_time = round(first_vocal_start * 0.5, 4)

    if intro_end_sample > intro_start_sample + 2048:
        y_intro = y[intro_start_sample:intro_end_sample]
        S = np.abs(librosa.stft(y_intro, n_fft=2048, hop_length=256))
        freqs = librosa.fft_frequencies(sr=sr, n_fft=2048)
        # Chime/bell costuma concentrar energia brilhante entre 2kHz e 10kHz
        high_mask = (freqs >= 2000.0) & (freqs <= 10000.0)
        high_energy = S[high_mask, :].mean(axis=0)
        # Combinar com onset strength para pegar o ataque do chime
        onset_env = librosa.onset.onset_strength(y=y_intro, sr=sr, hop_length=256)
        min_len = min(len(high_energy), len(onset_env))
        score = high_energy[:min_len] * (onset_env[:min_len] + 1e-6)
        peak_frame = int(np.argmax(score))
        chime_peak_time = round(float(intro_start_sample / sr + librosa.frames_to_time(peak_frame, sr=sr, hop_length=256)), 4)

    return {
        "duration": round(duration, 4),
        "bpm": round(bpm, 2),
        "beat_times": beat_times,
        "intro_chime_peak": chime_peak_time,
    }


def snap_to_nearest_beat(t: float, beat_times: list[float]) -> float:
    """Alinha um timestamp ao beat mais próximo."""
    if not beat_times:
        return round(t, 4)
    arr = np.asarray(beat_times, dtype=np.float64)
    idx = int(np.argmin(np.abs(arr - t)))
    return round(float(arr[idx]), 4)


def build_timeline(
    sections_meta: list[dict[str, Any]],
    aligned_lines: list[dict[str, Any]],
    audio_info: dict[str, Any],
    track_title: str = "Zero to One",
) -> dict[str, Any]:
    """Constrói timeline.json dinamicamente com seções contíguas alinhadas aos beats."""
    beat_times = audio_info["beat_times"]
    total_duration = audio_info["duration"]

    # Agregar início e fim brutos de cada bloco cantado preservando a ordem da letra
    raw_bounds: dict[str, dict[str, float]] = {}
    ordered_ids: list[str] = []
    for s in sections_meta:
        sid = s["id"]
        if sid not in ordered_ids:
            ordered_ids.append(sid)

    for line in aligned_lines:
        sid = line["section_id"]
        if sid not in raw_bounds:
            raw_bounds[sid] = {"start": line["start"], "end": line["end"]}
        else:
            raw_bounds[sid]["start"] = min(raw_bounds[sid]["start"], line["start"])
            raw_bounds[sid]["end"] = max(raw_bounds[sid]["end"], line["end"])

    vocal_ids = [sid for sid in ordered_ids if sid in raw_bounds]
    if not vocal_ids:
        raise RuntimeError("Nenhuma seção vocal encontrada após alinhamento.")

    snapped_starts = {
        sid: snap_to_nearest_beat(raw_bounds[sid]["start"], beat_times) for sid in vocal_ids
    }
    snapped_ends = {
        sid: snap_to_nearest_beat(raw_bounds[sid]["end"], beat_times) for sid in vocal_ids
    }

    raw_sections: list[tuple[str, str, float, float]] = []
    first_start = snapped_starts[vocal_ids[0]]
    if first_start > 0.5:
        raw_sections.append(("intro_credits", "instrumental", 0.0, first_start))

    break_idx = 1
    for i, sid in enumerate(vocal_ids):
        sec_start = 0.0 if (i == 0 and first_start <= 0.5) else snapped_starts[sid]
        if i + 1 < len(vocal_ids):
            next_sid = vocal_ids[i + 1]
            gap = snapped_starts[next_sid] - snapped_ends[sid]
            if gap >= 4.0:
                sec_end = snapped_ends[sid]
                raw_sections.append((sid, "vocal", sec_start, sec_end))
                break_id = "dance_break" if break_idx == 1 else f"instrumental_break_{break_idx}"
                break_idx += 1
                raw_sections.append((break_id, "instrumental", sec_end, snapped_starts[next_sid]))
            else:
                raw_sections.append((sid, "vocal", sec_start, snapped_starts[next_sid]))
        else:
            last_end = snapped_ends[sid]
            if total_duration - last_end > 0.5:
                raw_sections.append((sid, "vocal", sec_start, last_end))
                raw_sections.append(("outro", "instrumental", last_end, total_duration))
            else:
                raw_sections.append((sid, "vocal", sec_start, total_duration))

    timeline_sections: list[dict[str, Any]] = []
    for sec_id, sec_type, start, end in raw_sections:
        # Garantir monotonicidade estrita caso dois snaps coincidam
        if timeline_sections:
            start = timeline_sections[-1]["end"]
        if end < start:
            end = start
        entry: dict[str, Any] = {
            "id": sec_id,
            "type": sec_type,
            "start": round(start, 4),
            "end": round(end, 4),
            "duration": round(end - start, 4),
        }
        if sec_id == "intro_credits":
            entry["chime_peak"] = audio_info["intro_chime_peak"]
        if sec_id in raw_bounds:
            entry["raw_vocal_start"] = round(raw_bounds[sec_id]["start"], 4)
            entry["raw_vocal_end"] = round(raw_bounds[sec_id]["end"], 4)
        timeline_sections.append(entry)

    return {
        "track": track_title,
        "duration": total_duration,
        "bpm": audio_info["bpm"],
        "intro_chime_peak": audio_info["intro_chime_peak"],
        "sections": timeline_sections,
        "beat_times": beat_times,
    }


def format_ass_time(seconds: float) -> str:
    """Formata segundos para H:MM:SS.cc (ASS)."""
    seconds = max(0.0, seconds)
    total_cs = int(round(seconds * 100.0))
    cs = total_cs % 100
    total_s = total_cs // 100
    s = total_s % 60
    total_m = total_s // 60
    m = total_m % 60
    h = total_m // 60
    return f"{h}:{m:02d}:{s:02d}.{cs:02d}"


def generate_karaoke_ass(
    aligned_lines: list[dict[str, Any]],
    out_path: Path,
    title: str = "Zero to One - Usami AMV Karaoke",
) -> None:
    """Gera karaoke.ass com tags \\kf e offset 0ms."""
    header = f"""[Script Info]
Title: {title}
ScriptType: v4.00+
PlayResX: 1920
PlayResY: 1080
WrapStyle: 0
ScaledBorderAndShadow: yes
YCbCr Matrix: TV.709

[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
Style: Default,Noto Sans JP,64,&H00FFFFFF,&H00FF99CC,&H001A1026,&H80000000,-1,0,0,0,100,100,1,0,1,3,1.5,2,60,60,64,1

[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
"""
    events: list[str] = []
    for line in aligned_lines:
        words = line["words"]
        if not words:
            continue
        line_start = words[0]["start"]
        line_end = words[-1]["end"]

        kf_parts: list[str] = []
        cursor = line_start
        for w in words:
            gap = w["start"] - cursor
            if gap > 0.02:
                gap_cs = max(1, int(round(gap * 100.0)))
                kf_parts.append(f"{{\\k{gap_cs}}}")
            dur_cs = max(1, int(round((w["end"] - w["start"]) * 100.0)))
            token = w["word"].replace("\n", " ")
            kf_parts.append(f"{{\\kf{dur_cs}}}{token}")
            cursor = max(cursor, w["end"])

        text_field = "".join(kf_parts)
        events.append(
            f"Dialogue: 0,{format_ass_time(line_start)},{format_ass_time(line_end)},Default,,0,0,0,,{text_field}"
        )

    out_path.parent.mkdir(parents=True, exist_ok=True)
    out_path.write_text(header + "\n".join(events) + "\n", encoding="utf-8")


def generate_lipsync(acapella_path: Path, out_path: Path, fps: int = 60) -> dict[str, Any]:
    """
    Amostra assets/acapella.wav a 60fps e gera pesos normalizados (0.0-1.0)
    para aa, ih, ou, ee, oh com smoothing temporal.
    """
    print(f"[lipsync] Extraindo visemas a {fps}fps de {acapella_path.name}...")
    y, sr = librosa.load(str(acapella_path), sr=22050, mono=True)
    duration = float(len(y) / sr)
    dt = 1.0 / fps
    n_frames = int(np.ceil(duration * fps))

    n_fft = 1024
    hop_length = max(1, int(round(sr * dt)))
    S = np.abs(librosa.stft(y, n_fft=n_fft, hop_length=hop_length))
    freqs = librosa.fft_frequencies(sr=sr, n_fft=n_fft)

    # Máscaras de bandas espectrais para vogais japonesas (aproximação por formantes F1/F2)
    b_low = (freqs >= 220) & (freqs < 480)       # F1 baixo (i, u)
    b_mid_f1 = (freqs >= 480) & (freqs < 720)    # F1 médio (e, o)
    b_high_f1 = (freqs >= 720) & (freqs < 1150)  # F1 alto (a)
    b_low_f2 = (freqs >= 700) & (freqs < 1300)   # F2 baixo (u, o)
    b_mid_f2 = (freqs >= 1200) & (freqs < 1750)  # F2 médio (a)
    b_high_f2 = (freqs >= 1750) & (freqs < 3200) # F2 alto (i, e)

    # Energia RMS por frame de 60fps
    rms = librosa.feature.rms(S=S, frame_length=n_fft)[0]
    peak_rms = float(np.percentile(rms, 99.5)) if len(rms) > 0 else 1.0
    peak_rms = max(peak_rms, 1e-6)
    noise_floor = peak_rms * 0.035

    raw_weights = np.zeros((n_frames, 5), dtype=np.float64)  # [aa, ih, ou, ee, oh]

    for i in range(n_frames):
        t = i * dt
        stft_idx = min(S.shape[1] - 1, int(round(t * sr / hop_length)))
        frame_rms = float(rms[stft_idx])
        if frame_rms <= noise_floor:
            continue

        spec = S[:, stft_idx]
        e_low = float(spec[b_low].mean())
        e_mf1 = float(spec[b_mid_f1].mean())
        e_hf1 = float(spec[b_high_f1].mean())
        e_lf2 = float(spec[b_low_f2].mean())
        e_mf2 = float(spec[b_mid_f2].mean())
        e_hf2 = float(spec[b_high_f2].mean())

        # Scores heurísticos por vogal
        aa = (e_hf1 * 1.2 + e_mf2 * 0.8) / (e_low + 1e-6)
        ih = (e_low * 0.6 + e_hf2 * 1.4) / (e_hf1 + e_lf2 + 1e-6)
        ou = (e_low * 1.1 + e_lf2 * 0.9) / (e_hf2 + e_hf1 + 1e-6)
        ee = (e_mf1 * 0.9 + e_hf2 * 1.0) / (e_lf2 + 1e-6)
        oh = (e_mf1 * 1.1 + e_lf2 * 1.0) / (e_hf2 + 1e-6)

        vec = np.array([aa, ih, ou, ee, oh], dtype=np.float64)
        vec = np.maximum(vec, 0.0)
        s = vec.sum()
        if s > 1e-8:
            vec /= s

        # Modular pela amplitude vocal normalizada (soft-knee)
        amp = np.clip((frame_rms - noise_floor) / (peak_rms * 0.65), 0.0, 1.0)
        raw_weights[i] = vec * amp

    # Smoothing temporal (ataque rápido, release suave)
    smoothed = np.zeros_like(raw_weights)
    alpha_attack = 0.50
    alpha_release = 0.25
    for i in range(1, n_frames):
        prev = smoothed[i - 1]
        curr = raw_weights[i]
        alpha = np.where(curr >= prev, alpha_attack, alpha_release)
        smoothed[i] = prev + alpha * (curr - prev)

    smoothed = np.clip(smoothed, 0.0, 1.0)

    frames = [
        {
            "t": round(i * dt, 4),
            "aa": round(float(smoothed[i, 0]), 4),
            "ih": round(float(smoothed[i, 1]), 4),
            "ou": round(float(smoothed[i, 2]), 4),
            "ee": round(float(smoothed[i, 3]), 4),
            "oh": round(float(smoothed[i, 4]), 4),
        }
        for i in range(n_frames)
    ]

    payload = {
        "fps": fps,
        "dt": dt,
        "duration": round(duration, 4),
        "frame_count": n_frames,
        "frames": frames,
    }
    out_path.parent.mkdir(parents=True, exist_ok=True)
    out_path.write_text(json.dumps(payload, ensure_ascii=False), encoding="utf-8")
    return payload


def print_timeline_table(timeline: dict[str, Any]) -> None:
    """Imprime tabela final do config/timeline.json no terminal."""
    print("\n=== CHECKPOINT: config/timeline.json ===")
    print(f"Faixa: {timeline['track']} | Duração: {timeline['duration']:.2f}s | BPM: {timeline['bpm']:.2f} | Chime Intro: {timeline['intro_chime_peak']:.4f}s")
    print("-" * 68)
    print(f"{'Seção':<18} {'Tipo':<14} {'Início (s)':>10} {'Fim (s)':>10} {'Duração (s)':>12}")
    print("-" * 68)
    for sec in timeline["sections"]:
        print(
            f"{sec['id']:<18} {sec['type']:<14} {sec['start']:>10.4f} {sec['end']:>10.4f} {sec['duration']:>12.4f}"
        )
    print("-" * 68)


def main() -> None:
    parser = argparse.ArgumentParser(description="Sincronização automática de áudio, karaokê e lip-sync via project.json")
    add_project_arg(parser)
    parser.add_argument("--model", default="small", help="Modelo Whisper para stable-ts (padrão: small)")
    args = parser.parse_args()

    cfg, base_dir, _ = load_project(args.project)
    audio_cfg = cfg.get("audio", {})
    outputs = cfg.get("outputs", {})

    full_audio_path = resolve_input(base_dir, audio_cfg.get("full", "assets/Zero to One.wav"))
    acapella_path = resolve_input(base_dir, audio_cfg.get("acapella", "assets/acapella.wav"))
    lyrics_path = resolve_input(base_dir, audio_cfg.get("lyrics", "assets/usami lyrics.txt"))

    timeline_out = resolve_output(base_dir, outputs.get("timeline", "config/timeline.json"))
    karaoke_out = resolve_output(base_dir, outputs.get("karaokeAss", "build/karaoke.ass"))
    lipsync_out = resolve_output(base_dir, outputs.get("lipsync", "build/lipsync.json"))

    title = str(cfg.get("title", "Zero to One"))
    artist = str(cfg.get("artist", "Murasami"))
    language = str(cfg.get("language", "ja"))
    fps = int(cfg.get("fps", 60))

    sections = parse_lyrics(lyrics_path)
    aligned_lines = align_vocals(acapella_path, sections, language=language)
    audio_info = analyze_full_track(full_audio_path, aligned_lines[0]["start"])
    timeline = build_timeline(sections, aligned_lines, audio_info, track_title=title)

    timeline_out.parent.mkdir(parents=True, exist_ok=True)
    timeline_out.write_text(json.dumps(timeline, ensure_ascii=False, indent=2), encoding="utf-8")
    print(f"[ok] Salvo: {timeline_out}")

    generate_karaoke_ass(aligned_lines, karaoke_out, title=f"{title} - {artist} AMV Karaoke")
    print(f"[ok] Salvo: {karaoke_out}")

    generate_lipsync(acapella_path, lipsync_out, fps=fps)
    print(f"[ok] Salvo: {lipsync_out}")

    print_timeline_table(timeline)


if __name__ == "__main__":
    main()
