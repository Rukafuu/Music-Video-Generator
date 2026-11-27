import os
import tarfile
from pathlib import Path

PKG_PATH = Path("assets/packs/UsamiV5/UsamiV5.unitypackage")
OUT_DIR = Path("assets/packs/UsamiV5/extracted")

members: dict[str, dict[str, tarfile.TarInfo]] = {}
with tarfile.open(PKG_PATH, "r:gz") as tf:
    for m in tf.getmembers():
        if "/" in m.name:
            guid, part = m.name.split("/", 1)
            members.setdefault(guid, {})[part] = m

    count = 0
    for guid, d in members.items():
        if "pathname" in d and "asset" in d:
            p = tf.extractfile(d["pathname"]).read().decode("utf-8", errors="ignore").strip()
            if p.startswith("Assets/Usami/") and p.lower().endswith((".fbx", ".png", ".jpg", ".tga")):
                dest = OUT_DIR / p
                dest.parent.mkdir(parents=True, exist_ok=True)
                with open(dest, "wb") as f:
                    f.write(tf.extractfile(d["asset"]).read())
                count += 1

print(f"Extracted UsamiV5 files: {count}")
