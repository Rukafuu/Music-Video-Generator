#!/usr/bin/env python3
"""
Montagem automatizada da coreografia da Usami no Blender (headless) via NLA Editor
e exportação exclusiva de build/dance.vrma para Three.js (@pixiv/three-vrm-animation).

Uso:
    blender -b -P scripts/build_choreography.py
"""

from __future__ import annotations

import argparse
import json
import math
import re
import sys
from pathlib import Path
from typing import Any

import bpy
from mathutils import Matrix, Quaternion, Vector

SCRIPT_DIR = Path(__file__).resolve().parent
if str(SCRIPT_DIR) not in sys.path:
    sys.path.insert(0, str(SCRIPT_DIR))

from project_config import add_project_arg, load_project, resolve_input, resolve_output


ROOT_DIR = Path(__file__).resolve().parent.parent
TIMELINE_PATH = ROOT_DIR / "config" / "timeline.json"
VRM_PATH = ROOT_DIR / "assets" / "murasami.vrm"
MOTIONS_DIR = ROOT_DIR / "assets" / "motions"
ASSETS_DIR = ROOT_DIR / "assets"
OUTPUT_VRMA = ROOT_DIR / "build" / "dance.vrma"

FPS = 60
BLEND_FRAMES = 36  # 0.60s a 60fps para crossfade bem suave entre loops e seções

# Mapeamento padrão caso project.json não sobrescreva
CLIP_CANDIDATES: dict[str, list[str]] = {
    "idle_calm": ["Thankful.fbx", "Female Standing Pose.fbx"],
    "sing_main": ["Singing.fbx"],
    "dance_main": ["Hip Hop Dancing.fbx"],
    "dance_arms": ["Arms Hip Hop Dance.fbx"],
    "bridge_calm": ["Singing.fbx", "Thankful.fbx"],
}

SECTION_MAP: dict[str, tuple[str, float]] = {
    "intro_credits": ("idle_calm", 0.72),
    "verse_1": ("sing_main", 0.82),
    "pre_chorus_1": ("sing_main", 0.85),
    "chorus_1": ("dance_main", 0.80),
    "dance_break": ("dance_main", 0.84),
    "verse_2": ("sing_main", 0.82),
    "pre_chorus_2": ("sing_main", 0.85),
    "chorus_2": ("dance_main", 0.80),
    "bridge": ("bridge_calm", 0.72),
    "final_chorus": ("dance_main", 0.82),
    "outro": ("idle_calm", 0.68),
}
DEFAULT_CLIP: tuple[str, float] = ("sing_main", 0.82)

# Mapeamento Mixamo bone name (sem prefixo) -> VRM Humanoid bone name
MIXAMO_TO_VRM_HUMANOID: dict[str, str] = {
    "Hips": "hips",
    "Spine": "spine",
    "Spine1": "chest",
    "Spine2": "upperChest",
    "Neck": "neck",
    "Head": "head",
    "LeftShoulder": "leftShoulder",
    "LeftArm": "leftUpperArm",
    "LeftForeArm": "leftLowerArm",
    "LeftHand": "leftHand",
    "RightShoulder": "rightShoulder",
    "RightArm": "rightUpperArm",
    "RightForeArm": "rightLowerArm",
    "RightHand": "rightHand",
    "LeftUpLeg": "leftUpperLeg",
    "LeftLeg": "leftLowerLeg",
    "LeftFoot": "leftFoot",
    "LeftToeBase": "leftToes",
    "RightUpLeg": "rightUpperLeg",
    "RightLeg": "rightLowerLeg",
    "RightFoot": "rightFoot",
    "RightToeBase": "rightToes",
    # Dedos mão esquerda
    "LeftHandThumb1": "leftThumbProximal",
    "LeftHandThumb2": "leftThumbIntermediate",
    "LeftHandThumb3": "leftThumbDistal",
    "LeftHandIndex1": "leftIndexProximal",
    "LeftHandIndex2": "leftIndexIntermediate",
    "LeftHandIndex3": "leftIndexDistal",
    "LeftHandMiddle1": "leftMiddleProximal",
    "LeftHandMiddle2": "leftMiddleIntermediate",
    "LeftHandMiddle3": "leftMiddleDistal",
    "LeftHandRing1": "leftRingProximal",
    "LeftHandRing2": "leftRingIntermediate",
    "LeftHandRing3": "leftRingDistal",
    "LeftHandPinky1": "leftLittleProximal",
    "LeftHandPinky2": "leftLittleIntermediate",
    "LeftHandPinky3": "leftLittleDistal",
    # Dedos mão direita
    "RightHandThumb1": "rightThumbProximal",
    "RightHandThumb2": "rightThumbIntermediate",
    "RightHandThumb3": "rightThumbDistal",
    "RightHandIndex1": "rightIndexProximal",
    "RightHandIndex2": "rightIndexIntermediate",
    "RightHandIndex3": "rightIndexDistal",
    "RightHandMiddle1": "rightMiddleProximal",
    "RightHandMiddle2": "rightMiddleIntermediate",
    "RightHandMiddle3": "rightMiddleDistal",
    "RightHandRing1": "rightRingProximal",
    "RightHandRing2": "rightRingIntermediate",
    "RightHandRing3": "rightRingDistal",
    "RightHandPinky1": "rightLittleProximal",
    "RightHandPinky2": "rightLittleIntermediate",
    "RightHandPinky3": "rightLittleDistal",
}

