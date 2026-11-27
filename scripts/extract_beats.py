 #!/usr/bin/env python3
"""
Extrai percussão isolada (HPSS sobre no_vocals.wav quando disponível) para build/beats.json:
- kicks (20-150Hz)
- claps / snares (1kHz-5kHz)
- toms (150-450Hz)
- rolls (rajadas rápidas de bateria >= 3 hits em <= 1.2s)
- drops (picos de energia RMS nas seções de alta energia)
"""

from __future__ import annotations

import argparse
import json
from pathlib import Path

import librosa
import numpy as np
from scipy.signal import find_peaks

from project_config import add_project_arg, load_project, resolve_input, resolve_output


ROOT_DIR = Path(__file__).resolve().parent.parent
DEFAULT_DROP_LABELS = ["CHOP!", "PING!", "SYNTH!", "0→1", "BASS!", "WUB!", "WEEEH!"]


def normalize_01(arr: np.ndarray) -> np.ndarray:
    if len(arr) == 0:
        return arr
    p_low = float(np.percentile(arr, 5))
    p_high = float(np.percentile(arr, 99.5))
    denom = max(p_high - p_low, 1e-8)
    return np.clip((arr - p_low) / denom, 0.0, 1.0)


def detect_band_peaks(
    S: np.ndarray,
    freqs: np.ndarray,
    sr: int,
    hop_length: int,
    fmin: float,
    fmax: float,
    min_dist_sec: float,
    height_thresh: float,
    prominence_thresh: float,
) -> list[dict[str, float]]:
    mask = (freqs >= fmin) & (freqs <= fmax)
    if not np.any(mask):
        return []

    S_band = S[mask, :]
    S_db = librosa.power_to_db(S_band**2 + 1e-10, ref=np.max)
    onset_env = librosa.onset.onset_strength(S=S_db, sr=sr, hop_length=hop_length)
    onset_norm = normalize_01(onset_env)

    band_energy = np.sqrt(np.mean(S_band**2, axis=0))
    band_norm = normalize_01(band_energy)
    score = 0.72 * onset_norm + 0.28 * band_norm

    min_dist_frames = max(1, int(round(min_dist_sec * sr / hop_length)))
    peaks, props = find_peaks(
        score,
        distance=min_dist_frames,
        height=height_thresh,
        prominence=prominence_thresh,
    )

    events = []
    for idx, p in enumerate(peaks):
        t = float(librosa.frames_to_time(p, sr=sr, hop_length=hop_length))
        strength = float(np.clip(props["peak_heights"][idx], 0.0, 1.0))
        events.append({"t": round(t, 4), "strength": round(strength, 4)})
    return events


def detect_drum_rolls(
    S_perc: np.ndarray,
    sr: int,
    hop_length: int,
) -> list[dict]:
    """Detecta rajadas rápidas de bateria (drum rolls / fills)."""
    onset_env = librosa.onset.onset_strength(
        S=librosa.power_to_db(S_perc**2 + 1e-10, ref=np.max),
        sr=sr,
        hop_length=hop_length,
    )
    onset_norm = normalize_01(onset_env)

    min_dist_frames = max(1, int(round(0.065 * sr / hop_length)))
    peaks, props = find_peaks(
        onset_norm,
        distance=min_dist_frames,
        height=0.32,
        prominence=0.12,
    )
    times = librosa.frames_to_time(peaks, sr=sr, hop_length=hop_length)
    heights = props["peak_heights"]

    rolls: list[dict] = []
    i = 0
    while i < len(times):
        j = i
        while j + 1 < len(times) and (times[j + 1] - times[j]) <= 0.165:
            j += 1
        count = j - i + 1
        span = float(times[j] - times[i])
        if count >= 3 and span <= 1.2:
            rolls.append(
                {
                    "t": round(float(times[i]), 4),
                    "end": round(float(times[j]), 4),
                    "hits": int(count),
                    "strength": round(float(np.mean(heights[i : j + 1])), 4),
                    "label": "ROLL!",
                }
            )
            i = j + 1
        else:
            i += 1
    return rolls


def is_drop_section(sec_id: str) -> bool:
    sid = sec_id.lower()
    return ("chorus" in sid) or ("dance_break" in sid) or ("drop" in sid)


def detect_drop_peaks(
    rms_norm: np.ndarray,
    sr: int,
    hop_length: int,
    sections: list[dict],
    drop_labels: list[str],
) -> list[dict]:
    times = librosa.frames_to_time(np.arange(len(rms_norm)), sr=sr, hop_length=hop_length)
    min_dist_frames = max(1, int(round(0.55 * sr / hop_length)))

    drops: list[dict] = []
    label_idx = 0
    labels = drop_labels or DEFAULT_DROP_LABELS

    for sec in sections:
        sec_id = sec.get("id", "")
        if not is_drop_section(sec_id):
            continue

        s_t = float(sec["start"])
        e_t = float(sec["end"])
        in_sec = np.where((times >= s_t) & (times <= e_t))[0]
        if len(in_sec) < 3:
            continue

        sec_rms = rms_norm[in_sec]
        thresh = max(0.42, float(np.percentile(sec_rms, 62)))
        peaks, _ = find_peaks(
            sec_rms,
            distance=min_dist_frames,
            height=thresh,
            prominence=0.05,
        )

        sec_peaks = list(peaks)
        if len(sec_peaks) == 0 or (times[in_sec[sec_peaks[0]]] - s_t) > 0.35:
            sec_peaks.insert(0, 0)

        for p in sec_peaks:
            global_idx = in_sec[p]
            t = float(times[global_idx])
            strength = float(np.clip(rms_norm[global_idx], 0.5, 1.0))
            drops.append(
                {
                    "t": round(t, 4),
                    "strength": round(strength, 4),
                    "section": sec_id,
                    "label": labels[label_idx % len(labels)],
                }
            )
            label_idx += 1

    drops.sort(key=lambda d: d["t"])
    return drops


