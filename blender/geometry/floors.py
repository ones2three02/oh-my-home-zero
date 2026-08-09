import bmesh
import bpy

from coordinates import to_blender_position
from scene_builder import ensure_collections


_EPSILON = 1e-9


def build_floor(room, material):
    polygon = room["polygon"]
    unique_points = {(float(point["x"]), float(point["z"])) for point in polygon}
    if len(unique_points) < 3:
        raise ValueError("floor polygon requires at least three unique points")
    if material is None:
        raise ValueError("floor material is required")

    vertices = [
        to_blender_position((float(point["x"]), 0.0, float(point["z"])))
        for point in polygon
    ]
    signed_area_twice = sum(
        current[0] * following[1] - following[0] * current[1]
        for current, following in zip(vertices, vertices[1:] + vertices[:1])
    )
    if abs(signed_area_twice) <= _EPSILON:
        raise ValueError("floor polygon must have positive area")
    if signed_area_twice < 0:
        vertices.reverse()

    mesh = bpy.data.meshes.new(f"floor__{room['id']}__mesh")
    mesh.from_pydata(vertices, [], [list(range(len(vertices)))])

    editable_mesh = bmesh.new()
    editable_mesh.from_mesh(mesh)
    bmesh.ops.triangulate(editable_mesh, faces=list(editable_mesh.faces))
    editable_mesh.to_mesh(mesh)
    editable_mesh.free()
    mesh.materials.append(material)
    mesh.update()

    floor = bpy.data.objects.new(f"floor__{room['id']}", mesh)
    ensure_collections()["Rooms"].objects.link(floor)
    floor["entityId"] = room["id"]
    floor["entityType"] = "room"
    if room.get("name") is not None:
        floor["displayName"] = room["name"]
    return floor