VRM0_TO_VRM1_SPECIAL: dict[str, str] = {
    "leftThumbProximal": "left_thumb_metacarpal",
    "leftThumbIntermediate": "left_thumb_proximal",
    "leftThumbDistal": "left_thumb_distal",
    "rightThumbProximal": "right_thumb_metacarpal",
    "rightThumbIntermediate": "right_thumb_proximal",
    "rightThumbDistal": "right_thumb_distal",
}


def resolve_clip_path(clip_name: str) -> Path:
    candidates = CLIP_CANDIDATES[clip_name]
    for filename in candidates:
        p1 = MOTIONS_DIR / filename
        if p1.is_file():
            return p1
        p2 = ASSETS_DIR / filename
        if p2.is_file():
            return p2
    raise FileNotFoundError(
        f"Nenhum FBX encontrado para '{clip_name}'. Procurado em {MOTIONS_DIR} e {ASSETS_DIR}: {candidates}"
    )


def clear_scene() -> None:
    for obj in list(bpy.data.objects):
        bpy.data.objects.remove(obj, do_unlink=True)
    for act in list(bpy.data.actions):
        bpy.data.actions.remove(act)
    for arm in list(bpy.data.armatures):
        if arm.users == 0:
            bpy.data.armatures.remove(arm)
    for mesh in list(bpy.data.meshes):
        if mesh.users == 0:
            bpy.data.meshes.remove(mesh)


def get_vrm_humanoid_bone_map(vrm_armature: bpy.types.Object) -> dict[str, str]:
    """Retorna {vrm_humanoid_name: actual_blender_bone_name}."""
    ext = vrm_armature.data.vrm_addon_extension
    mapping: dict[str, str] = {}
    if ext.spec_version == "0.0":
        for item in ext.vrm0.humanoid.human_bones:
            if item.node.bone_name:
                mapping[item.bone] = item.node.bone_name
    else:
        hb = ext.vrm1.humanoid.human_bones
        for vrm0_name in set(MIXAMO_TO_VRM_HUMANOID.values()):
            vrm1_attr = VRM0_TO_VRM1_SPECIAL.get(
                vrm0_name,
                re.sub(r"([A-Z])", lambda m: "_" + m.group(1).lower(), vrm0_name),
            )
            prop = getattr(hb, vrm1_attr, None)
            if prop and hasattr(prop, "node") and prop.node.bone_name:
                mapping[vrm0_name] = prop.node.bone_name
    return mapping


