#!/usr/bin/env python3
"""
Converte microphone/source/Microphone.fbx.fbx + texturas PBR em assets/microphone_3d.glb:
- Alinha o eixo Prongs -> Weave (cabo -> globo) ao eixo +Z do Blender (+Y UP no glTF)
- Centraliza (X=0, Y=0) e coloca o centro da pegada (40% da altura) na origem (0,0,0)
- Escala para 0.21m (21cm) reais
- Configura material PBR com BaseColor+AO, Metallic, Roughness e Normal Map

Uso:
    blender -b -P scripts/build_microphone_glb.py
"""

from __future__ import annotations

from pathlib import Path
import bpy
from mathutils import Matrix, Vector

ROOT_DIR = Path(__file__).resolve().parent.parent
IN_FBX = ROOT_DIR / "microphone" / "source" / "Microphone.fbx.fbx"
TEX_DIR = ROOT_DIR / "microphone" / "textures"
OUT_GLB = ROOT_DIR / "assets" / "microphone_3d.glb"

TARGET_LENGTH_M = 0.21  # 21 cm


def clear_scene() -> None:
    for o in list(bpy.data.objects):
        bpy.data.objects.remove(o, do_unlink=True)
    for m in list(bpy.data.meshes):
        if m.users == 0:
            bpy.data.meshes.remove(m)
    for mat in list(bpy.data.materials):
        if mat.users == 0:
            bpy.data.materials.remove(mat)
    for img in list(bpy.data.images):
        if img.users == 0:
            bpy.data.images.remove(img)


def load_tex(filename: str, colorspace: str) -> bpy.types.Image:
    path = TEX_DIR / filename
    if not path.is_file():
        raise FileNotFoundError(f"Textura não encontrada: {path}")
    img = bpy.data.images.load(str(path), check_existing=True)
    img.colorspace_settings.name = colorspace
    return img


def setup_pbr_material(obj: bpy.types.Object) -> None:
    mat = bpy.data.materials.new(name="MicrophonePBR")
    mat.use_nodes = True
    nt = mat.node_tree
    nodes = nt.nodes
    links = nt.links

    bsdf = next((n for n in nodes if n.type == "BSDF_PRINCIPLED"), None)
    if bsdf is None:
        raise RuntimeError("Principled BSDF não encontrado no material")

    for n in list(nodes):
        if n.type not in ("BSDF_PRINCIPLED", "OUTPUT_MATERIAL"):
            nodes.remove(n)

    tex_base = nodes.new("ShaderNodeTexImage")
    tex_base.image = load_tex("Microphone_low02_Microphone_BaseColor.png", "sRGB")
    tex_base.location = (-700, 300)

    tex_ao = nodes.new("ShaderNodeTexImage")
    tex_ao.image = load_tex("Microphone_low02_Microphone_AO.png", "Non-Color")
    tex_ao.location = (-700, 50)

    mix_ao = nodes.new("ShaderNodeMix")
    mix_ao.data_type = "RGBA"
    mix_ao.blend_type = "MULTIPLY"
    mix_ao.inputs["Factor"].default_value = 0.65
    mix_ao.location = (-360, 220)
    links.new(tex_base.outputs["Color"], mix_ao.inputs["A"])
    links.new(tex_ao.outputs["Color"], mix_ao.inputs["B"])
    links.new(mix_ao.outputs["Result"], bsdf.inputs["Base Color"])

    tex_met = nodes.new("ShaderNodeTexImage")
    tex_met.image = load_tex("Microphone_low02_Microphone_Metallic.png", "Non-Color")
    tex_met.location = (-700, -220)
    links.new(tex_met.outputs["Color"], bsdf.inputs["Metallic"])

    tex_rough = nodes.new("ShaderNodeTexImage")
    tex_rough.image = load_tex("Microphone_low02_Microphone_Roughness.png", "Non-Color")
    tex_rough.location = (-700, -480)
    links.new(tex_rough.outputs["Color"], bsdf.inputs["Roughness"])

    tex_norm = nodes.new("ShaderNodeTexImage")
    tex_norm.image = load_tex("Microphone_low02_Microphone_Normal.png", "Non-Color")
    tex_norm.location = (-700, -760)
    norm_node = nodes.new("ShaderNodeNormalMap")
    norm_node.location = (-360, -720)
    links.new(tex_norm.outputs["Color"], norm_node.inputs["Color"])
    links.new(norm_node.outputs["Normal"], bsdf.inputs["Normal"])

    obj.data.materials.clear()
    obj.data.materials.append(mat)


