#!/usr/bin/env python3
"""
Converte Neko/neko_school_girl__by_kurokooooo.glb em assets/murasami.vrm (VRM 0.x spec-compliant):
- Remove a animação de preview embutida no GLB do Sketchfab
- Limpa matrizes redundantes da raiz (Sketchfab_model / GLTF_SceneRootNode)
- Normaliza TODOS os 169 joints para rotação Identity ([0, 0, 0, 1]) em T-Pose e atualiza
  inverseBindMatrices no chunk binário (T(-p)), eliminando torções no retargeting VRM/VRMA
- Injeta extensão VRM 0.0 completa: 54 ossos humanoides, blendShapeMaster (A/I/U/E/O + Blink)
  e secondaryAnimation (SpringBones + colliders para maria-chiquinhas, franja, orelhas, cauda e saia)
"""

from __future__ import annotations

import json
import struct
from pathlib import Path

import numpy as np

ROOT_DIR = Path(__file__).resolve().parent.parent
IN_GLB = ROOT_DIR / "Neko" / "neko_school_girl__by_kurokooooo.glb"
OUT_VRM = ROOT_DIR / "assets" / "murasami.vrm"

VRM_PREFIX_MAP: list[tuple[str, str]] = [
    ("hips", "J_Bip_C_Hips_"),
    ("spine", "J_Bip_C_Spine_"),
    ("chest", "J_Bip_C_Chest_"),
    ("upperChest", "J_Bip_C_UpperChest_"),
    ("neck", "J_Bip_C_Neck_"),
    ("head", "J_Bip_C_Head_"),
    ("leftEye", "J_Adj_L_FaceEye_"),
    ("rightEye", "J_Adj_R_FaceEye_"),
    ("leftShoulder", "J_Bip_L_Shoulder_"),
    ("leftUpperArm", "J_Bip_L_UpperArm_"),
    ("leftLowerArm", "J_Bip_L_LowerArm_"),
    ("leftHand", "J_Bip_L_Hand_"),
    ("rightShoulder", "J_Bip_R_Shoulder_"),
    ("rightUpperArm", "J_Bip_R_UpperArm_"),
    ("rightLowerArm", "J_Bip_R_LowerArm_"),
    ("rightHand", "J_Bip_R_Hand_"),
    ("leftUpperLeg", "J_Bip_L_UpperLeg_"),
    ("leftLowerLeg", "J_Bip_L_LowerLeg_"),
    ("leftFoot", "J_Bip_L_Foot_"),
    ("leftToes", "J_Bip_L_ToeBase_"),
    ("rightUpperLeg", "J_Bip_R_UpperLeg_"),
    ("rightLowerLeg", "J_Bip_R_LowerLeg_"),
    ("rightFoot", "J_Bip_R_Foot_"),
    ("rightToes", "J_Bip_R_ToeBase_"),
    # Dedos mão esquerda
    ("leftThumbProximal", "J_Bip_L_Thumb1_"),
    ("leftThumbIntermediate", "J_Bip_L_Thumb2_"),
    ("leftThumbDistal", "J_Bip_L_Thumb3_"),
    ("leftIndexProximal", "J_Bip_L_Index1_"),
    ("leftIndexIntermediate", "J_Bip_L_Index2_"),
    ("leftIndexDistal", "J_Bip_L_Index3_"),
    ("leftMiddleProximal", "J_Bip_L_Middle1_"),
    ("leftMiddleIntermediate", "J_Bip_L_Middle2_"),
    ("leftMiddleDistal", "J_Bip_L_Middle3_"),
    ("leftRingProximal", "J_Bip_L_Ring1_"),
    ("leftRingIntermediate", "J_Bip_L_Ring2_"),
    ("leftRingDistal", "J_Bip_L_Ring3_"),
    ("leftLittleProximal", "J_Bip_L_Little1_"),
    ("leftLittleIntermediate", "J_Bip_L_Little2_"),
    ("leftLittleDistal", "J_Bip_L_Little3_"),
    # Dedos mão direita
    ("rightThumbProximal", "J_Bip_R_Thumb1_"),
    ("rightThumbIntermediate", "J_Bip_R_Thumb2_"),
    ("rightThumbDistal", "J_Bip_R_Thumb3_"),
    ("rightIndexProximal", "J_Bip_R_Index1_"),
    ("rightIndexIntermediate", "J_Bip_R_Index2_"),
    ("rightIndexDistal", "J_Bip_R_Index3_"),
    ("rightMiddleProximal", "J_Bip_R_Middle1_"),
    ("rightMiddleIntermediate", "J_Bip_R_Middle2_"),
    ("rightMiddleDistal", "J_Bip_R_Middle3_"),
    ("rightRingProximal", "J_Bip_R_Ring1_"),
    ("rightRingIntermediate", "J_Bip_R_Ring2_"),
    ("rightRingDistal", "J_Bip_R_Ring3_"),
    ("rightLittleProximal", "J_Bip_R_Little1_"),
    ("rightLittleIntermediate", "J_Bip_R_Little2_"),
    ("rightLittleDistal", "J_Bip_R_Little3_"),
]


