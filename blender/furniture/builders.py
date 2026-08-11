import math

import bpy

from coordinates import to_blender_position
from scene_builder import create_entity_object


def _move_to_root_collection(obj, root):
    target = root.users_collection[0]
    if target not in obj.users_collection:
        target.objects.link(obj)
    for collection in list(obj.users_collection):
        if collection != target:
            collection.objects.unlink(obj)
    obj.parent = root


def _bevel(obj, smallest_dimension):
    modifier = obj.modifiers.new("Low-poly bevel", "BEVEL")
    modifier.width = min(0.025, smallest_dimension * 0.08)
    modifier.segments = 2


def _box(root, name, size, center, bevel=True):
    bpy.ops.mesh.primitive_cube_add(size=1, location=center)
    obj = bpy.context.object
    obj.name = f"{root.name}__{name}"
    obj.scale = tuple(value / 2 for value in size)
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    _move_to_root_collection(obj, root)
    if bevel:
        _bevel(obj, min(size))
    return obj


def _cylinder(root, name, radius, depth, center, vertices=16, bevel=True):
    bpy.ops.mesh.primitive_cylinder_add(vertices=vertices, radius=radius, depth=depth, location=center)
    obj = bpy.context.object
    obj.name = f"{root.name}__{name}"
    _move_to_root_collection(obj, root)
    if bevel:
        _bevel(obj, min(radius * 2, depth))
    return obj


def _build_bed(root, dimensions):
    width, height, depth = dimensions
    _box(root, "frame", (width, depth, height * 0.22), (0, 0, height * 0.11))
    _box(root, "mattress", (width * 0.94, depth * 0.82, height * 0.32), (0, -depth * 0.06, height * 0.38))
    _box(root, "headboard", (width, depth * 0.08, height), (0, depth * 0.46, height * 0.5))
    _box(root, "pillow-left", (width * 0.38, depth * 0.24, height * 0.12), (-width * 0.23, depth * 0.22, height * 0.59))
    _box(root, "pillow-right", (width * 0.38, depth * 0.24, height * 0.12), (width * 0.23, depth * 0.22, height * 0.59))


def _build_wardrobe(root, dimensions):
    width, height, depth = dimensions
    _box(root, "body", (width, depth, height), (0, 0, height / 2))
    panel_depth = max(0.025, depth * 0.025)
    for side in (-1, 1):
        _box(root, f"door-{side}", (width * 0.47, panel_depth, height * 0.94), (side * width * 0.245, -depth * 0.51, height * 0.5))
        _cylinder(root, f"handle-{side}", width * 0.012, height * 0.18, (side * width * 0.06, -depth * 0.55, height * 0.5), vertices=12)


def _build_sofa(root, dimensions):
    width, height, depth = dimensions
    _box(root, "base", (width, depth * 0.88, height * 0.18), (0, 0, height * 0.15))
    seat_width = width * 0.27
    for index in (-1, 0, 1):
        _box(root, f"seat-{index}", (seat_width, depth * 0.68, height * 0.2), (index * width * 0.29, -depth * 0.05, height * 0.32))
        _box(root, f"back-cushion-{index}", (seat_width, depth * 0.16, height * 0.48), (index * width * 0.29, depth * 0.35, height * 0.62))
    for side in (-1, 1):
        _box(root, f"arm-{side}", (width * 0.07, depth * 0.86, height * 0.48), (side * width * 0.465, 0, height * 0.4))


def _build_table(root, dimensions):
    width, height, depth = dimensions
    top_height = max(0.04, height * 0.1)
    _box(root, "top", (width, depth, top_height), (0, 0, height - top_height / 2))
    leg_radius = min(width, depth) * 0.035
    for x in (-width * 0.4, width * 0.4):
        for y in (-depth * 0.35, depth * 0.35):
            _cylinder(root, f"leg-{x}-{y}", leg_radius, height - top_height, (x, y, (height - top_height) / 2), vertices=12)


def _build_cabinet(root, dimensions):
    width, height, depth = dimensions
    _box(root, "body", (width, depth, height * 0.9), (0, 0, height * 0.45))
    _box(root, "counter", (width * 1.03, depth * 1.03, height * 0.1), (0, 0, height * 0.95))
    panel_depth = max(0.02, depth * 0.025)
    for side in (-1, 1):
        _box(root, f"front-{side}", (width * 0.47, panel_depth, height * 0.76), (side * width * 0.245, -depth * 0.51, height * 0.45))