def main() -> None:
    clear_scene()
    bpy.ops.import_scene.fbx(filepath=str(IN_FBX))

    meshes = [o for o in bpy.data.objects if o.type == "MESH"]
    if not meshes:
        raise RuntimeError(f"Nenhuma malha encontrada em {IN_FBX}")

    # Aplica transformações em todos os objetos para calcular centróides reais
    bpy.ops.object.select_all(action="DESELECT")
    for o in meshes:
        o.select_set(True)
    bpy.context.view_layer.objects.active = meshes[0]
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)

    def centroid_of(name_part: str) -> Vector | None:
        for o in meshes:
            if name_part.lower() in o.name.lower():
                pts = [v.co for v in o.data.vertices]
                return sum(pts, Vector((0.0, 0.0, 0.0))) / max(1, len(pts))
        return None

    prongs_c = centroid_of("Prongs")
    weave_c = centroid_of("Weave")
    assert prongs_c is not None and weave_c is not None, "Partes Prongs/Weave não encontradas"

    axis = (weave_c - prongs_c).normalized()
    q_align = axis.rotation_difference(Vector((0.0, 0.0, 1.0)))
    rot_mat = q_align.to_matrix().to_4x4()

    # Une todas as peças em uma malha única Microphone3D
    bpy.ops.object.select_all(action="DESELECT")
    for o in meshes:
        o.select_set(True)
    bpy.context.view_layer.objects.active = meshes[0]
    bpy.ops.object.join()

    mic = bpy.context.view_layer.objects.active
    mic.name = "Microphone3D"

    # Aplica rotação via matrix_world + transform_apply para garantir bake no depsgraph
    mic.matrix_world = rot_mat @ mic.matrix_world
    bpy.context.view_layer.update()
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)

    xs = [v.co.x for v in mic.data.vertices]
    ys = [v.co.y for v in mic.data.vertices]
    zs = [v.co.z for v in mic.data.vertices]
    min_x, max_x = min(xs), max(xs)
    min_y, max_y = min(ys), max(ys)
    min_z, max_z = min(zs), max(zs)

    cur_len = max(1e-5, max_z - min_z)
    scale = TARGET_LENGTH_M / cur_len
    cx = 0.5 * (min_x + max_x)
    cy = 0.5 * (min_y + max_y)
    grip_z = min_z + 0.40 * cur_len

    # Centraliza na pegada (0,0,0) e escala para 0.21m via matrix_world + transform_apply
    mic.matrix_world = Matrix.Scale(scale, 4) @ Matrix.Translation(Vector((-cx, -cy, -grip_z)))
    bpy.context.view_layer.update()
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.object.mode_set(mode="OBJECT")
    bpy.context.view_layer.update()

    setup_pbr_material(mic)

    zs2 = [v.co.z for v in mic.data.vertices]
    xs2 = [v.co.x for v in mic.data.vertices]
    ys2 = [v.co.y for v in mic.data.vertices]
    print(
        f"[Mic] Final Blender bounds X=[{min(xs2):.3f},{max(xs2):.3f}] "
        f"Y=[{min(ys2):.3f},{max(ys2):.3f}] Z=[{min(zs2):.3f},{max(zs2):.3f}] "
        f"(len={max(zs2)-min(zs2):.3f}m)"
    )

    OUT_GLB.parent.mkdir(parents=True, exist_ok=True)
    bpy.ops.object.select_all(action="DESELECT")
    mic.select_set(True)
    bpy.context.view_layer.objects.active = mic
    bpy.ops.export_scene.gltf(
        filepath=str(OUT_GLB),
        export_format="GLB",
        use_selection=True,
        export_texcoords=True,
        export_normals=True,
        export_materials="EXPORT",
    )
    print(f"[ok] GLB exportado: {OUT_GLB} ({OUT_GLB.stat().st_size:,} bytes)")


if __name__ == "__main__":
    main()
