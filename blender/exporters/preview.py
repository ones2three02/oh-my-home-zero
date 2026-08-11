from math import radians
from pathlib import Path

import bpy
from mathutils import Vector

from scene_builder import ensure_collections, HOUSE_ROOT_NAME


PREVIEW_WIDTH = 1280
PREVIEW_HEIGHT = 720


def _world_corners():
    house_root = bpy.data.collections.get(HOUSE_ROOT_NAME)
    if house_root is None:
        raise ValueError("HouseRoot collection does not exist")
    corners = [
        object_.matrix_world @ Vector(corner)
        for object_ in house_root.all_objects
        if object_.type == "MESH" and not object_.hide_render
        for corner in object_.bound_box
    ]
    if not corners:
        raise ValueError("HouseRoot has no renderable mesh bounds")
    return corners


def _look_at(object_, target):
    object_.rotation_euler = (target - object_.location).to_track_quat("-Z", "Y").to_euler()


def prepare_preview():
    scene = bpy.context.scene
    corners = _world_corners()
    lower = Vector(tuple(min(point[axis] for point in corners) for axis in range(3)))
    upper = Vector(tuple(max(point[axis] for point in corners) for axis in range(3)))
    center = (lower + upper) / 2.0
    span = upper - lower
    largest_span = max(span.x, span.y, span.z, 1.0)

    lights = ensure_collections()["Lights"]
    sun_data = bpy.data.lights.new("PreviewSun", "SUN")
    sun_data.energy = 2.2
    sun = bpy.data.objects.new("PreviewSun", sun_data)
    lights.objects.link(sun)
    sun.rotation_euler = (radians(32), radians(-18), radians(38))

    area_data = bpy.data.lights.new("PreviewArea", "AREA")
    area_data.energy = 850.0
    area_data.shape = "DISK"
    area_data.size = largest_span * 0.8
    area = bpy.data.objects.new("PreviewArea", area_data)
    lights.objects.link(area)
    area.location = center + Vector((-largest_span * 0.7, largest_span * 0.45, largest_span * 1.3))
    _look_at(area, center)

    camera_data = bpy.data.cameras.new("PreviewCamera")
    camera_data.type = "ORTHO"
    camera = bpy.data.objects.new("PreviewCamera", camera_data)
    scene.collection.objects.link(camera)
    direction = Vector((1.0, -1.15, 0.9)).normalized()
    camera.location = center + direction * largest_span * 3.0
    _look_at(camera, center)

    inverse_rotation = camera.rotation_euler.to_matrix().inverted()
    camera_points = [inverse_rotation @ (point - center) for point in corners]
    width = max(point.x for point in camera_points) - min(point.x for point in camera_points)
    height = max(point.y for point in camera_points) - min(point.y for point in camera_points)
    camera_data.ortho_scale = max(height, width / (PREVIEW_WIDTH / PREVIEW_HEIGHT), 1.0) * 1.16
    camera_data.lens = 50
    scene.camera = camera

    scene.render.engine = "BLENDER_EEVEE_NEXT"
    scene.render.resolution_x = PREVIEW_WIDTH
    scene.render.resolution_y = PREVIEW_HEIGHT
    scene.render.resolution_percentage = 100
    scene.render.film_transparent = False
    scene.render.image_settings.file_format = "PNG"
    scene.render.image_settings.color_mode = "RGBA"
    scene.render.image_settings.color_depth = "8"
    scene.world.color = (0.055, 0.065, 0.08)
    return camera


def render_preview(output_path):
    output_path = Path(output_path)
    output_path.parent.mkdir(parents=True, exist_ok=True)
    output_path.unlink(missing_ok=True)
    scene = bpy.context.scene
    scene.render.filepath = str(output_path)
    bpy.ops.render.render(write_still=True)
    if not output_path.is_file():
        raise RuntimeError("Blender did not write the preview")
    header = output_path.read_bytes()[:24]
    if len(header) != 24 or header[:8] != b"\x89PNG\r\n\x1a\n":
        raise ValueError("preview is not a PNG file")
    if int.from_bytes(header[16:20], "big") != PREVIEW_WIDTH or int.from_bytes(header[20:24], "big") != PREVIEW_HEIGHT:
        raise ValueError("preview dimensions are not 1280x720")
    return output_path