def ensure_vrm1_metadata_for_vrma(vrm_armature: bpy.types.Object) -> None:
    """
    O exportador VRMA do VRM Add-on for Blender exige spec_version == '1.0'.
    Copia o mapeamento VRM 0.0 para VRM 1.0 e ativa spec_version = '1.0'.
    """
    ext = vrm_armature.data.vrm_addon_extension
    if ext.spec_version == "1.0":
        return

    hb1 = ext.vrm1.humanoid.human_bones
    # Limpa atribuições anteriores para evitar conflitos (ex: thumb_proximal)
    for attr in dir(hb1):
        if attr.startswith("_"):
            continue
        val = getattr(hb1, attr, None)
        if hasattr(val, "node") and hasattr(val.node, "bone_name"):
            val.node.bone_name = ""

    for item in ext.vrm0.humanoid.human_bones:
        if not item.node.bone_name:
            continue
        vrm1_attr = VRM0_TO_VRM1_SPECIAL.get(
            item.bone,
            re.sub(r"([A-Z])", lambda m: "_" + m.group(1).lower(), item.bone),
        )
        target = getattr(hb1, vrm1_attr, None)
        if target and hasattr(target, "node"):
            target.node.bone_name = item.node.bone_name

    ext.spec_version = "1.0"


def find_mixamo_bone(src_armature: bpy.types.Object, short_name: str) -> str | None:
    for candidate in (f"mixamorig:{short_name}", short_name):
        if candidate in src_armature.data.bones:
            return candidate
    suffix = f":{short_name}"
    for bone in src_armature.data.bones:
        if bone.name.endswith(suffix):
            return bone.name
    return None


def topological_bones(armature: bpy.types.Object) -> list[bpy.types.Bone]:
    """Ordena os ossos de pai para filho."""
    order: list[bpy.types.Bone] = []
    visited: set[str] = set()

    def visit(bone: bpy.types.Bone) -> None:
        if bone.name in visited:
            return
        if bone.parent is not None:
            visit(bone.parent)
        visited.add(bone.name)
        order.append(bone)

    for b in armature.data.bones:
        visit(b)
    return order


