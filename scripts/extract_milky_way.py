#!/usr/bin/env python3
"""
Extrai a imagem equiretangular de assets/milky_way_skybox_hdri_panorama.glb
e salva em assets/milky_way_sky.jpg (max 3840px) para uso no lyric-video Canvas 2D.
"""

from __future__ import annotations

import io
import json
import struct
from pathlib import Path
from PIL import Image

ROOT_DIR = Path(__file__).resolve().parent.parent
IN_GLB = ROOT_DIR / "assets" / "milky_way_skybox_hdri_panorama.glb"
OUT_JPG = ROOT_DIR / "assets" / "milky_way_sky.jpg"


def main() -> None:
    data = IN_GLB.read_bytes()
    magic, version, _ = struct.unpack("<III", data[:12])
    assert magic == 0x46546C67 and version == 2, "Arquivo GLB inválido"

    offset = 12
    gltf = None
    bin_bytes = b""
    while offset < len(data):
        clen, ctype = struct.unpack("<II", data[offset : offset + 8])
        chunk = data[offset + 8 : offset + 8 + clen]
        if ctype == 0x4E4F534A:
            gltf = json.loads(chunk.decode("utf-8"))
        elif ctype == 0x004E4942:
            bin_bytes = chunk
        offset += 8 + clen

    assert gltf is not None and gltf.get("images"), "Nenhuma imagem encontrada no GLB"
    img_def = gltf["images"][0]
    bv = gltf["bufferViews"][img_def["bufferView"]]
    bv_off = bv.get("byteOffset", 0)
    raw = bin_bytes[bv_off : bv_off + bv["byteLength"]]

    im = Image.open(io.BytesIO(raw)).convert("RGB")
    w, h = im.size
    if w > 3840:
        new_h = int(round(h * (3840 / w)))
        im = im.resize((3840, new_h), Image.Resampling.LANCZOS)

    OUT_JPG.parent.mkdir(parents=True, exist_ok=True)
    im.save(OUT_JPG, format="JPEG", quality=94, optimize=True)
    print(f"[ok] Extraído {OUT_JPG} ({im.size[0]}x{im.size[1]}, {OUT_JPG.stat().st_size:,} bytes)")


if __name__ == "__main__":
    main()
