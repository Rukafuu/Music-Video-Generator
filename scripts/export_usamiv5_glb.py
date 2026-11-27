import json
import math
import struct
from pathlib import Path
import bmesh
import bpy

ROOT = Path(r"C:\Users\amari\Videos\Usami AMV\Zero to One")
FBX_PATH = ROOT / "assets/packs/UsamiV5/extracted/Assets/Usami/UsamiV5.fbx"
TEX_ROOT = ROOT / "assets/packs/UsamiV5/extracted/Assets/Usami/Materials & Textures"
OUT_GLB = ROOT / "assets/usami_v5.glb"
OUT_VRM = ROOT / "assets/usami_v5.vrm"

bpy.ops.object.select_all(action="SELECT")
bpy.ops.object.delete(use_global=False)
bpy.ops.import_scene.fbx(filepath=str(FBX_PATH))

arm = next(o for o in bpy.data.objects if o.type == "ARMATURE")
arm_bone_names = {b.name for b in arm.data.bones}
for obj in bpy.data.objects:
    if obj.type == "MESH" and obj.name in arm_bone_names:
        obj.name = f"{obj.name}_Mesh"

# Indexar texturas extraídas
tex_index: dict[str, Path] = {}
for p in TEX_ROOT.rglob("*"):
    if p.suffix.lower() in {".png", ".jpg", ".tga"}:
        tex_index[p.stem.lower()] = p

# Remover polígonos de materiais Outline (inverted-hull do Poiyomi que fica preto opaco sem shader customizado)
for obj in bpy.data.objects:
    if obj.type != "MESH" or not obj.data.materials:
        continue
    outline_indices = {
        idx for idx, m in enumerate(obj.data.materials)
        if m and "outline" in m.name.lower()
    }
    if not outline_indices:
        continue
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    faces_to_del = [f for f in bm.faces if f.material_index in outline_indices]
    if faces_to_del:
        bmesh.ops.delete(bm, geom=faces_to_del, context="FACES")
        bm.to_mesh(obj.data)
        obj.data.update()
    bm.free()

for mat in bpy.data.materials:
    mat.use_backface_culling = True
    mat.use_nodes = True
    bsdf = next((n for n in mat.node_tree.nodes if n.type == "BSDF_PRINCIPLED"), None)
    if not bsdf:
        continue
    base_in = bsdf.inputs[0]
    alpha_in = next((inp for inp in bsdf.inputs if inp.identifier == "Alpha"), None)

    if "outline" in mat.name.lower():
        continue

    mlow = mat.name.lower()
    if not base_in.is_linked:
        matched = tex_index.get(mlow)
        if not matched:
            # Priorizar chave que começa exatamente com o nome do material (ex: "template face " antes de "atlas_faceparts")
            for k, p in tex_index.items():
                if k.startswith(mlow + " ") or k == mlow:
                    matched = p
                    break
        if not matched:
            for k, p in tex_index.items():
                if ("light" in k or "dark" in k or k.startswith("atlas_")) and (
                    mlow.replace("template ", "") in k or k.replace("atlas_", "") in mlow
                ):
                    matched = p
                    break
        if matched:
            tex_node = mat.node_tree.nodes.new("ShaderNodeTexImage")
            tex_node.image = bpy.data.images.load(str(matched), check_existing=True)
            mat.node_tree.links.new(tex_node.outputs["Color"], base_in)
            if alpha_in is not None and ("eyeline" in mlow or "eye" in mlow or "hair" in mlow or "ribbon" in mlow):
                mat.node_tree.links.new(tex_node.outputs["Alpha"], alpha_in)
                if hasattr(mat, "surface_render_method"):
                    mat.surface_render_method = "BLENDED"
    else:
        # Para Template Eye (hitomi), garantir alpha BLENDED para a íris aparecer sobre a esclera
        if alpha_in is not None and "eye" in mlow:
            tex_node = next((n for n in mat.node_tree.nodes if n.type == "TEX_IMAGE"), None)
            if tex_node:
                mat.node_tree.links.new(tex_node.outputs["Alpha"], alpha_in)
                if hasattr(mat, "surface_render_method"):
                    mat.surface_render_method = "BLENDED"

# Limitar texturas gigantes (ex: 16K) para 2048x2048 antes do export glTF
for img in bpy.data.images:
    w, h = img.size[0], img.size[1]
    if w > 2048 or h > 2048:
        scale = 2048.0 / max(w, h)
        img.scale(max(1, int(w * scale)), max(1, int(h * scale)))

# Alinhar frente do modelo para -Z (padrão VRM 0.x em glTF)
arm.rotation_euler[2] += math.pi
bpy.ops.object.select_all(action="DESELECT")
arm.select_set(True)
for o in bpy.data.objects:
    if o.type == "MESH" and o.parent == arm:
        o.select_set(True)
bpy.context.view_layer.objects.active = arm
bpy.ops.object.transform_apply(location=False, rotation=True, scale=False)

bpy.ops.export_scene.gltf(
    filepath=str(OUT_GLB),
    export_format="GLB",
    export_yup=True,
    export_morph=True,
    export_skins=True,
    export_materials="EXPORT",
)
print(f"[ok] GLB exportado: {OUT_GLB}")