def retarget_fbx_to_vrm(
    clip_name: str,
    fbx_path: Path,
    vrm_armature: bpy.types.Object,
    vrm_bone_map: dict[str, str],
) -> bpy.types.Action:
    """
    Importa um .fbx do Mixamo, faz retargeting de rotação (com compensação de rest pose
    em espaço global) e trava X/Y do Hips na origem mantendo Z vertical, retornando uma
    Action limpa no esqueleto da Usami iniciando no frame 0.
    """
    existing_objs = set(bpy.data.objects)
    existing_actions = set(bpy.data.actions)

    bpy.ops.import_scene.fbx(filepath=str(fbx_path))

    imported_objs = [o for o in bpy.data.objects if o not in existing_objs]
    imported_actions = [a for a in bpy.data.actions if a not in existing_actions]

    src_armatures = [o for o in imported_objs if o.type == "ARMATURE"]
    if not src_armatures:
        raise RuntimeError(f"Nenhuma armature encontrada em {fbx_path}")
    src_arm = src_armatures[0]

    src_action = src_arm.animation_data.action if src_arm.animation_data else None
    if src_action is None and imported_actions:
        src_action = imported_actions[0]
    if src_action is None:
        raise RuntimeError(f"Nenhuma Action encontrada em {fbx_path}")

    frame_start = int(round(src_action.frame_range[0]))
    frame_end = int(round(src_action.frame_range[1]))
    if frame_end <= frame_start:
        frame_end = frame_start + 1

    # Mapeamento efetivo: dst_bone_name -> src_bone_name
    bone_pairs: dict[str, str] = {}
    for mixamo_short, vrm_human_name in MIXAMO_TO_VRM_HUMANOID.items():
        dst_bone_name = vrm_bone_map.get(vrm_human_name)
        if not dst_bone_name or dst_bone_name not in vrm_armature.pose.bones:
            continue
        src_bone_name = find_mixamo_bone(src_arm, mixamo_short)
        if src_bone_name:
            bone_pairs[dst_bone_name] = src_bone_name

    # Fallback se chest não existir no VRM mas upperChest existir (ou vice-versa)
    if "chest" not in vrm_bone_map and "upperChest" in vrm_bone_map:
        src_spine1 = find_mixamo_bone(src_arm, "Spine1")
        if src_spine1:
            bone_pairs[vrm_bone_map["upperChest"]] = src_spine1

    # Garante avaliação limpa da scene
    scene = bpy.context.scene
    depsgraph = bpy.context.evaluated_depsgraph_get()

    src_world_rot_mat = src_arm.matrix_world.to_3x3().normalized()
    dst_world_rot_mat = vrm_armature.matrix_world.to_3x3().normalized()

    # Pré-computa matrizes de rest pose em espaço global
    src_rest_world: dict[str, Matrix] = {}
    for src_bname in set(bone_pairs.values()):
        b = src_arm.data.bones[src_bname]
        src_rest_world[src_bname] = src_world_rot_mat @ b.matrix_local.to_3x3()

    dst_rest_arm: dict[str, Matrix] = {}
    dst_rest_world: dict[str, Matrix] = {}
    for b in vrm_armature.data.bones:
        dst_rest_arm[b.name] = b.matrix_local.to_3x3()
        dst_rest_world[b.name] = dst_world_rot_mat @ b.matrix_local.to_3x3()

    # Altura de referência do Hips para escalar o deslocamento vertical Z
    hips_dst_name = vrm_bone_map.get("hips", "hips")
    hips_src_name = find_mixamo_bone(src_arm, "Hips")
    src_hips_rest_pos = (
        src_arm.matrix_world @ src_arm.data.bones[hips_src_name].head_local
        if hips_src_name
        else Vector((0.0, 0.0, 1.0))
    )
    dst_hips_rest_pos = vrm_armature.matrix_world @ vrm_armature.data.bones[hips_dst_name].head_local
    height_ratio = (
        dst_hips_rest_pos.z / src_hips_rest_pos.z
        if abs(src_hips_rest_pos.z) > 1e-4
        else 1.0
    )

    # Cria nova Action limpa na Usami
    vrm_armature.animation_data_create()
    dst_action = bpy.data.actions.new(name=clip_name)
    vrm_armature.animation_data.action = dst_action

    # Configura quaternion nos ossos alvo e reseta pose antes de começar
    for pb in vrm_armature.pose.bones:
        pb.rotation_mode = "QUATERNION"
        pb.rotation_quaternion = (1.0, 0.0, 0.0, 0.0)
        pb.location = (0.0, 0.0, 0.0)

    ordered_dst_bones = topological_bones(vrm_armature)
    dst_world_inv = dst_world_rot_mat.inverted()

    frames_rot: dict[str, list[Quaternion]] = {bname: [] for bname in bone_pairs}
    frames_hips_z: list[float] = []

    for frame in range(frame_start, frame_end + 1):
        scene.frame_set(frame)
        depsgraph.update()

        # Mantém registro das matrizes de pose em armature-space neste frame
        computed_arm_pose: dict[str, Matrix] = {}

        for bone in ordered_dst_bones:
            bname = bone.name
            parent_pose_arm = (
                computed_arm_pose[bone.parent.name]
                if bone.parent is not None
                else Matrix.Identity(3)
            )
            parent_rest_arm = (
                dst_rest_arm[bone.parent.name]
                if bone.parent is not None
                else Matrix.Identity(3)
            )
            # Orientação esperada no armature-space com rotação local = identidade
            base_arm = parent_pose_arm @ parent_rest_arm.inverted() @ dst_rest_arm[bname]

            if bname in bone_pairs:
                src_bname = bone_pairs[bname]
                src_pb = src_arm.pose.bones[src_bname]
                src_pose_world = src_world_rot_mat @ src_pb.matrix.to_3x3()
                delta_world = src_pose_world @ src_rest_world[src_bname].inverted()
                target_world = delta_world @ dst_rest_world[bname]
                target_arm = dst_world_inv @ target_world

                local_rot_mat = base_arm.inverted() @ target_arm
                frames_rot[bname].append(local_rot_mat.to_quaternion().normalized())
                computed_arm_pose[bname] = target_arm
            else:
                computed_arm_pose[bname] = base_arm

        # Coleta deslocamento vertical Z do Hips mantendo X/Y travados na origem
        if hips_src_name and hips_dst_name in vrm_armature.pose.bones:
            src_hips_pb = src_arm.pose.bones[hips_src_name]
            src_hips_world_pos = src_arm.matrix_world @ src_hips_pb.head
            dz = (src_hips_world_pos.z - src_hips_rest_pos.z) * height_ratio
            frames_hips_z.append(float(dz))

    # Continuidade de hemisfério, blend suave de fim-para-início e suavização gaussiana temporal
    num_out = frame_end - frame_start + 1
    radius = 4
    sigma = 2.0
    gauss_weights = [math.exp(-0.5 * (k / sigma) ** 2) for k in range(-radius, radius + 1)]
    seam_len = 18 if num_out > 48 else 0

    for bname, qs in frames_rot.items():
        # 1. Continuidade de hemisfério (evita giros de 360° na interpolação)
        for i in range(1, len(qs)):
            if qs[i].dot(qs[i - 1]) < 0.0:
                qs[i] = -qs[i]

        # 2. Blend suave nos últimos 18 frames em direção ao frame 0 para loop contínuo
        if seam_len > 0:
            q0 = qs[0].copy()
            if q0.dot(qs[-1]) < 0.0:
                q0 = -q0
            for j in range(seam_len):
                u = (j + 1) / float(seam_len)
                w = u * u * (3.0 - 2.0 * u)
                idx = len(qs) - seam_len + j
                qs[idx] = qs[idx].slerp(q0, w)

        # 3. Filtro gaussiano temporal 1D (sigma=2.0, radius=4)
        smoothed_qs: list[Quaternion] = []
        for i in range(len(qs)):
            ref = qs[i]
            acc = Vector((0.0, 0.0, 0.0))
            acc_w = 0.0
            for k_idx, k in enumerate(range(-radius, radius + 1)):
                j = max(0, min(len(qs) - 1, i + k))
                qj = qs[j]
                if qj.dot(ref) < 0.0:
                    qj = -qj
                gw = gauss_weights[k_idx]
                acc_w += gw * qj.w
                acc.x += gw * qj.x
                acc.y += gw * qj.y
                acc.z += gw * qj.z
            q_avg = Quaternion((acc_w, acc.x, acc.y, acc.z)).normalized()
            smoothed_qs.append(q_avg)

        pb = vrm_armature.pose.bones[bname]
        for out_frame, q_val in enumerate(smoothed_qs):
            pb.rotation_quaternion = q_val
            pb.keyframe_insert(data_path="rotation_quaternion", frame=out_frame)

    if frames_hips_z and hips_dst_name in vrm_armature.pose.bones:
        if seam_len > 0:
            z0 = frames_hips_z[0]
            for j in range(seam_len):
                u = (j + 1) / float(seam_len)
                w = u * u * (3.0 - 2.0 * u)
                idx = len(frames_hips_z) - seam_len + j
                frames_hips_z[idx] = frames_hips_z[idx] * (1.0 - w) + z0 * w

        w_sum = sum(gauss_weights)
        hips_pb = vrm_armature.pose.bones[hips_dst_name]
        hips_inv_rot = dst_rest_arm[hips_dst_name].inverted()
        for i in range(len(frames_hips_z)):
            dz_smooth = sum(
                gauss_weights[k_idx] * frames_hips_z[max(0, min(len(frames_hips_z) - 1, i + k))]
                for k_idx, k in enumerate(range(-radius, radius + 1))
            ) / w_sum
            hips_local_delta = hips_inv_rot @ (dst_world_inv @ Vector((0.0, 0.0, dz_smooth)))
            hips_pb.location = hips_local_delta
            hips_pb.keyframe_insert(data_path="location", frame=i)

    # Limpa armature temporária e objetos/actions importados
    for obj in imported_objs:
        bpy.data.objects.remove(obj, do_unlink=True)
    for act in imported_actions:
        if act != dst_action and act.users == 0:
            bpy.data.actions.remove(act)
    for arm_data in list(bpy.data.armatures):
        if arm_data.users == 0:
            bpy.data.armatures.remove(arm_data)

    vrm_armature.animation_data.action = None
    return dst_action


