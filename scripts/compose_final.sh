#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT_DIR"

INPUT_VIDEO="${1:-build/stage_raw.mp4}"
OUTPUT_VIDEO="${2:-output/usami_zero_to_one.mp4}"
AUDIO_FILE="assets/Zero to One.wav"
ASS_FILE="build/karaoke.ass"

mkdir -p "$(dirname "$OUTPUT_VIDEO")"

ffmpeg -y \
  -i "$INPUT_VIDEO" \
  -i "$AUDIO_FILE" \
  -vf "ass=${ASS_FILE}" \
  -c:v libx264 \
  -crf 16 \
  -pix_fmt yuv420p \
  -c:a aac \
  -b:a 320k \
  -shortest \
  "$OUTPUT_VIDEO"

echo "[ok] Composição final gerada: $OUTPUT_VIDEO"
