from scene_builder import create_entity_object

from .walls import (
    _create_box_mesh,
    _validate_openings,
    _validate_wall,
)


def _place_opening_root(root, wall, offset, bottom):
    start, direction, _, angle, _, _ = _validate_wall(wall)
    root.location = start + direction * offset
    root.location.z = bottom
    root.rotation_euler[2] = angle


def _add_child_box(root, name, length, depth, height, local_x, local_z, collection_name):
    child = _create_box_mesh(name, length, depth, height, collection_name)
    child.parent = root
    child.location = (local_x, 0.0, local_z)
    return child


def build_door(door, wall):
    opening = _validate_openings(wall, [door])[0]
    thickness = _validate_wall(wall)[4]
    width = opening["width"]
    height = opening["height"]
    frame_width = min(0.08, width / 4.0, height / 4.0)
    frame_depth = thickness * 0.9
    panel_depth = thickness * 0.35

    root = create_entity_object("door", door, "Doors")
    _place_opening_root(root, wall, opening["offset"], 0.0)
    base_name = root.name
    _add_child_box(
        root,
        f"{base_name}__frame-left",
        frame_width,
        frame_depth,
        height,
        frame_width / 2.0,
        0.0,
        "Doors",
    )
    _add_child_box(
        root,
        f"{base_name}__frame-right",
        frame_width,
        frame_depth,
        height,
        width - frame_width / 2.0,
        0.0,
        "Doors",
    )
    _add_child_box(
        root,
        f"{base_name}__frame-top",
        width - 2.0 * frame_width,
        frame_depth,
        frame_width,
        width / 2.0,
        height - frame_width,
        "Doors",
    )
    _add_child_box(
        root,
        f"{base_name}__panel",
        width - 2.0 * frame_width,
        panel_depth,
        height - frame_width,
        width / 2.0,
        0.0,
        "Doors",
    )
    handle_x = width * (0.8 if door["hinge"] == "left" else 0.2)
    handle_size = min(0.05, width / 8.0, height / 8.0)
    _add_child_box(
        root,
        f"{base_name}__handle",
        handle_size,
        thickness,
        handle_size,
        handle_x,
        height * 0.5,
        "Doors",
    )
    return root


def build_window(window, wall):
    opening = _validate_openings(wall, [window])[0]
    thickness = _validate_wall(wall)[4]
    width = opening["width"]
    height = opening["height"]
    rail_width = min(0.06, width / 4.0, height / 4.0)
    frame_depth = thickness * 0.9
    glass_depth = min(0.02, thickness * 0.2)

    root = create_entity_object("window", window, "Windows")
    _place_opening_root(root, wall, opening["offset"], opening["bottom"])
    base_name = root.name
    _add_child_box(
        root,
        f"{base_name}__frame-left",
        rail_width,
        frame_depth,
        height,
        rail_width / 2.0,
        0.0,
        "Windows",
    )
    _add_child_box(
        root,
        f"{base_name}__frame-right",
        rail_width,
        frame_depth,
        height,
        width - rail_width / 2.0,
        0.0,
        "Windows",
    )
    _add_child_box(
        root,
        f"{base_name}__frame-bottom",
        width - 2.0 * rail_width,
        frame_depth,
        rail_width,
        width / 2.0,
        0.0,
        "Windows",
    )
    _add_child_box(
        root,
        f"{base_name}__frame-top",
        width - 2.0 * rail_width,
        frame_depth,
        rail_width,
        width / 2.0,
        height - rail_width,
        "Windows",
    )
    _add_child_box(
        root,
        f"{base_name}__glass",
        width - 2.0 * rail_width,
        glass_depth,
        height - 2.0 * rail_width,
        width / 2.0,
        rail_width,
        "Windows",
    )
    return root