def build_nla_timeline(
    vrm_armature: bpy.types.Object,
    timeline: dict[str, Any],
    actions: dict[str, bpy.types.Action],
) -> int:
    """Monta todas as seções do timeline.json no NLA Editor com loop e crossfade suave."""
    total_duration = float(timeline["duration"])
    total_frames = int(total_duration * FPS)

    # Expande seções usando SECTION_MAP (com fallback para DEFAULT_CLIP)
    segments: list[dict[str, Any]] = []
    for sec in timeline["sections"]:
        sec_id = sec["id"]
        start_s = float(sec["start"])
        end_s = float(sec["end"])
        clip_name, speed = SECTION_MAP.get(sec_id, DEFAULT_CLIP)
        segments.append(
            {
                "label": sec_id,
                "clip": clip_name,
                "speed": speed,
                "start_frame": int(round(start_s * FPS)),
                "end_frame": int(round(end_s * FPS)),
            }
        )

    if segments:
        segments[-1]["end_frame"] = max(segments[-1]["end_frame"], total_frames)

    anim_data = vrm_armature.animation_data_create()
    anim_data.action = None

    half_blend = BLEND_FRAMES // 2
    strip_counter = 0

    for idx, seg in enumerate(segments):
        action = actions[seg["clip"]]
        act_len = max(1.0, float(action.frame_range[1] - action.frame_range[0]))

        s_frame = seg["start_frame"]
        e_frame = seg["end_frame"]
        if idx > 0:
            s_frame = max(0, s_frame - half_blend)
        if idx < len(segments) - 1:
            e_frame = e_frame + (BLEND_FRAMES - half_blend)

        strip_scale = 1.0 / float(seg["speed"])
        single_loop_len = max(float(BLEND_FRAMES * 2 + 4), act_len * strip_scale)

        # Cria strips individuais sobrepostos com BLEND_FRAMES entre cada repetição para evitar saltos
        cursor = float(s_frame)
        rep_idx = 0
        last_strip = None
        while cursor < e_frame - 1.0:
            remaining = e_frame - cursor
            if last_strip is not None and remaining < BLEND_FRAMES + 18:
                # Estende o strip anterior levemente para evitar um micro-strip no fim
                last_strip.repeat = max(last_strip.repeat, (e_frame - last_strip.frame_start) / single_loop_len)
                last_strip.frame_end = e_frame
                break

            track = anim_data.nla_tracks.new()
            track.name = f"{strip_counter:03d}_{seg['label']}_{rep_idx}"
            strip_counter += 1

            st_start = int(round(cursor))
            strip = track.strips.new(name=f"{seg['label']}_{rep_idx}", start=st_start, action=action)
            strip.scale = strip_scale
            strip.repeat = 1.0
            strip.frame_end = min(e_frame, int(round(st_start + single_loop_len)))
            strip.extrapolation = "NOTHING"
            strip.blend_type = "REPLACE"
            strip.blend_in = float(BLEND_FRAMES) if (idx > 0 or rep_idx > 0) else 0.0
            strip.blend_out = 0.0

            last_strip = strip
            if st_start + single_loop_len >= e_frame:
                break
            cursor = st_start + single_loop_len - BLEND_FRAMES
            rep_idx += 1

        print(
            f"[NLA] {seg['label']:18s} -> {seg['clip']:15s} | "
            f"frames {s_frame}..{e_frame} | speed={seg['speed']}x | reps={rep_idx + 1}"
        )

    return total_frames


