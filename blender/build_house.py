import argparse
from datetime import datetime, timezone
import json
from pathlib import Path
import sys

import bpy


BLENDER_DIRECTORY = Path(__file__).resolve().parent
if str(BLENDER_DIRECTORY) not in sys.path:
    sys.path.insert(0, str(BLENDER_DIRECTORY))

from exporters import export_glb, prepare_preview, render_preview, write_manifest
from furniture import FURNITURE_CATALOG, build_furniture
from geometry import build_door, build_floor, build_wall_segments, build_window
from materials import build_material
from scene_builder import reset_scene
from validation import validate_scene


def _timestamp():
    return datetime.now(timezone.utc).isoformat()


def _arguments(argv):
    parser = argparse.ArgumentParser(description="Build a house artifact set with Blender")
    parser.add_argument("--input", required=True)
    parser.add_argument("--output", required=True)
    parser.add_argument("--build-id", required=True)
    return parser.parse_args(argv)


def _script_arguments():
    try:
        separator = sys.argv.index("--")
    except ValueError:
        return []
    return sys.argv[separator + 1 :]


def _require_document(value):
    if not isinstance(value, dict):
        raise ValueError("house document must be an object")
    if not isinstance(value.get("schemaVersion"), str):
        raise ValueError("schemaVersion is required")
    project = value.get("project")
    if not isinstance(project, dict) or not isinstance(project.get("id"), str) or not project["id"]:
        raise ValueError("project.id is required")
    if value.get("units") != "meters":
        raise ValueError("units must be meters")
    if value.get("coordinateSystem") != "Y_UP_RIGHT_HANDED":
        raise ValueError("coordinateSystem must be Y_UP_RIGHT_HANDED")

    categories = ("materials", "rooms", "walls", "doors", "windows", "furniture")
    seen_ids = set()
    for category in categories:
        entities = value.get(category)
        if not isinstance(entities, list):
            raise ValueError(f"{category} must be an array")
        for entity in entities:
            if not isinstance(entity, dict):
                raise ValueError(f"{category} entries must be objects")
            entity_id = entity.get("id")
            if not isinstance(entity_id, str) or not entity_id:
                raise ValueError(f"{category} entry id is required")
            if entity_id in seen_ids:
                raise ValueError(f"duplicate entity id: {entity_id}")
            seen_ids.add(entity_id)

    material_ids = {material["id"] for material in value["materials"]}
    room_ids = {room["id"] for room in value["rooms"]}
    wall_ids = {wall["id"] for wall in value["walls"]}
    for room in value["rooms"]:
        if room.get("floorMaterialId") not in material_ids:
            raise ValueError(f"room {room['id']} references an unknown floor material")
    for wall in value["walls"]:
        if wall.get("materialId") not in material_ids:
            raise ValueError(f"wall {wall['id']} references an unknown material")
    for door in value["doors"]:
        if door.get("wallId") not in wall_ids:
            raise ValueError(f"door {door['id']} references an unknown wall")
        if door.get("materialId") not in material_ids:
            raise ValueError(f"door {door['id']} references an unknown material")
    for window in value["windows"]:
        if window.get("wallId") not in wall_ids:
            raise ValueError(f"window {window['id']} references an unknown wall")
        if window.get("glassMaterialId") not in material_ids:
            raise ValueError(f"window {window['id']} references an unknown glass material")
    for item in value["furniture"]:
        if item.get("roomId") not in room_ids:
            raise ValueError(f"furniture {item['id']} references an unknown room")
        if item.get("materialId") not in material_ids:
            raise ValueError(f"furniture {item['id']} references an unknown material")
    return value


def _load_house(input_path):
    with Path(input_path).open("r", encoding="utf-8") as source:
        return _require_document(json.load(source))


def _descendant_meshes(root):
    meshes = []
    pending = [root]
    while pending:
        current = pending.pop()
        if current.type == "MESH":
            meshes.append(current)
        pending.extend(current.children)
    return meshes


def _assign_material(objects, material):
    for object_ in objects:
        for mesh in _descendant_meshes(object_):
            mesh.data.materials.clear()
            mesh.data.materials.append(material)


def _build_scene(house):
    reset_scene()
    project_id = house["project"]["id"]
    materials = {}
    for material_config in house["materials"]:
        config = dict(material_config)
        config["projectId"] = project_id
        materials[config["id"]] = build_material(config)

    for room in house["rooms"]:
        build_floor(room, materials[room["floorMaterialId"]])

    walls = {wall["id"]: wall for wall in house["walls"]}
    openings_by_wall = {wall_id: [] for wall_id in walls}
    for opening in [*house["doors"], *house["windows"]]:
        openings_by_wall[opening["wallId"]].append(opening)
    for wall in house["walls"]:
        pieces = build_wall_segments(wall, openings_by_wall[wall["id"]])
        _assign_material(pieces, materials[wall["materialId"]])

    for door in house["doors"]:
        root = build_door(door, walls[door["wallId"]])
        _assign_material([root], materials[door["materialId"]])
    for window in house["windows"]:
        root = build_window(window, walls[window["wallId"]])
        _assign_material([root], materials[window["glassMaterialId"]])
    for item in house["furniture"]:
        root = build_furniture(item, FURNITURE_CATALOG)
        _assign_material([root], materials[item["materialId"]])


def _log(output_directory, event, **details):
    output_directory.mkdir(parents=True, exist_ok=True)
    record = {"timestamp": _timestamp(), "event": event, **details}
    with (output_directory / "blender.log").open("a", encoding="utf-8") as log:
        log.write(json.dumps(record, ensure_ascii=False, sort_keys=True) + "\n")


def build(input_path, output_directory, build_id):
    output_directory = Path(output_directory)
    output_directory.mkdir(parents=True, exist_ok=True)
    (output_directory / "manifest.json").unlink(missing_ok=True)
    started_at = _timestamp()
    _log(output_directory, "build_started", buildId=build_id, blenderVersion=bpy.app.version_string)
    house = _load_house(input_path)
    _build_scene(house)
    prepare_preview()
    summary = validate_scene()
    export_glb(output_directory / "house.glb")
    render_preview(output_directory / "preview.png")
    manifest = write_manifest(output_directory, house, build_id, started_at, summary)
    _log(output_directory, "build_succeeded", buildId=build_id, stats=manifest["stats"])
    return manifest


def main():
    args = None
    try:
        args = _arguments(_script_arguments())
        build(args.input, args.output, args.build_id)
        return 0
    except (Exception, SystemExit) as error:
        build_id = getattr(args, "build_id", None)
        output = getattr(args, "output", None)
        if output is not None:
            output_directory = Path(output)
            output_directory.mkdir(parents=True, exist_ok=True)
            (output_directory / "manifest.json").unlink(missing_ok=True)
            _log(output_directory, "build_failed", buildId=build_id, error=str(error))
        failure = {
            "ok": False,
            "code": "BUILD_FAILED",
            "buildId": build_id,
            "message": str(error),
        }
        sys.stderr.write(json.dumps(failure, ensure_ascii=False, sort_keys=True) + "\n")
        return 1


if __name__ == "__main__":
    sys.exit(main())
