import hashlib
import json
from pathlib import Path
import struct
import subprocess
import tempfile
import unittest

import bpy


PROJECT_ROOT = Path(__file__).resolve().parents[2]
FIXTURE_PATH = Path(__file__).resolve().parent / "fixtures" / "single-room.json"
OMITTED_MATERIALS_FIXTURE_PATH = (
    Path(__file__).resolve().parent / "fixtures" / "single-room-omitted-materials.json"
)


def run_blender_build(input_path, output_path, build_id):
    return subprocess.run(
        [
            bpy.app.binary_path,
            "--factory-startup",
            "--background",
            "--python",
            str(PROJECT_ROOT / "blender" / "build_house.py"),
            "--",
            "--input",
            str(input_path),
            "--output",
            str(output_path),
            "--build-id",
            build_id,
        ],
        cwd=PROJECT_ROOT,
        capture_output=True,
        text=True,
        timeout=120,
    )


def read_glb_json(path):
    glb = path.read_bytes()
    if glb[:4] != b"glTF" or struct.unpack("<I", glb[4:8])[0] != 2:
        raise AssertionError("fixture artifact is not GLB2")
    json_length, chunk_type = struct.unpack("<II", glb[12:20])
    if chunk_type != 0x4E4F534A:
        raise AssertionError("first GLB chunk is not JSON")
    return json.loads(glb[20 : 20 + json_length].decode("utf-8").rstrip(" \x00"))


def material_names_for_node(gltf, node):
    mesh = gltf["meshes"][node["mesh"]]
    return {
        gltf["materials"][primitive["material"]]["name"]
        for primitive in mesh["primitives"]
    }


def mesh_descendants(gltf, root):
    result = []
    pending = list(root.get("children", []))
    while pending:
        node = gltf["nodes"][pending.pop()]
        if "mesh" in node:
            result.append(node)
        pending.extend(node.get("children", []))
    return result


def single_room_house():
    fixture = json.loads(FIXTURE_PATH.read_text(encoding="utf-8"))
    window = dict(fixture["window"])
    window.pop("roomId", None)
    window["wallId"] = "wall-north"
    window["offset"] = 1.2
    door = dict(fixture["door"])
    door.pop("roomId", None)
    return {
        "schemaVersion": "1.0.0",
        "project": {"id": "single-room", "name": "Single Room", "expectedArea": 16},
        "units": "meters",
        "coordinateSystem": "Y_UP_RIGHT_HANDED",
        "defaults": {"wallHeight": 2.8, "wallThickness": 0.2, "doorHeight": 2.1},
        "materials": [
            {
                "id": "floor-test",
                "name": "Floor",
                "baseColor": "#C8A878",
                "roughness": 0.55,
                "metalness": 0,
                "opacity": 1,
                "transmission": 0,
            },
            {
                "id": "wall-test",
                "name": "Wall",
                "baseColor": "#F2F0EA",
                "roughness": 0.75,
                "metalness": 0,
                "opacity": 1,
                "transmission": 0,
            },
            {
                "id": "door-test",
                "name": "Door",
                "baseColor": "#805A3B",
                "roughness": 0.5,
                "metalness": 0,
                "opacity": 1,
                "transmission": 0,
            },
            {
                "id": "glass-test",
                "name": "Glass",
                "baseColor": "#B8DCE8",
                "roughness": 0.08,
                "metalness": 0,
                "opacity": 0.35,
                "transmission": 0.8,
            },
        ],
        "rooms": [fixture["room"]],
        "walls": [
            {**fixture["wall"], "materialId": "wall-test"},
            {
                "id": "wall-north",
                "start": {"x": 4.0, "z": 4.0},
                "end": {"x": 0.0, "z": 4.0},
                "thickness": 0.2,
                "height": 2.8,
                "exterior": False,
                "materialId": "wall-test",
            },
        ],
        "doors": [{**door, "materialId": "door-test"}],
        "windows": [window],
        "furniture": [],
    }