def count_action_keyframes(action: bpy.types.Action) -> dict[str, int]:
    """Conta keyframes por nome de osso (compatível com Blender 4.x e 5.x slotted actions)."""
    bone_counts: dict[str, int] = {}

    def process_fcurves(fcurves: Any) -> None:
        for fc in fcurves:
            m = re.search(r'pose\.bones\["([^"]+)"\]', fc.data_path)
            if m:
                bname = m.group(1)
                bone_counts[bname] = max(
                    bone_counts.get(bname, 0), len(fc.keyframe_points)
                )

    if hasattr(action, "fcurves"):
        process_fcurves(action.fcurves)

    if hasattr(action, "layers"):
        for layer in action.layers:
            for strip in getattr(layer, "strips", []):
                if hasattr(strip, "channelbags"):
                    for bag in strip.channelbags:
                        process_fcurves(bag.fcurves)

    return bone_counts


def parse_blender_args() -> argparse.Namespace:
    argv = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
    parser = argparse.ArgumentParser(description="Montagem de coreografia VRMA via project.json")
    add_project_arg(parser)
    return parser.parse_args(argv)


def main() -> None:
    global TIMELINE_PATH, VRM_PATH, MOTIONS_DIR, OUTPUT_VRMA, FPS, BLEND_FRAMES, CLIP_CANDIDATES, SECTION_MAP, DEFAULT_CLIP

    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(line_buffering=True)

    args = parse_blender_args()
    cfg, base_dir, _ = load_project(args.project)
    outputs = cfg.get("outputs", {})
    stage3d = cfg.get("stage3d", {})
    choreo = stage3d.get("choreography", {})

    TIMELINE_PATH = resolve_input(base_dir, outputs.get("timeline", "config/timeline.json"))
    VRM_PATH = resolve_input(base_dir, stage3d.get("vrm", "assets/murasami.vrm"))
    MOTIONS_DIR = resolve_output(base_dir, choreo.get("motionsDir", "assets/motions"))
    OUTPUT_VRMA = resolve_output(base_dir, outputs.get("choreographyVrma", "build/dance.vrma"))
    FPS = int(cfg.get("fps", 60))
    BLEND_FRAMES = int(choreo.get("blendFrames", 36))
    if choreo.get("clips"):
        CLIP_CANDIDATES = choreo["clips"]
    if choreo.get("sectionMap"):
        SECTION_MAP = {k: (v[0], float(v[1])) for k, v in choreo["sectionMap"].items()}
    if choreo.get("defaultClip"):
        dc = choreo["defaultClip"]
        DEFAULT_CLIP = (dc[0], float(dc[1]))

    print(f"=== Build Choreography: {cfg.get('title', 'Zero to One')} ===")
    bpy.ops.preferences.addon_enable(module="bl_ext.blender_org.vrm")

    timeline = json.loads(TIMELINE_PATH.read_text(encoding="utf-8"))
    total_duration = float(timeline["duration"])
    frame_end = int(total_duration * FPS)

    clear_scene()

    scene = bpy.context.scene
    scene.render.fps = FPS
    scene.render.fps_base = 1.0
    scene.frame_start = 0
    scene.frame_end = frame_end

    print(f"[Scene] FPS={FPS}, frame_start=0, frame_end={frame_end} ({total_duration:.3f}s)")

    # 1. Importa Usami VRM
    bpy.ops.import_scene.vrm(filepath=str(VRM_PATH))
    vrm_armatures = [o for o in bpy.data.objects if o.type == "ARMATURE"]
    if not vrm_armatures:
        raise RuntimeError(f"Nenhuma armature encontrada ao importar {VRM_PATH}")
    vrm_arm = vrm_armatures[0]
    # Remove malhas e objetos auxiliares da cena para acelerar o bake e garantir exportação limpa
    for obj in list(bpy.data.objects):
        if obj != vrm_arm:
            bpy.data.objects.remove(obj, do_unlink=True)
    for mesh in list(bpy.data.meshes):
        if mesh.users == 0:
            bpy.data.meshes.remove(mesh)
    vrm_bone_map = get_vrm_humanoid_bone_map(vrm_arm)
    print(f"[VRM] Armature='{vrm_arm.name}', humanoid_bones={len(vrm_bone_map)}")

    # 2. Importa e faz retargeting dos clipes Mixamo com suavização temporal
    clip_actions: dict[str, bpy.types.Action] = {}
    for clip_name in CLIP_CANDIDATES:
        fbx_path = resolve_clip_path(clip_name)
        print(f"[Retarget] '{clip_name}' <- {fbx_path.name}")
        act = retarget_fbx_to_vrm(clip_name, fbx_path, vrm_arm, vrm_bone_map)
        fr = act.frame_range
        print(f"           Action '{act.name}' criada: frames {fr[0]:.0f}..{fr[1]:.0f}")
        clip_actions[clip_name] = act

    # Exporta também VRMAs avulsos (singing.vrma e dance.vrma) para assets/motions/
    ensure_vrm1_metadata_for_vrma(vrm_arm)
    MOTIONS_DIR.mkdir(parents=True, exist_ok=True)
    for key, out_name in [("sing_main", "singing.vrma"), ("dance_main", "dance.vrma")]:
        act = clip_actions[key]
        out_solo = MOTIONS_DIR / out_name
        vrm_arm.animation_data_create().action = act
        scene.frame_start = 0
        scene.frame_end = max(1, int(round(act.frame_range[1])))
        res_solo = bpy.ops.export_scene.vrma(
            filepath=str(out_solo),
            armature_object_name=vrm_arm.name,
        )
        if "FINISHED" not in res_solo or not out_solo.is_file():
            raise RuntimeError(f"Falha ao exportar {out_solo}: {res_solo}")
        print(f"[VRMA Solo] Exportado {out_solo} ({scene.frame_end + 1} frames)")

    vrm_arm.animation_data.action = None
    scene.frame_start = 0
    scene.frame_end = frame_end

    # 3. Monta NLA Timeline
    build_nla_timeline(vrm_arm, timeline, clip_actions)

    # 4. Bake consolidado do NLA (selecionando ossos humanoides para evitar bake de 190+ SpringBones)
    bpy.ops.object.select_all(action="DESELECT")
    vrm_arm.select_set(True)
    bpy.context.view_layer.objects.active = vrm_arm
    bpy.ops.object.mode_set(mode="POSE")
    humanoid_bone_names = set(vrm_bone_map.values())
    for pb in vrm_arm.pose.bones:
        pb.select = pb.name in humanoid_bone_names

    print(f"[Bake] Fazendo bake de 0..{frame_end} ({len(humanoid_bone_names)} ossos humanoides)...")
    bpy.ops.nla.bake(
        frame_start=0,
        frame_end=frame_end,
        only_selected=True,
        visual_keying=True,
        clear_constraints=True,
        use_current_action=False,
        bake_types={"POSE"},
    )
    bpy.ops.object.mode_set(mode="OBJECT")

    baked_action = vrm_arm.animation_data.action
    if baked_action is None:
        raise RuntimeError("Falha no bake: nenhuma Action gerada.")
    baked_action.name = "ZeroToOne_Choreography"

    # Remove tracks NLA antigos para manter apenas a Action final consolidada
    for track in list(vrm_arm.animation_data.nla_tracks):
        vrm_arm.animation_data.nla_tracks.remove(track)

    # 5. Prepara metadados VRM 1.0 para exportação VRMA e exporta build/dance.vrma
    ensure_vrm1_metadata_for_vrma(vrm_arm)
    OUTPUT_VRMA.parent.mkdir(parents=True, exist_ok=True)
    res = bpy.ops.export_scene.vrma(
        filepath=str(OUTPUT_VRMA),
        armature_object_name=vrm_arm.name,
    )
    if "FINISHED" not in res or not OUTPUT_VRMA.is_file():
        raise RuntimeError(f"Falha ao exportar VRMA: {res}")

    # 6. Validação final
    size_bytes = OUTPUT_VRMA.stat().st_size
    bone_counts = count_action_keyframes(baked_action)
    required_check = [
        vrm_bone_map.get("hips", "hips"),
        vrm_bone_map.get("spine", "spine"),
        vrm_bone_map.get("chest", "chest"),
        vrm_bone_map.get("head", "head"),
        vrm_bone_map.get("leftUpperArm", "upper_arm.L"),
        vrm_bone_map.get("rightUpperArm", "upper_arm.R"),
        vrm_bone_map.get("leftUpperLeg", "upper_leg.L"),
        vrm_bone_map.get("rightUpperLeg", "upper_leg.R"),
    ]

    print("=== Validação ===")
    print(f"Arquivo exportado : {OUTPUT_VRMA}")
    print(f"Tamanho           : {size_bytes:,} bytes ({size_bytes / (1024 * 1024):.2f} MB)")
    print(f"Frames exportados : {scene.frame_start}..{scene.frame_end} ({scene.frame_end - scene.frame_start + 1} frames)")
    print("Keyframes por osso principal:")
    for bname in required_check:
        cnt = bone_counts.get(bname, 0)
        print(f"  - {bname:15s}: {cnt} keyframes")
        if cnt == 0:
            raise RuntimeError(f"Osso principal '{bname}' não recebeu keyframes!")

    print("SUCESSO: build/dance.vrma gerado e validado.")


if __name__ == "__main__":
    main()
