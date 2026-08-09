import math

import bpy

from coordinates import from_blender_position
from scene_builder import HOUSE_ROOT_NAME


MAX_TRIANGLES = 150_000


def _visible_mesh_objects():
    house_root = bpy.data.collections.get(HOUSE_ROOT_NAME)
    if house_root is None:
        raise ValueError("HouseRoot collection does not exist")
    return [
        object_
        for object_ in house_root.all_objects
        if object_.type == "MESH"
        and not object_.hide_get()
        and not object_.hide_viewport
        and not object_.hide_render
    ]


def validate_scene():
    bpy.context.view_layer.update()
    mesh_objects = _visible_mesh_objects()
    if not mesh_objects:
        raise ValueError("HouseRoot must contain at least one visible mesh")

    names = [object_.name for object_ in bpy.data.objects]
    if len(names) != len(set(names)):
        raise ValueError("scene object names must be unique")

    depsgraph = bpy.context.evaluated_depsgraph_get()
    triangle_count = 0
    world_points = []
    assigned_materials = set()
    for object_ in mesh_objects:
        if not object_.material_slots:
            raise ValueError(f"mesh {object_.name} has no material")
        for slot in object_.material_slots:
            if slot.material is not None:
                assigned_materials.add(slot.material.name)
        if not any(slot.material is not None for slot in object_.material_slots):
            raise ValueError(f"mesh {object_.name} has no assigned material")

        evaluated = object_.evaluated_get(depsgraph)
        mesh = evaluated.to_mesh()
        try:
            if not mesh.vertices or not mesh.polygons:
                raise ValueError(f"mesh {object_.name} is empty")
            mesh.calc_loop_triangles()
            triangle_count += len(mesh.loop_triangles)
            for polygon in mesh.polygons:
                if not all(math.isfinite(value) for value in polygon.normal) or polygon.normal.length == 0:
                    raise ValueError(f"mesh {object_.name} has an invalid normal")
            world_points.extend(evaluated.matrix_world @ vertex.co for vertex in mesh.vertices)
        finally:
            evaluated.to_mesh_clear()

    if triangle_count > MAX_TRIANGLES:
        raise ValueError(f"scene exceeds {MAX_TRIANGLES} triangles")

    external_points = [from_blender_position(point) for point in world_points]
    lower = tuple(min(point[axis] for point in external_points) for axis in range(3))
    upper = tuple(max(point[axis] for point in external_points) for axis in range(3))
    return {
        "stats": {
            "meshCount": len(mesh_objects),
            "materialCount": len(assigned_materials),
            "triangleCount": triangle_count,
        },
        "bounds": {
            "min": {"x": lower[0], "y": lower[1], "z": lower[2]},
            "max": {"x": upper[0], "y": upper[1], "z": upper[2]},
        },
    }
