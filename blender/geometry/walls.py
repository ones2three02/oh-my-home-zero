import math

import bpy
from mathutils import Vector

from coordinates import to_blender_position
from scene_builder import ensure_collections


_EPSILON = 1e-9


def _positive_number(value, label):
    number = float(value)
    if not math.isfinite(number) or number <= _EPSILON:
        raise ValueError(f"{label} must be positive")
    return number


def _wall_geometry(wall):
    start = Vector(
        to_blender_position(
            (float(wall["start"]["x"]), 0.0, float(wall["start"]["z"]))
        )
    )
    end = Vector(
        to_blender_position(
            (float(wall["end"]["x"]), 0.0, float(wall["end"]["z"]))
        )
    )
    wall_vector = end - start
    length = wall_vector.length
    if not math.isfinite(length) or length <= _EPSILON:
        raise ValueError("wall length must be positive")
    direction = wall_vector.normalized()
    angle = math.atan2(direction.y, direction.x)
    return start, direction, length, angle


def _validate_wall(wall):
    start, direction, length, angle = _wall_geometry(wall)
    thickness = _positive_number(wall["thickness"], "wall thickness")
    height = _positive_number(wall["height"], "wall height")
    return start, direction, length, angle, thickness, height


def _validate_openings(wall, openings):
    _, _, wall_length, _, _, wall_height = _validate_wall(wall)
    normalized = []
    for opening in openings:
        if opening.get("wallId") != wall["id"]:
            raise ValueError(f"opening {opening['id']} belongs to a different wall")
        offset = float(opening["offset"])
        if not math.isfinite(offset) or offset < 0:
            raise ValueError(f"opening {opening['id']} offset must be non-negative")
        width = _positive_number(opening["width"], f"opening {opening['id']} width")
        height = _positive_number(opening["height"], f"opening {opening['id']} height")
        bottom = float(opening.get("sillHeight", 0.0))
        if not math.isfinite(bottom) or bottom < 0:
            raise ValueError(f"opening {opening['id']} sill height must be non-negative")
        end = offset + width
        top = bottom + height
        if end > wall_length + _EPSILON:
            raise ValueError(f"opening {opening['id']} exceeds wall length")
        if top > wall_height + _EPSILON:
            raise ValueError(f"opening {opening['id']} exceeds wall height")
        normalized.append(
            {
                "entity": opening,
                "offset": offset,
                "width": width,
                "end": end,
                "bottom": bottom,
                "height": height,
                "top": top,
            }
        )

    normalized.sort(key=lambda item: item["offset"])
    for previous, current in zip(normalized, normalized[1:]):
        if current["offset"] < previous["end"] - _EPSILON:
            raise ValueError(
                f"openings {previous['entity']['id']} and {current['entity']['id']} overlap"
            )
    return normalized


def _create_box_mesh(name, length, depth, height, collection_name):
    length = _positive_number(length, f"{name} length")
    depth = _positive_number(depth, f"{name} depth")
    height = _positive_number(height, f"{name} height")
    half_length = length / 2.0
    half_depth = depth / 2.0
    vertices = [
        (-half_length, -half_depth, 0.0),
        (half_length, -half_depth, 0.0),
        (half_length, half_depth, 0.0),
        (-half_length, half_depth, 0.0),
        (-half_length, -half_depth, height),
        (half_length, -half_depth, height),
        (half_length, half_depth, height),
        (-half_length, half_depth, height),
    ]
    faces = [
        (0, 3, 2, 1),
        (4, 5, 6, 7),
        (0, 1, 5, 4),
        (1, 2, 6, 5),
        (2, 3, 7, 6),
        (3, 0, 4, 7),
    ]
    mesh = bpy.data.meshes.new(f"{name}__mesh")
    mesh.from_pydata(vertices, [], faces)
    mesh.update()
    object_ = bpy.data.objects.new(name, mesh)
    ensure_collections()[collection_name].objects.link(object_)
    return object_


def _place_wall_piece(object_, start, direction, angle, local_start, length, bottom):
    object_.location = start + direction * (local_start + length / 2.0)
    object_.location.z = bottom
    object_.rotation_euler[2] = angle


def _tag_wall_piece(object_, wall):
    object_["entityId"] = wall["id"]
    object_["entityType"] = "wall"


def build_wall_segments(wall, openings):
    start, direction, wall_length, angle, thickness, wall_height = _validate_wall(wall)
    normalized_openings = _validate_openings(wall, openings)
    pieces = []

    def add_piece(name, local_start, length, bottom, height):
        piece = _create_box_mesh(name, length, thickness, height, "Walls")
        _place_wall_piece(piece, start, direction, angle, local_start, length, bottom)
        _tag_wall_piece(piece, wall)
        pieces.append(piece)

    if not normalized_openings:
        add_piece(f"wall__{wall['id']}", 0.0, wall_length, 0.0, wall_height)
        return pieces

    previous_end = 0.0
    previous_id = None
    for index, opening in enumerate(normalized_openings):
        if opening["offset"] > previous_end + _EPSILON:
            if index == 0:
                side_name = f"wall__{wall['id']}__left"
            else:
                side_name = (
                    f"wall__{wall['id']}__between__{previous_id}__{opening['entity']['id']}"
                )
            add_piece(
                side_name,
                previous_end,
                opening["offset"] - previous_end,
                0.0,
                wall_height,
            )

        opening_id = opening["entity"]["id"]
        if opening["bottom"] > _EPSILON:
            add_piece(
                f"wall__{wall['id']}__sill__{opening_id}",
                opening["offset"],
                opening["width"],
                0.0,
                opening["bottom"],
            )
        header_height = wall_height - opening["top"]
        if header_height > _EPSILON:
            add_piece(
                f"wall__{wall['id']}__header__{opening_id}",
                opening["offset"],
                opening["width"],
                opening["top"],
                header_height,
            )
        previous_end = opening["end"]
        previous_id = opening_id

    if wall_length > previous_end + _EPSILON:
        add_piece(
            f"wall__{wall['id']}__right",
            previous_end,
            wall_length - previous_end,
            0.0,
            wall_height,
        )
    return pieces
