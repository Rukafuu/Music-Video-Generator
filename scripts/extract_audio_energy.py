#!/usr/bin/env python3
"""
Extrai energia espectral a 60fps (16 bandas + RMS) de assets/Zero to One.wav
para alimentar as barras de áudio reativas do renderizador 3D de forma determinística.
"""

from __future__ import annotations

import argparse
import json
from pathlib import Path

import librosa
import numpy as np

from project_config import add_project_arg, load_project, resolve_input, resolve_output


def main() -> None:
    parser = argparse.ArgumentParser(description="Extrai energia espectral a FPS configurado do project.json")
    add_project_arg(parser)
    args = parser.parse_args()

    cfg, base_dir, _ = load_project(args.project)
    full_audio_path = resolve_input(base_dir, cfg.get("audio", {}).get("full", "assets/Zero to One.wav"))
    out_path = resolve_output(base_dir, cfg.get("outputs", {}).get("audioEnergy", "build/audio_energy.json"))
    fps = int(cfg.get("fps", 60))
    dt = 1.0 / fps
    n_bands = 16

    y, sr = librosa.load(str(full_audio_path), sr=22050, mono=True)
    duration = float(len(y) / sr)
    n_frames = int(np.ceil(duration * fps))

    hop_length = max(1, int(round(sr * dt)))
    S = np.abs(librosa.stft(y, n_fft=2048, hop_length=hop_length))
    mel = librosa.feature.melspectrogram(S=S**2, sr=sr, n_mels=n_bands, fmin=50.0, fmax=12000.0)
    mel_db = librosa.power_to_db(mel, ref=np.max)
    # Normalizar dB [-55, 0] -> [0, 1]
    mel_norm = np.clip((mel_db + 55.0) / 55.0, 0.0, 1.0)

    rms = librosa.feature.rms(S=S, frame_length=2048)[0]
    rms_peak = float(np.percentile(rms, 99.5)) if len(rms) > 0 else 1.0
    rms_norm = np.clip(rms / max(rms_peak, 1e-6), 0.0, 1.0)

    bands_out = np.zeros((n_frames, n_bands), dtype=np.float64)
    rms_out = np.zeros(n_frames, dtype=np.float64)

    for i in range(n_frames):
        idx = min(mel_norm.shape[1] - 1, int(round((i * dt) * sr / hop_length)))
        bands_out[i] = mel_norm[:, idx]
        rms_out[i] = float(rms_norm[idx])

    # Smoothing temporal (ataque rápido, release suave)
    for i in range(1, n_frames):
        alpha_b = np.where(bands_out[i] >= bands_out[i - 1], 0.55, 0.25)
        bands_out[i] = bands_out[i - 1] + alpha_b * (bands_out[i] - bands_out[i - 1])
        alpha_r = 0.55 if rms_out[i] >= rms_out[i - 1] else 0.25
        rms_out[i] = rms_out[i - 1] + alpha_r * (rms_out[i] - rms_out[i - 1])

    payload = {
        "fps": fps,
        "dt": dt,
        "duration": round(duration, 4),
        "frame_count": n_frames,
        "n_bands": n_bands,
        "rms": [round(float(x), 4) for x in rms_out],
        "bands": [[round(float(v), 4) for v in row] for row in bands_out],
    }

    out_path.parent.mkdir(parents=True, exist_ok=True)
    out_path.write_text(json.dumps(payload), encoding="utf-8")
    print(f"[ok] Salvo: {out_path} ({n_frames} frames, {n_bands} bandas)")


if __name__ == "__main__":
    main()