def node_local_mat(n: dict) -> np.ndarray:
    if "matrix" in n:
        return np.array(n["matrix"], dtype=np.float64).reshape((4, 4), order="F")
    M = np.eye(4, dtype=np.float64)
    if "translation" in n:
        T = np.eye(4, dtype=np.float64)
        T[:3, 3] = n["translation"]
        M = M @ T
    if "rotation" in n:
        x, y, z, w = n["rotation"]
        R = np.array(
            [
                [1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w), 0],
                [2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w), 0],
                [2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y), 0],
                [0, 0, 0, 1],
            ],
            dtype=np.float64,
        )
        M = M @ R
    if "scale" in n:
        S = np.eye(4, dtype=np.float64)
        S[0, 0], S[1, 1], S[2, 2] = n["scale"]
        M = M @ S
    return M


def main() -> None:
    data = IN_GLB.read_bytes()
    magic, version, _ = struct.unpack("<III", data[:12])
    assert magic == 0x46546C67 and version == 2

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

    assert gltf is not None
    nodes = gltf.get("nodes", [])
    bin_buf = bytearray(bin_bytes)

    # 1. Remover animações de preview embutidas
    gltf.pop("animations", None)

    # 2. Limpar matrizes dos nós wrappers da raiz (Sketchfab_model / GLTF_SceneRootNode)
    for nm in ("Sketchfab_model", "GLTF_SceneRootNode"):
        for n in nodes:
            if n.get("name") == nm:
                n.pop("matrix", None)
                n.pop("rotation", None)
                n.pop("translation", None)
                n.pop("scale", None)

    # 3. Normalizar todos os joints do skin[0] para rotação Identity ([0,0,0,1]) mantendo posição mundial exata
    skin = gltf["skins"][0]
    joints = skin["joints"]
    joint_set = set(joints)
    ibm_acc = gltf["accessors"][skin["inverseBindMatrices"]]
    ibm_bv = gltf["bufferViews"][ibm_acc["bufferView"]]
    ibm_off = ibm_bv.get("byteOffset", 0) + ibm_acc.get("byteOffset", 0)
    ibms_col = np.frombuffer(
        bin_buf, dtype="<f4", count=ibm_acc["count"] * 16, offset=ibm_off
    ).reshape((-1, 4, 4))

    parent_map: dict[int, int] = {}
    for pi, pn in enumerate(nodes):
        for ci in pn.get("children", []):
            parent_map[ci] = pi

    bind_pos: dict[int, np.ndarray] = {}
    new_ibms_col = np.zeros((len(joints), 4, 4), dtype="<f4")
    new_ibm_row_by_node: dict[int, np.ndarray] = {}

    for ji, node_idx in enumerate(joints):
        ibm_row = ibms_col[ji].T.astype(np.float64)
        bw = np.linalg.inv(ibm_row)
        p = bw[:3, 3].copy()
        bind_pos[node_idx] = p

        # Novo IBM puro de translação: inv(T(p)) = T(-p)
        new_ibm_row = np.eye(4, dtype=np.float64)
        new_ibm_row[:3, 3] = -p
        new_ibm_row_by_node[node_idx] = new_ibm_row
        new_ibms_col[ji] = new_ibm_row.T.astype("<f4")

    # Escreve novos IBMs diretamente no buffer binário
    ibm_bytes = new_ibms_col.tobytes()
    assert len(ibm_bytes) == len(joints) * 64
    bin_buf[ibm_off : ibm_off + len(ibm_bytes)] = ibm_bytes
    ibm_acc.pop("min", None)
    ibm_acc.pop("max", None)

    for node_idx in joints:
        p_idx = parent_map.get(node_idx)
        parent_p = bind_pos[p_idx] if p_idx in bind_pos else np.zeros(3, dtype=np.float64)
        rel = bind_pos[node_idx] - parent_p
        node = nodes[node_idx]
        node.pop("matrix", None)
        node.pop("scale", None)
        node["translation"] = [float(rel[0]), float(rel[1]), float(rel[2])]
        node["rotation"] = [0.0, 0.0, 0.0, 1.0]

    # Verificação matemática das matrizes mundiais na T-Pose normalizada
    world_check: dict[int, np.ndarray] = {}

    def dfs_world(idx: int, parent_m: np.ndarray) -> None:
        w = parent_m @ node_local_mat(nodes[idx])
        world_check[idx] = w
        for c in nodes[idx].get("children", []):
            dfs_world(c, w)

    for r in gltf["scenes"][0]["nodes"]:
        dfs_world(r, np.eye(4, dtype=np.float64))

    max_err = 0.0
    for node_idx in joints:
        err = float(np.max(np.abs(world_check[node_idx] @ new_ibm_row_by_node[node_idx] - np.eye(4))))
        max_err = max(max_err, err)
    assert max_err < 1e-5, f"Erro ao normalizar T-Pose dos joints: {max_err}"

    # 4. Mapear ossos humanoides VRM
    human_bones = []
    node_by_prefix: dict[str, int] = {}
    for vrm_bone, prefix in VRM_PREFIX_MAP:
        found_idx = next(
            (i for i, n in enumerate(nodes) if n.get("name", "").startswith(prefix)),
            None,
        )
        if found_idx is not None:
            node_by_prefix[prefix] = found_idx
            human_bones.append(
                {
                    "bone": vrm_bone,
                    "node": found_idx,
                    "useDefaultValues": True,
                }
            )
            assert nodes[found_idx]["rotation"] == [0.0, 0.0, 0.0, 1.0]

    head_node_idx = node_by_prefix.get("J_Bip_C_Head_", 0)

    # 5. Configurar Colliders + SpringBones (cabelo, maria-chiquinhas, orelhas, cauda e saia)
    def find_joint_by_prefix(prefix: str) -> int | None:
        return next(
            (i for i in joints if nodes[i].get("name", "").startswith(prefix)),
            None,
        )

    collider_defs = [
        ("J_Bip_C_Head_", [{"offset": {"x": 0.0, "y": 0.06, "z": 0.0}, "radius": 0.115}]),
        ("J_Bip_C_UpperChest_", [{"offset": {"x": 0.0, "y": 0.02, "z": 0.01}, "radius": 0.135}]),
        ("J_Bip_C_Spine_", [{"offset": {"x": 0.0, "y": 0.04, "z": 0.0}, "radius": 0.125}]),
        ("J_Bip_L_UpperArm_", [{"offset": {"x": -0.08, "y": 0.0, "z": 0.0}, "radius": 0.065}]),
        ("J_Bip_R_UpperArm_", [{"offset": {"x": 0.08, "y": 0.0, "z": 0.0}, "radius": 0.065}]),
    ]
    collider_groups = []
    for pref, cols in collider_defs:
        idx = find_joint_by_prefix(pref)
        if idx is not None:
            collider_groups.append({"node": idx, "colliders": cols})

    twintail_roots: list[int] = []
    short_hair_roots: list[int] = []
    cat_ear_roots: list[int] = []
    cat_tail_roots: list[int] = []
    skirt_roots: list[int] = []

    for j in joints:
        nm = nodes[j].get("name", "")
        p_idx = parent_map.get(j)
        pnm = nodes[p_idx].get("name", "") if p_idx is not None else ""
        if "J_Bip_" not in pnm and "Root" not in pnm:
            continue
        if nm.startswith("J_Sec_Hair1_09_") or nm.startswith("J_Sec_Hair1_10_"):
            twintail_roots.append(j)
        elif nm.startswith("J_Sec_Hair1_"):
            short_hair_roots.append(j)
        elif nm.startswith("J_Opt_L_CatEar1_") or nm.startswith("J_Opt_R_CatEar1_"):
            cat_ear_roots.append(j)
        elif nm.startswith("J_Opt_C_CatTail1_"):
            cat_tail_roots.append(j)
        elif any(k in nm for k in ("Skirt", "CoatSkirt")) and j in joint_set:
            skirt_roots.append(j)

    bone_groups = []
    if twintail_roots:
        bone_groups.append(
            {
                "comment": "Twintails",
                "stiffiness": 0.45,
                "gravityPower": 0.72,
                "gravityDir": {"x": 0.0, "y": -1.0, "z": 0.0},
                "dragForce": 0.48,
                "center": -1,
                "hitRadius": 0.03,
                "bones": twintail_roots,
                "colliderGroups": [i for i in range(len(collider_groups))],
            }
        )
    if short_hair_roots:
        bone_groups.append(
            {
                "comment": "Hair_Bangs_Short",
                "stiffiness": 1.0,
                "gravityPower": 0.30,
                "gravityDir": {"x": 0.0, "y": -1.0, "z": 0.0},
                "dragForce": 0.50,
                "center": -1,
                "hitRadius": 0.02,
                "bones": short_hair_roots,
                "colliderGroups": [0] if collider_groups else [],
            }
        )
    if cat_ear_roots:
        bone_groups.append(
            {
                "comment": "CatEars",
                "stiffiness": 1.75,
                "gravityPower": 0.04,
                "gravityDir": {"x": 0.0, "y": -1.0, "z": 0.0},
                "dragForce": 0.45,
                "center": -1,
                "hitRadius": 0.015,
                "bones": cat_ear_roots,
                "colliderGroups": [],
            }
        )
    if cat_tail_roots:
        bone_groups.append(
            {
                "comment": "CatTail",
                "stiffiness": 0.60,
                "gravityPower": 0.25,
                "gravityDir": {"x": 0.0, "y": -1.0, "z": 0.0},
                "dragForce": 0.42,
                "center": -1,
                "hitRadius": 0.03,
                "bones": cat_tail_roots,
                "colliderGroups": [2] if len(collider_groups) > 2 else [],
            }
        )
    if skirt_roots:
        bone_groups.append(
            {
                "comment": "Skirt",
                "stiffiness": 1.25,
                "gravityPower": 0.38,
                "gravityDir": {"x": 0.0, "y": -1.0, "z": 0.0},
                "dragForce": 0.50,
                "center": -1,
                "hitRadius": 0.025,
                "bones": skirt_roots,
                "colliderGroups": [2] if len(collider_groups) > 2 else [],
            }
        )

    # 6. Identificar todos os meshes faciais com 57 morph targets e preencher targetNames
    target_names_57 = [f"shape_{i:02d}" for i in range(57)]
    target_names_57[13] = "Fcl_EYE_Close"
    target_names_57[14] = "Fcl_EYE_Close_R"
    target_names_57[15] = "Fcl_EYE_Close_L"
    target_names_57[39] = "Fcl_MTH_A"
    target_names_57[40] = "Fcl_MTH_I"
    target_names_57[41] = "Fcl_MTH_U"
    target_names_57[42] = "Fcl_MTH_E"
    target_names_57[43] = "Fcl_MTH_O"

    morph_mesh_indices: list[int] = []
    for mi, m in enumerate(gltf.get("meshes", [])):
        if any(len(pr.get("targets", [])) == 57 for pr in m.get("primitives", [])):
            morph_mesh_indices.append(mi)
            m.setdefault("extras", {})["targetNames"] = target_names_57

    def make_bs_group(name: str, preset: str, shape_idx: int) -> dict:
        binds = [
            {"mesh": mi, "index": shape_idx, "weight": 100.0}
            for mi in morph_mesh_indices
        ]
        return {
            "name": name,
            "presetName": preset,
            "binds": binds,
            "materialValues": [],
            "isBinary": False,
        }

    blend_shape_groups = [
        make_bs_group("A", "a", 39),
        make_bs_group("I", "i", 40),
        make_bs_group("U", "u", 41),
        make_bs_group("E", "e", 42),
        make_bs_group("O", "o", 43),
        make_bs_group("Blink", "blink", 13),
        make_bs_group("Blink_R", "blink_r", 14),
        make_bs_group("Blink_L", "blink_l", 15),
    ]

    gltf.setdefault("extensionsUsed", [])
    if "VRM" not in gltf["extensionsUsed"]:
        gltf["extensionsUsed"].append("VRM")

    gltf.setdefault("extensions", {})["VRM"] = {
        "exporterVersion": "ZeroToOne-Murasami-VRM-2.0",
        "specVersion": "0.0",
        "meta": {
            "title": "Neko school girl | by KUROKOOOOO",
            "version": "2.0",
            "author": "KUROKOOOOOOOOOOOOOOOOOOOOOOOOOOOOOOO",
            "contactInformation": "https://skfb.ly/pnEww",
            "reference": "https://sketchfab.com/3d-models/neko-school-girl-by-kurokooooo-7cea43d16a00462c8ea3cbbbe4628c12",
            "allowedUserName": "Everyone",
            "violentUssageName": "Disallow",
            "sexualUssageName": "Disallow",
            "commercialUssageName": "Allow",
            "licenseName": "CC_BY",
            "otherLicenseUrl": "http://creativecommons.org/licenses/by/4.0/",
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
            "firstPersonBone": head_node_idx,
            "firstPersonBoneOffset": {"x": 0.0, "y": 0.06, "z": 0.0},
            "meshAnnotations": [],
            "lookAtTypeName": "Bone",
        },
        "blendShapeMaster": {
            "blendShapeGroups": blend_shape_groups,
        },
        "secondaryAnimation": {
            "boneGroups": bone_groups,
            "colliderGroups": collider_groups,
        },
        "materialProperties": [],
    }

    new_json = json.dumps(gltf, separators=(",", ":"), ensure_ascii=False).encode("utf-8")
    while len(new_json) % 4 != 0:
        new_json += b" "
    while len(bin_buf) % 4 != 0:
        bin_buf.append(0)

    new_total = 12 + 8 + len(new_json) + 8 + len(bin_buf)
    out = (
        struct.pack("<III", 0x46546C67, 2, new_total)
        + struct.pack("<II", len(new_json), 0x4E4F534A)
        + new_json
        + struct.pack("<II", len(bin_buf), 0x004E4942)
        + bytes(bin_buf)
    )
    OUT_VRM.parent.mkdir(parents=True, exist_ok=True)
    OUT_VRM.write_bytes(out)
    print(
        f"[ok] VRM gerado: {OUT_VRM} | bones={len(human_bones)} | "
        f"spring_groups={len(bone_groups)} (twintails={len(twintail_roots)}, hair={len(short_hair_roots)}, "
        f"ears={len(cat_ear_roots)}, tail={len(cat_tail_roots)}, skirt={len(skirt_roots)}) | "
        f"colliders={len(collider_groups)} | morph_meshes={len(morph_mesh_indices)} | max_ibm_err={max_err:.2e}"
    )


if __name__ == "__main__":
    main()
