#!/usr/bin/env python3
"""
Injeta extensão VRM 0.x (humanoid + blendShapeMaster + meta) em assets/usami_v5.glb
para gerar assets/usami_v5.vrm compatível com @pixiv/three-vrm e dance.vrma.
"""

from __future__ import annotations

import json
import struct
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
IN_GLB = ROOT / "assets" / "usami_v5.glb"
OUT_VRM = ROOT / "assets" / "usami_v5.vrm"

BONE_MAP = {
    "hips": "Hips",
    "spine": "Spine",
    "chest": "Chest",
    "neck": "Neck",
    "head": "Head",
    "leftShoulder": "Left shoulder",
    "leftUpperArm": "Left arm",
    "leftLowerArm": "Left elbow",
    "leftHand": "Left wrist",
    "rightShoulder": "Right shoulder",
    "rightUpperArm": "Right arm",
    "rightLowerArm": "Right elbow",
    "rightHand": "Right wrist",
    "leftUpperLeg": "Left leg",
    "leftLowerLeg": "Left knee",
    "leftFoot": "Left ankle",
    "leftToes": "Left toe",
    "rightUpperLeg": "Right leg",
    "rightLowerLeg": "Right knee",
    "rightFoot": "Right ankle",
    "rightToes": "Right toe",
    "leftEye": "LeftEye",
    "rightEye": "RightEye",
    # Dedos mão esquerda
    "leftThumbProximal": "Thumb0_L",
    "leftThumbIntermediate": "Thumb1_L",
    "leftThumbDistal": "Thumb2_L",
    "leftIndexProximal": "IndexFinger1_L",
    "leftIndexIntermediate": "IndexFinger2_L",
    "leftIndexDistal": "IndexFinger3_L",
    "leftMiddleProximal": "MiddleFinger1_L",
    "leftMiddleIntermediate": "MiddleFinger2_L",
    "leftMiddleDistal": "MiddleFinger3_L",
    "leftRingProximal": "RingFinger1_L",
    "leftRingIntermediate": "RingFinger2_L",
    "leftRingDistal": "RingFinger3_L",
    "leftLittleProximal": "LittleFinger1_L",
    "leftLittleIntermediate": "LittleFinger2_L",
    "leftLittleDistal": "LittleFinger3_L",
    # Dedos mão direita
    "rightThumbProximal": "Thumb0_R",
    "rightThumbIntermediate": "Thumb1_R",
    "rightThumbDistal": "Thumb2_R",
    "rightIndexProximal": "IndexFinger1_R",
    "rightIndexIntermediate": "IndexFinger2_R",
    "rightIndexDistal": "IndexFinger3_R",
    "rightMiddleProximal": "MiddleFinger1_R",
    "rightMiddleIntermediate": "MiddleFinger2_R",
    "rightMiddleDistal": "MiddleFinger3_R",
    "rightRingProximal": "RingFinger1_R",
    "rightRingIntermediate": "RingFinger2_R",
    "rightRingDistal": "RingFinger3_R",
    "rightLittleProximal": "LittleFinger1_R",
    "rightLittleIntermediate": "LittleFinger2_R",
    "rightLittleDistal": "LittleFinger3_R",
}


