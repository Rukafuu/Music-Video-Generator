import os
from pathlib import Path
import bpy
import addon_utils

ROOT = Path(r"C:\Users\amari\Videos\Usami AMV\Zero to One")
FBX_PATH = ROOT / "assets/packs/UsamiV5/extracted/Assets/Usami/UsamiV5.fbx"
TEX_ROOT = ROOT / "assets/packs/UsamiV5/extracted/Assets/Usami/Materials & Textures"
OUT_VRM = ROOT / "assets/usami_v5.vrm"

bpy.ops.object.select_all(action="SELECT")
bpy.ops.object.delete(use_global=False)
addon_utils.enable("bl_ext.blender_org.vrm")
bpy.ops.import_scene.fbx(filepath=str(FBX_PATH))

arm = next(o for o in bpy.data.objects if o.type == "ARMATURE")
bpy.context.view_layer.objects.active = arm

# Evitar colisão de nome entre objetos Mesh e Bones do Armature
arm_bone_names = {b.name for b in arm.data.bones}
for obj in bpy.data.objects:
    if obj.type == "MESH" and obj.name in arm_bone_names:
        obj.name = f"{obj.name}_Mesh"

# 1. Indexar todas as texturas extraídas
tex_index: dict[str, Path] = {}
for p in TEX_ROOT.rglob("*"):
    if p.suffix.lower() in {".png", ".jpg", ".tga"}:
        tex_index[p.stem.lower()] = p

# Tentar relinkar imagens ausentes e vincular texturas aos materiais principais
for img in bpy.data.images:
    if not img.packed_file and (not img.filepath or not Path(bpy.path.abspath(img.filepath)).exists()):
        stem = Path(img.name).stem.lower()
        if stem in tex_index:
            img.filepath = str(tex_index[stem])
            img.reload()

for mat in bpy.data.materials:
    mat.use_backface_culling = True
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    if "outline" in mat.name.lower():
        if bsdf and "Alpha" in bsdf.inputs:
            bsdf.inputs["Alpha"].default_value = 0.0
        continue

    if bsdf and not bsdf.inputs["Base Color"].is_linked:
        # Procurar textura compatível pelo nome do material
        mlow = mat.name.lower()
        matched_path = None
        if mlow in tex_index:
            matched_path = tex_index[mlow]
        else:
            for k, p in tex_index.items():
                if ("light" in k or k.startswith("atlas_")) and (mlow.replace("template ", "") in k or k.replace("atlas_", "") in mlow):
                    matched_path = p
                    break
        if matched_path:
            tex_node = mat.node_tree.nodes.new("ShaderNodeTexImage")
            tex_node.image = bpy.data.images.load(str(matched_path), check_existing=True)
            mat.node_tree.links.new(tex_node.outputs["Color"], bsdf.inputs["Base Color"])

# 2. Configurar extensão VRM 0.x
ext = arm.data.vrm_addon_extension
ext.spec_version = ext.SPEC_VERSION_VRM0
vrm0 = ext.vrm0

vrm0.meta.title = "Usami V5"
vrm0.meta.author = "Sweet_Nya"
vrm0.meta.version = "5.0"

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
}

arm_bones = {b.name for b in arm.data.bones}
for vrm_bone, fbx_bone in BONE_MAP.items():
    if fbx_bone in arm_bones:
        hb = vrm0.humanoid.human_bones.add()
        hb.bone = vrm_bone
        hb.node.bone_name = fbx_bone

# 3. Configurar BlendShapeGroups (lip-sync + blink) no mesh Body
body_obj = bpy.data.objects.get("Body")
if body_obj and body_obj.data.shape_keys:
    sk_names = {k.name for k in body_obj.data.shape_keys.key_blocks}
    EXPRESSION_MAP = [
        ("A", "a", [("vrc.v_aa", 1.0)]),
        ("I", "i", [("vrc.v_ih", 1.0)]),
        ("U", "u", [("vrc.v_ou", 1.0)]),
        ("E", "e", [("vrc.v_e", 1.0)]),
        ("O", "o", [("vrc.v_oh", 1.0)]),
        ("Blink", "blink", [("vrc.blink_left", 1.0), ("vrc.blink_right", 1.0)]),
        ("Blink_L", "blink_l", [("vrc.blink_left", 1.0)]),
        ("Blink_R", "blink_r", [("vrc.blink_right", 1.0)]),
    ]
    for grp_name, preset, binds in EXPRESSION_MAP:
        grp = vrm0.blend_shape_master.blend_shape_groups.add()
        grp.name = grp_name
        grp.preset_name = preset
        for sk_name, val in binds:
            if sk_name in sk_names:
                b = grp.binds.add()
                b.mesh.mesh_object_name = body_obj.name
                b.index = sk_name
                b.weight = val

# 4. Exportar VRM
bpy.ops.object.select_all(action="DESELECT")
arm.select_set(True)
for o in bpy.data.objects:
    if o.type == "MESH" and o.parent == arm:
        o.select_set(True)

bpy.ops.vrm.model_validate(armature_object_name=arm.name)
res = bpy.ops.export_scene.vrm(
    filepath=str(OUT_VRM),
    export_invisibles=False,
    armature_object_name=arm.name,
    ignore_warning=True,
)
print(f"[export] res={res}, exists={OUT_VRM.exists()}")