def main() -> None:
    parser = argparse.ArgumentParser(description="Extrai percussão isolada para beats.json via project.json")
    add_project_arg(parser)
    args = parser.parse_args()

    cfg, base_dir, _ = load_project(args.project)
    audio_cfg = cfg.get("audio", {})
    outputs = cfg.get("outputs", {})

    no_vocals_path = resolve_input(
        base_dir, audio_cfg.get("noVocals", "build/demucs/htdemucs/Zero to One/no_vocals.wav")
    )
    full_audio_path = resolve_input(base_dir, audio_cfg.get("full", "assets/Zero to One.wav"))
    timeline_path = resolve_input(base_dir, outputs.get("timeline", "config/timeline.json"))
    out_path = resolve_output(base_dir, outputs.get("beats", "build/beats.json"))
    drop_labels = cfg.get("lyricVideo", {}).get("dropLabels", DEFAULT_DROP_LABELS)

    source_path = no_vocals_path if no_vocals_path.exists() else full_audio_path
    if not source_path.exists():
        raise FileNotFoundError(f"Áudio não encontrado: {source_path}")

    timeline = json.loads(timeline_path.read_text(encoding="utf-8"))
    sections = timeline.get("sections", [])

    sr = 22050
    hop_length = 256
    n_fft = 2048

    print(f"[extract_beats] Carregando {source_path.name} (HPSS percussivo)...")
    y, sr = librosa.load(str(source_path), sr=sr, mono=True)
    duration = float(len(y) / sr)

    y_perc = librosa.effects.percussive(y, margin=2.5)
    S_perc = np.abs(librosa.stft(y_perc, n_fft=n_fft, hop_length=hop_length))
    S_full = np.abs(librosa.stft(y, n_fft=n_fft, hop_length=hop_length))
    freqs = librosa.fft_frequencies(sr=sr, n_fft=n_fft)

    kicks = detect_band_peaks(
        S=S_perc,
        freqs=freqs,
        sr=sr,
        hop_length=hop_length,
        fmin=20.0,
        fmax=150.0,
        min_dist_sec=0.22,
        height_thresh=0.35,
        prominence_thresh=0.13,
    )

    toms = detect_band_peaks(
        S=S_perc,
        freqs=freqs,
        sr=sr,
        hop_length=hop_length,
        fmin=150.0,
        fmax=450.0,
        min_dist_sec=0.20,
        height_thresh=0.40,
        prominence_thresh=0.15,
    )
    for t_ev in toms:
        t_ev["label"] = "TOM"

    claps = detect_band_peaks(
        S=S_perc,
        freqs=freqs,
        sr=sr,
        hop_length=hop_length,
        fmin=1000.0,
        fmax=5000.0,
        min_dist_sec=0.22,
        height_thresh=0.38,
        prominence_thresh=0.14,
    )
    for i, c in enumerate(claps):
        c["label"] = "SNARE" if i % 2 == 0 else "CLAP"

    rolls = detect_drum_rolls(S_perc=S_perc, sr=sr, hop_length=hop_length)

    rms = librosa.feature.rms(S=S_full, frame_length=n_fft, hop_length=hop_length)[0]
    rms_norm = normalize_01(rms)
    drops = detect_drop_peaks(rms_norm, sr=sr, hop_length=hop_length, sections=sections, drop_labels=drop_labels)

    payload = {
        "track": timeline.get("track", cfg.get("title", "Zero to One")),
        "source": source_path.name,
        "duration": round(duration, 4),
        "bpm": timeline.get("bpm", 105.47),
        "counts": {
            "kicks": len(kicks),
            "claps": len(claps),
            "toms": len(toms),
            "rolls": len(rolls),
            "drops": len(drops),
        },
        "kicks": kicks,
        "claps": claps,
        "toms": toms,
        "rolls": rolls,
        "drops": drops,
    }

    out_path.parent.mkdir(parents=True, exist_ok=True)
    out_path.write_text(json.dumps(payload, indent=2, ensure_ascii=False), encoding="utf-8")
    print(
        f"[ok] Salvo {out_path} -> kicks={len(kicks)}, claps/snares={len(claps)}, toms={len(toms)}, rolls={len(rolls)}, drops={len(drops)}"
    )


if __name__ == "__main__":
    main()