def _build_chair(root, dimensions):
    width, height, depth = dimensions
    seat_height = height * 0.48
    _box(root, "seat", (width, depth, height * 0.08), (0, 0, seat_height))
    _box(root, "back", (width, depth * 0.1, height * 0.48), (0, depth * 0.45, height * 0.74))
    leg_radius = min(width, depth) * 0.035
    for x in (-width * 0.4, width * 0.4):
        for y in (-depth * 0.38, depth * 0.38):
            _cylinder(root, f"leg-{x}-{y}", leg_radius, seat_height, (x, y, seat_height / 2), vertices=12)


def _build_sink(root, dimensions):
    width, height, depth = dimensions
    rim = max(0.025, min(width, depth) * 0.08)
    _box(root, "basin", (width * 0.82, depth * 0.75, height * 0.5), (0, 0, height * 0.35))
    _box(root, "rim-front", (width, rim, height * 0.18), (0, -depth * 0.46, height * 0.88))
    _box(root, "rim-back", (width, rim, height * 0.18), (0, depth * 0.46, height * 0.88))
    _box(root, "rim-left", (rim, depth * 0.84, height * 0.18), (-width * 0.46, 0, height * 0.88))
    _box(root, "rim-right", (rim, depth * 0.84, height * 0.18), (width * 0.46, 0, height * 0.88))
    _cylinder(root, "faucet", rim * 0.4, height * 0.65, (0, depth * 0.35, height * 1.25), vertices=12)


def _build_toilet(root, dimensions):
    width, height, depth = dimensions
    _cylinder(root, "bowl", width * 0.46, height * 0.32, (0, -depth * 0.12, height * 0.25), vertices=16)
    _cylinder(root, "seat", width * 0.48, height * 0.08, (0, -depth * 0.12, height * 0.45), vertices=16)
    _box(root, "tank", (width * 0.88, depth * 0.3, height * 0.58), (0, depth * 0.34, height * 0.58))


def _build_vanity(root, dimensions):
    width, height, depth = dimensions
    cabinet_height = height * 0.45
    _box(root, "cabinet", (width, depth, cabinet_height), (0, 0, cabinet_height / 2))
    _box(root, "basin", (width * 0.82, depth * 0.78, height * 0.08), (0, -depth * 0.02, cabinet_height + height * 0.04))
    _box(root, "mirror", (width * 0.78, depth * 0.04, height * 0.43), (0, depth * 0.46, height * 0.76))


def _build_round_table(root, dimensions):
    width, height, depth = dimensions
    radius = min(width, depth) / 2
    top_height = max(0.04, height * 0.08)
    _cylinder(root, "top", radius, top_height, (0, 0, height - top_height / 2), vertices=20)
    _cylinder(root, "pedestal", radius * 0.12, height - top_height, (0, 0, (height - top_height) / 2), vertices=12)
    _cylinder(root, "foot", radius * 0.48, top_height, (0, 0, top_height / 2), vertices=16)


BUILDERS = {
    "bed": _build_bed,
    "wardrobe": _build_wardrobe,
    "sofa": _build_sofa,
    "table": _build_table,
    "cabinet": _build_cabinet,
    "chair": _build_chair,
    "sink": _build_sink,
    "toilet": _build_toilet,
    "vanity": _build_vanity,
    "round-table": _build_round_table,
}


def _dimensions(item, catalog_entry):
    values = dict(catalog_entry["dimensions"])
    values.update(item.get("dimensions") or {})
    dimensions = tuple(float(values[axis]) for axis in ("x", "y", "z"))
    if any(value <= 0 for value in dimensions):
        raise ValueError("furniture dimensions must be positive")
    return dimensions


def _transform(root, item):
    position = item.get("position") or {"x": 0, "y": 0, "z": 0}
    root.location = to_blender_position((float(position["x"]), float(position["y"]), float(position["z"])))
    root.rotation_euler.z = math.radians(float(item.get("rotationY", 0)))

    scale = item.get("scale") or {"x": 1, "y": 1, "z": 1}
    root.scale = (float(scale["x"]), float(scale["z"]), float(scale["y"]))


def build_furniture(item, catalog):
    catalog_id = item.get("catalogId")
    try:
        catalog_entry = catalog[catalog_id]
    except (KeyError, TypeError) as error:
        raise ValueError(f"unknown furniture catalogId: {catalog_id}") from error

    root = create_entity_object("furniture", item, "Furniture")
    root["catalogId"] = catalog_id
    if item.get("materialId") is not None:
        root["materialId"] = item["materialId"]

    builder_name = catalog_entry["builder"]
    try:
        builder = BUILDERS[builder_name]
    except KeyError as error:
        raise ValueError(f"unknown furniture builder: {builder_name}") from error
    builder(root, _dimensions(item, catalog_entry))
    _transform(root, item)
    return root


__all__ = ["build_furniture"]
