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


def single_room_house():
    fixture = json.loads(FIXTURE_PATH.read_text(encoding="utf-8"))
    window = dict(fixture["window"])
    window["wallId"] = "wall-north"
    window["offset"] = 1.2
    return {
        "schemaVersion": "1.0.0",
        "project": {"id": "single-room", "name": "Single Room", "expectedArea": 16},
        "units": "meters",
        "coordinateSystem": "Y_UP_RIGHT_HANDED",
        "defaults": {"wallHeight": 2.8, "wallThickness": 0.2, "doorHeight": 2.1},
        "materials": [
            {"id": "floor-test", "name": "Floor", "baseColor": "#C8A878", "roughness": 0.55, "metalness": 0, "opacity": 1, "transmission": 0},
            {"id": "wall-test", "name": "Wall", "baseColor": "#F2F0EA", "roughness": 0.75, "metalness": 0, "opacity": 1, "transmission": 0},
            {"id": "door-test", "name": "Door", "baseColor": "#805A3B", "roughness": 0.5, "metalness": 0, "opacity": 1, "transmission": 0},
            {"id": "glass-test", "name": "Glass", "baseColor": "#B8DCE8", "roughness": 0.08, "metalness": 0, "opacity": 0.35, "transmission": 0.8},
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
        "doors": [{**fixture["door"], "materialId": "door-test"}],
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

            result = subprocess.run(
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
                    "pipeline-test",
                ],
                cwd=PROJECT_ROOT,
                capture_output=True,
                text=True,
                timeout=120,
            )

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

            result = subprocess.run(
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
                    "invalid-test",
                ],
                cwd=PROJECT_ROOT,
                capture_output=True,
                text=True,
                timeout=30,
            )

            self.assertNotEqual(result.returncode, 0)
            structured_lines = [line for line in result.stderr.splitlines() if line.startswith("{")]
            self.assertTrue(structured_lines, result.stderr)
            failure = json.loads(structured_lines[-1])
            self.assertEqual(failure["ok"], False)
            self.assertEqual(failure["code"], "BUILD_FAILED")
            self.assertEqual(failure["buildId"], "invalid-test")
            self.assertFalse((output_path / "manifest.json").exists())


if __name__ == "__main__":
    unittest.main()