def main() -> None:
    data = IN_GLB.read_bytes()
    magic, version, total_len = struct.unpack("<III", data[:12])
    assert magic == 0x46546C67 and version == 2

    offset = 12
    json_bytes = b""
    bin_bytes = b""
    while offset < len(data):
        clen, ctype = struct.unpack("<II", data[offset : offset + 8])
        chunk = data[offset + 8 : offset + 8 + clen]
        if ctype == 0x4E4F534A:
            json_bytes = chunk
        elif ctype == 0x004E4942:
            bin_bytes = chunk
        offset += 8 + clen

    gltf = json.loads(json_bytes.decode("utf-8"))
    nodes = gltf.get("nodes", [])
    node_by_name = {n.get("name"): i for i, n in enumerate(nodes) if "name" in n}

    human_bones = []
    for vrm_bone, fbx_bone in BONE_MAP.items():
        if fbx_bone in node_by_name:
            human_bones.append({
                "bone": vrm_bone,
                "node": node_by_name[fbx_bone],
                "useDefaultValues": True,
            })

    # Encontrar mesh principal (Body) que possui os morph targets de expressão
    meshes = gltf.get("meshes", [])
    body_mesh_idx = None
    target_names: list[str] = []
    for i, m in enumerate(meshes):
        tn = m.get("extras", {}).get("targetNames", [])
        if m.get("name") == "Body" or len(tn) > len(target_names):
            body_mesh_idx = i
            target_names = tn

    sk_to_idx = {name: idx for idx, name in enumerate(target_names)}

    def make_bs_group(name: str, preset: str, binds_spec: list[tuple[str, float]]) -> dict:
        binds = []
        if body_mesh_idx is not None:
            for sk_name, w in binds_spec:
                if sk_name in sk_to_idx:
                    binds.append({
                        "mesh": body_mesh_idx,
                        "index": sk_to_idx[sk_name],
                        "weight": w * 100.0,  # VRM 0.x usa 0..100
                    })
        return {
            "name": name,
            "presetName": preset,
            "binds": binds,
            "materialValues": [],
            "isBinary": False,
        }

    blend_shape_groups = [
        make_bs_group("A", "a", [("vrc.v_aa", 1.0)]),
        make_bs_group("I", "i", [("vrc.v_ih", 1.0)]),
        make_bs_group("U", "u", [("vrc.v_ou", 1.0)]),
        make_bs_group("E", "e", [("vrc.v_e", 1.0)]),
        make_bs_group("O", "o", [("vrc.v_oh", 1.0)]),
        make_bs_group("Blink", "blink", [("vrc.blink_left", 1.0), ("vrc.blink_right", 1.0)]),
        make_bs_group("Blink_L", "blink_l", [("vrc.blink_left", 1.0)]),
        make_bs_group("Blink_R", "blink_r", [("vrc.blink_right", 1.0)]),
    ]

    gltf.setdefault("extensionsUsed", [])
    if "VRM" not in gltf["extensionsUsed"]:
        gltf["extensionsUsed"].append("VRM")

    gltf.setdefault("extensions", {})["VRM"] = {
        "exporterVersion": "ZeroToOne-VRM-Builder-1.0",
        "specVersion": "0.0",
        "meta": {
            "title": "Usami V5",
            "version": "5.0",
            "author": "Sweet_Nya",
            "allowedUserName": "Everyone",
            "violentUssageName": "Disallow",
            "sexualUssageName": "Disallow",
            "commercialUssageName": "Allow",
            "licenseName": "Redistribution_Prohibited",
        },
        "humanoid": {
            "humanBones": human_bones,
            "armStretch": 0.05,
            "legStretch": 0.05,
            "upperArmTwist": 0.5,
            "lowerArmTwist": 0.5,
            "upperLegTwist": 0.5,
            "lowerLegTwist": 0.5,
            "feetSpacing": 0.0,
            "hasTranslationDoF": False,
        },
        "firstPerson": {
            "firstPersonBone": node_by_name.get("Head", 0),
            "firstPersonBoneOffset": {"x": 0.0, "y": 0.06, "z": 0.0},
            "meshAnnotations": [],
            "lookAtTypeName": "Bone",
        },
        "blendShapeMaster": {
            "blendShapeGroups": blend_shape_groups,
        },
        "secondaryAnimation": {
            "boneGroups": [],
            "colliderGroups": [],
        },
        "materialProperties": [],
    }

    new_json = json.dumps(gltf, separators=(",", ":"), ensure_ascii=False).encode("utf-8")
    while len(new_json) % 4 != 0:
        new_json += b" "
    while len(bin_bytes) % 4 != 0:
        bin_bytes += b"\x00"

    new_total = 12 + 8 + len(new_json) + 8 + len(bin_bytes)
    out = (
        struct.pack("<III", 0x46546C67, 2, new_total)
        + struct.pack("<II", len(new_json), 0x4E4F534A)
        + new_json
        + struct.pack("<II", len(bin_bytes), 0x004E4942)
        + bin_bytes
    )
    OUT_VRM.write_bytes(out)
    print(f"[ok] VRM gerado: {OUT_VRM} ({len(human_bones)} ossos, {len(target_names)} morphs)")


if __name__ == "__main__":
    main()