class BuildPipelineTests(unittest.TestCase):
    def test_single_room_build_produces_valid_artifact_set(self):
        with tempfile.TemporaryDirectory() as temporary_directory:
            temporary = Path(temporary_directory)
            input_path = temporary / "house.json"
            output_path = temporary / "output"
            input_path.write_text(json.dumps(single_room_house()), encoding="utf-8")

            result = run_blender_build(input_path, output_path, "pipeline-test")

            self.assertEqual(result.returncode, 0, result.stdout + result.stderr)
            glb_path = output_path / "house.glb"
            preview_path = output_path / "preview.png"
            manifest_path = output_path / "manifest.json"
            self.assertTrue(glb_path.is_file())
            self.assertTrue(preview_path.is_file())
            self.assertTrue((output_path / "blender.log").is_file())

            glb = glb_path.read_bytes()
            self.assertEqual(glb[:4], b"glTF")
            self.assertEqual(struct.unpack("<I", glb[4:8])[0], 2)
            self.assertEqual(struct.unpack("<I", glb[8:12])[0], len(glb))

            png = preview_path.read_bytes()
            self.assertEqual(png[:8], b"\x89PNG\r\n\x1a\n")
            self.assertEqual(struct.unpack(">II", png[16:24]), (1280, 720))

            manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
            self.assertEqual(manifest["status"], "success")
            self.assertEqual(manifest["projectId"], "single-room")
            self.assertEqual(manifest["buildId"], "pipeline-test")
            self.assertGreater(manifest["stats"]["meshCount"], 0)
            self.assertGreater(manifest["stats"]["materialCount"], 0)
            self.assertLessEqual(manifest["stats"]["triangleCount"], 150000)
            self.assertEqual(manifest["hashes"]["house.glb"], hashlib.sha256(glb).hexdigest())
            self.assertEqual(manifest["hashes"]["preview.png"], hashlib.sha256(png).hexdigest())

            validation = subprocess.run(
                [
                    "node",
                    str(PROJECT_ROOT / "scripts" / "validate-glb.mjs"),
                    str(glb_path),
                    str(manifest_path),
                ],
                cwd=PROJECT_ROOT,
                capture_output=True,
                text=True,
                timeout=30,
            )
            self.assertEqual(validation.returncode, 0, validation.stdout + validation.stderr)

    def test_malformed_input_fails_with_structured_stderr_and_no_success_manifest(self):
        with tempfile.TemporaryDirectory() as temporary_directory:
            temporary = Path(temporary_directory)
            input_path = temporary / "house.json"
            output_path = temporary / "output"
            output_path.mkdir()
            (output_path / "manifest.json").write_text('{"status":"success"}', encoding="utf-8")
            input_path.write_text('{"schemaVersion":"1.0.0"}', encoding="utf-8")

            result = run_blender_build(input_path, output_path, "invalid-test")

            self.assertNotEqual(result.returncode, 0)
            structured_lines = [line for line in result.stderr.splitlines() if line.startswith("{")]
            self.assertTrue(structured_lines, result.stderr)
            failure = json.loads(structured_lines[-1])
            self.assertEqual(failure["ok"], False)
            self.assertEqual(failure["code"], "BUILD_FAILED")
            self.assertEqual(failure["buildId"], "invalid-test")
            self.assertFalse((output_path / "manifest.json").exists())

    def test_output_file_failure_still_emits_structured_stderr_without_traceback(self):
        with tempfile.TemporaryDirectory() as temporary_directory:
            temporary = Path(temporary_directory)
            input_path = temporary / "house.json"
            output_path = temporary / "occupied-output"
            input_path.write_text(json.dumps(single_room_house()), encoding="utf-8")
            output_path.write_text("occupied-output", encoding="utf-8")

            result = run_blender_build(input_path, output_path, "output-file-test")

            self.assertNotEqual(result.returncode, 0)
            self.assertNotIn("Traceback", result.stderr)
            structured_lines = [line for line in result.stderr.splitlines() if line.startswith("{")]
            self.assertEqual(len(structured_lines), 1, result.stderr)
            failure = json.loads(structured_lines[0])
            self.assertEqual(failure["code"], "BUILD_FAILED")
            self.assertEqual(failure["buildId"], "output-file-test")
            self.assertEqual(output_path.read_text(encoding="utf-8"), "occupied-output")

    def test_glb_scene_has_house_root_and_preserves_entity_extras(self):
        with tempfile.TemporaryDirectory() as temporary_directory:
            temporary = Path(temporary_directory)
            input_path = temporary / "house.json"
            output_path = temporary / "output"
            input_path.write_text(json.dumps(single_room_house()), encoding="utf-8")

            result = run_blender_build(input_path, output_path, "house-root-test")
            self.assertEqual(result.returncode, 0, result.stdout + result.stderr)
            gltf = read_glb_json(output_path / "house.glb")

            roots = [
                (index, node)
                for index, node in enumerate(gltf["nodes"])
                if node.get("name") == "HouseRoot"
            ]
            self.assertEqual(len(roots), 1)
            root_index, root = roots[0]
            scene = gltf["scenes"][gltf.get("scene", 0)]
            self.assertIn(root_index, scene["nodes"])
            self.assertGreater(len(root.get("children", [])), 0)
            self.assertNotIn("KHR_lights_punctual", gltf.get("extensionsUsed", []))
            self.assertFalse(
                any(node.get("name", "").startswith("Preview") for node in gltf["nodes"])
            )
            entity_ids = {
                node.get("extras", {}).get("entityId")
                for node in gltf["nodes"]
            }
            self.assertTrue({"room-main", "door-main", "window-main"}.issubset(entity_ids))

    def test_window_frame_uses_wall_material_and_pane_uses_glass(self):
        with tempfile.TemporaryDirectory() as temporary_directory:
            temporary = Path(temporary_directory)
            input_path = temporary / "house.json"
            output_path = temporary / "output"
            input_path.write_text(json.dumps(single_room_house()), encoding="utf-8")

            result = run_blender_build(input_path, output_path, "window-material-test")
            self.assertEqual(result.returncode, 0, result.stdout + result.stderr)
            gltf = read_glb_json(output_path / "house.glb")
            nodes = {node.get("name"): node for node in gltf["nodes"]}

            for suffix in ("frame-left", "frame-right", "frame-bottom", "frame-top"):
                node = nodes[f"window__window-main__{suffix}"]
                self.assertEqual(material_names_for_node(gltf, node), {"material__wall-test"})
            glass = nodes["window__window-main__glass"]
            self.assertEqual(material_names_for_node(gltf, glass), {"material__glass-test"})

    def test_door_without_material_uses_opaque_fallback_when_wall_is_transparent(self):
        with tempfile.TemporaryDirectory() as temporary_directory:
            temporary = Path(temporary_directory)
            input_path = temporary / "house.json"
            output_path = temporary / "output"
            house = single_room_house()
            house["walls"][0]["materialId"] = "glass-test"
            house["doors"][0].pop("materialId")
            input_path.write_text(json.dumps(house), encoding="utf-8")

            result = run_blender_build(input_path, output_path, "opaque-door-fallback-test")
            self.assertEqual(result.returncode, 0, result.stdout + result.stderr)
            gltf = read_glb_json(output_path / "house.glb")
            nodes = {node.get("name"): node for node in gltf["nodes"]}

            for suffix in ("frame-left", "frame-right", "frame-top", "panel"):
                node = nodes[f"door__door-main__{suffix}"]
                self.assertEqual(
                    material_names_for_node(gltf, node),
                    {"material__oh-my-home-default-opaque"},
                )
            fallback = next(
                material
                for material in gltf["materials"]
                if material["name"] == "material__oh-my-home-default-opaque"
            )
            self.assertEqual(fallback.get("alphaMode", "OPAQUE"), "OPAQUE")
            self.assertEqual(
                fallback["pbrMetallicRoughness"].get("baseColorFactor", [1, 1, 1, 1])[3],
                1,
            )
            self.assertEqual(
                fallback.get("extensions", {})
                .get("KHR_materials_transmission", {})
                .get("transmissionFactor", 0),
                0,
            )

    def test_schema_valid_missing_material_references_use_deterministic_fallbacks(self):
        with tempfile.TemporaryDirectory() as temporary_directory:
            temporary = Path(temporary_directory)
            input_path = temporary / "house.json"
            output_path = temporary / "output"
            house = json.loads(OMITTED_MATERIALS_FIXTURE_PATH.read_text(encoding="utf-8"))
            input_path.write_text(json.dumps(house), encoding="utf-8")

            result = run_blender_build(input_path, output_path, "fallback-material-test")
            self.assertEqual(result.returncode, 0, result.stdout + result.stderr)
            gltf = read_glb_json(output_path / "house.glb")
            material_names = {material["name"] for material in gltf["materials"]}
            self.assertEqual(
                material_names,
                {
                    "material__floor-test",
                    "material__oh-my-home-default-opaque",
                    "material__oh-my-home-default-glass",
                },
            )
            self.assertTrue(
                all(
                    "material" in primitive
                    for mesh in gltf["meshes"]
                    for primitive in mesh["primitives"]
                )
            )

            nodes = {node.get("name"): node for node in gltf["nodes"]}
            window_frame = nodes["window__window-main__frame-left"]
            window_glass = nodes["window__window-main__glass"]
            self.assertEqual(
                material_names_for_node(gltf, window_frame),
                {"material__oh-my-home-default-opaque"},
            )
            self.assertEqual(
                material_names_for_node(gltf, window_glass),
                {"material__oh-my-home-default-glass"},
            )
            for root_name in ("door__door-main", "furniture__fallback-chair"):
                descendants = mesh_descendants(gltf, nodes[root_name])
                self.assertGreater(len(descendants), 0)
                self.assertEqual(
                    {name for node in descendants for name in material_names_for_node(gltf, node)},
                    {"material__oh-my-home-default-opaque"},
                )


if __name__ == "__main__":
    unittest.main()
