from pathlib import Path

import bpy


PROJECT_ROOT = Path(__file__).resolve().parents[2]
EXAMPLES_ROOT = PROJECT_ROOT / "examples"


def _hex_color(value):
    if not isinstance(value, str) or len(value) != 7 or not value.startswith("#"):
        raise ValueError("baseColor must use #RRGGBB format")
    try:
        channels = tuple(int(value[index : index + 2], 16) / 255 for index in (1, 3, 5))
    except ValueError as error:
        raise ValueError("baseColor must use #RRGGBB format") from error
    return (*channels, 1.0)


def _within(path, directory):
    try:
        path.relative_to(directory)
        return True
    except ValueError:
        return False


def _resolve_texture(project_id, texture_reference):
    if not isinstance(project_id, str) or not project_id:
        raise ValueError("projectId is required for baseColorTexture")
    if not isinstance(texture_reference, str) or not texture_reference:
        raise ValueError("baseColorTexture must be a non-empty path")

    examples_root = EXAMPLES_ROOT.resolve()
    requested_assets = EXAMPLES_ROOT / project_id / "assets"
    try:
        assets_root = requested_assets.resolve(strict=True)
    except OSError as error:
        raise ValueError("baseColorTexture assets directory does not exist") from error

    if not _within(assets_root, examples_root):
        raise ValueError("baseColorTexture assets directory escapes examples")

    requested_texture = Path(texture_reference)
    if not requested_texture.is_absolute():
        requested_texture = assets_root / requested_texture
    try:
        texture_path = requested_texture.resolve(strict=True)
    except OSError as error:
        raise ValueError("baseColorTexture does not exist in project assets") from error

    if not texture_path.is_file() or not _within(texture_path, assets_root):
        raise ValueError("baseColorTexture must remain inside project assets")
    return texture_path


def build_material(config):
    material_id = config.get("id")
    if not isinstance(material_id, str) or not material_id:
        raise ValueError("material id is required")

    texture_path = None
    texture_reference = config.get("baseColorTexture")
    if texture_reference is not None:
        texture_path = _resolve_texture(config.get("projectId"), texture_reference)

    material_name = f"material__{material_id}"
    cached = bpy.data.materials.get(material_name)
    if cached is not None:
        return cached

    material = bpy.data.materials.new(material_name)
    material["materialId"] = material_id
    if config.get("name") is not None:
        material["displayName"] = config["name"]
    material.use_nodes = True

    principled = material.node_tree.nodes.get("Principled BSDF")
    if principled is None:
        principled = material.node_tree.nodes.new("ShaderNodeBsdfPrincipled")

    color = _hex_color(config.get("baseColor", "#FFFFFF"))
    roughness = float(config.get("roughness", 0.5))
    metallic = float(config.get("metalness", 0.0))
    opacity = float(config.get("opacity", 1.0))
    transmission = float(config.get("transmission", 0.0))

    principled.inputs["Base Color"].default_value = color
    principled.inputs["Roughness"].default_value = roughness
    principled.inputs["Metallic"].default_value = metallic
    principled.inputs["Alpha"].default_value = opacity
    principled.inputs["Transmission Weight"].default_value = transmission
    material.diffuse_color = (*color[:3], opacity)

    if opacity < 1.0:
        material.surface_render_method = "BLENDED"

    if texture_path is not None:
        image = bpy.data.images.load(str(texture_path), check_existing=True)
        image.colorspace_settings.name = "sRGB"
        texture_node = material.node_tree.nodes.new("ShaderNodeTexImage")
        texture_node.name = "Base Color Texture"
        texture_node.image = image
        material.node_tree.links.new(texture_node.outputs["Color"], principled.inputs["Base Color"])

    return material
