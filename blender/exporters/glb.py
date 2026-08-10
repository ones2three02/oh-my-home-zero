from pathlib import Path
import struct

import bpy

from scene_builder import HOUSE_ROOT_NAME


MAX_GLB_BYTES = 20 * 1024 * 1024


def _ensure_house_root_object():
    house_collection = bpy.data.collections.get(HOUSE_ROOT_NAME)
    if house_collection is None:
        raise ValueError("HouseRoot collection does not exist")
    root = bpy.data.objects.get(HOUSE_ROOT_NAME)
    if root is None:
        root = bpy.data.objects.new(HOUSE_ROOT_NAME, None)
        house_collection.objects.link(root)
    elif root.type != "EMPTY":
        raise ValueError("HouseRoot object must be an Empty")
    root["entityType"] = "house"

    for object_ in list(house_collection.all_objects):
        if object_ != root and object_.parent is None:
            world_matrix = object_.matrix_world.copy()
            object_.parent = root
            object_.matrix_world = world_matrix
    bpy.context.view_layer.update()
    return root


def _visible_house_objects():
    house_root = bpy.data.collections.get(HOUSE_ROOT_NAME)
    if house_root is None:
        raise ValueError("HouseRoot collection does not exist")
    return [
        object_
        for object_ in house_root.all_objects
        if not object_.hide_get() and not object_.hide_viewport and not object_.hide_render
    ]


def export_glb(output_path):
    output_path = Path(output_path)
    _ensure_house_root_object()
    objects = _visible_house_objects()
    if not any(object_.type == "MESH" for object_ in objects):
        raise ValueError("HouseRoot has no visible mesh objects")

    output_path.parent.mkdir(parents=True, exist_ok=True)
    output_path.unlink(missing_ok=True)
    bpy.ops.object.select_all(action="DESELECT")
    for object_ in objects:
        object_.select_set(True)
    bpy.context.view_layer.objects.active = next(
        object_ for object_ in objects if object_.type == "MESH"
    )

    result = bpy.ops.export_scene.gltf(
        filepath=str(output_path),
        check_existing=False,
        export_format="GLB",
        export_extras=True,
        export_yup=True,
        export_apply=True,
        export_image_format="AUTO",
        export_keep_originals=False,
        export_materials="EXPORT",
        export_cameras=False,
        # Preview lighting belongs only to preview.png. Exporting it bakes a
        # high-intensity KHR light into the web asset and washes out PBR colors.
        export_lights=False,
        export_animations=False,
        use_selection=True,
        use_visible=True,
        use_renderable=True,
    )
    if result != {"FINISHED"} or not output_path.is_file():
        raise RuntimeError("Blender did not finish the GLB export")

    header = output_path.read_bytes()[:12]
    if len(header) != 12 or header[:4] != b"glTF":
        raise ValueError("exported artifact is not a GLB file")
    version, declared_length = struct.unpack("<II", header[4:12])
    actual_length = output_path.stat().st_size
    if version != 2 or declared_length != actual_length:
        raise ValueError("exported GLB header is inconsistent")
    if actual_length > MAX_GLB_BYTES:
        raise ValueError("exported GLB exceeds 20 MB")
    return output_path
