import json
from pathlib import Path
import unittest

import bpy

from geometry.floors import build_floor
from geometry.openings import build_door, build_window
from geometry.walls import build_wall_segments
from scene_builder import reset_scene


FIXTURE_PATH = Path(__file__).resolve().parent / "fixtures" / "single-room.json"


def mesh_span(object_, axis):
    coordinates = [getattr(vertex.co, axis) for vertex in object_.data.vertices]
    return max(coordinates) - min(coordinates)


class ArchitectureGeometryTests(unittest.TestCase):
    def setUp(self):
        reset_scene()
        self.fixture = json.loads(FIXTURE_PATH.read_text(encoding="utf-8"))

    def test_floor_mesh_has_expected_area_upward_normals_and_one_material(self):
        material = bpy.data.materials.new("floor-test")

        floor = build_floor(self.fixture["room"], material)

        self.assertEqual(floor.name, "floor__room-main")
        self.assertEqual(floor.type, "MESH")
        self.assertEqual(len(floor.data.polygons), 2)
        self.assertAlmostEqual(sum(face.area for face in floor.data.polygons), 16.0, places=6)
        self.assertTrue(all(face.normal.z > 0.999999 for face in floor.data.polygons))
        self.assertEqual(list(floor.data.materials), [material])
        self.assertTrue(all(face.material_index == 0 for face in floor.data.polygons))
        self.assertIn(floor, bpy.data.collections["Rooms"].objects.values())

    def test_floor_rejects_fewer_than_three_unique_polygon_points(self):
        invalid_room = dict(self.fixture["room"])
        invalid_room["polygon"] = [
            {"x": 0.0, "z": 0.0},
            {"x": 4.0, "z": 0.0},
            {"x": 0.0, "z": 0.0},
        ]

        with self.assertRaisesRegex(ValueError, "three unique"):
            build_floor(invalid_room, bpy.data.materials.new("floor-invalid"))

        self.assertEqual(list(bpy.data.collections["Rooms"].objects), [])

    def test_door_splits_wall_into_exact_local_spans_without_booleans(self):
        wall_objects = build_wall_segments(
            self.fixture["wall"],
            [self.fixture["door"]],
        )

        self.assertEqual(
            sorted(obj.name for obj in wall_objects),
            [
                "wall__wall-south__header__door-main",
                "wall__wall-south__left",
                "wall__wall-south__right",
            ],
        )
        objects_by_name = {obj.name: obj for obj in wall_objects}
        self.assertAlmostEqual(mesh_span(objects_by_name["wall__wall-south__left"], "x"), 1.0, places=6)
        self.assertAlmostEqual(mesh_span(objects_by_name["wall__wall-south__right"], "x"), 2.1, places=6)
        self.assertAlmostEqual(
            mesh_span(objects_by_name["wall__wall-south__header__door-main"], "x"),
            0.9,
            places=6,
        )
        self.assertTrue(all(obj.type == "MESH" for obj in wall_objects))
        self.assertTrue(all(len(obj.modifiers) == 0 for obj in wall_objects))
        self.assertTrue(all(mesh_span(obj, axis) > 0 for obj in wall_objects for axis in ("x", "y", "z")))

    def test_window_builds_four_wall_pieces_frame_rails_and_glass(self):
        wall_objects = build_wall_segments(
            self.fixture["wall"],
            [self.fixture["window"]],
        )
        window_root = build_window(self.fixture["window"], self.fixture["wall"])

        self.assertEqual(
            sorted(obj.name for obj in wall_objects),
            [
                "wall__wall-south__header__window-main",
                "wall__wall-south__left",
                "wall__wall-south__right",
                "wall__wall-south__sill__window-main",
            ],
        )
        self.assertEqual(window_root.name, "window__window-main")
        self.assertEqual(window_root["entityId"], "window-main")
        self.assertEqual(window_root["entityType"], "window")
        self.assertEqual(window_root["roomId"], "room-main")
        child_names = {child.name for child in window_root.children}
        self.assertEqual(
            child_names,
            {
                "window__window-main__frame-bottom",
                "window__window-main__frame-left",
                "window__window-main__frame-right",
                "window__window-main__frame-top",
                "window__window-main__glass",
            },
        )
        glass = bpy.data.objects["window__window-main__glass"]
        self.assertEqual(glass.type, "MESH")
        self.assertGreater(len(glass.data.polygons), 0)

    def test_door_root_groups_frame_panel_handle_and_copies_metadata(self):
        door_root = build_door(self.fixture["door"], self.fixture["wall"])

        self.assertEqual(door_root.name, "door__door-main")
        self.assertEqual(door_root["entityId"], "door-main")
        self.assertEqual(door_root["entityType"], "door")
        self.assertEqual(door_root["roomId"], "room-main")
        child_names = {child.name for child in door_root.children}
        self.assertEqual(
            child_names,
            {
                "door__door-main__frame-left",
                "door__door-main__frame-right",
                "door__door-main__frame-top",
                "door__door-main__handle",
                "door__door-main__panel",
            },
        )
        self.assertTrue(all(child.type == "MESH" for child in door_root.children))
        self.assertTrue(
            all(mesh_span(child, axis) > 0 for child in door_root.children for axis in ("x", "y", "z"))
        )

    def test_wall_builder_rejects_overlapping_openings_before_creating_meshes(self):
        overlapping_window = dict(self.fixture["window"])
        overlapping_window["offset"] = 1.5

        with self.assertRaisesRegex(ValueError, "overlap"):
            build_wall_segments(
                self.fixture["wall"],
                [self.fixture["door"], overlapping_window],
            )

        self.assertEqual(list(bpy.data.collections["Walls"].objects), [])


if __name__ == "__main__":
    unittest.main()
