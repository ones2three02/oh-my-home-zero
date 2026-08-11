import json
import math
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


def world_mesh_bounds(objects):
    bpy.context.view_layer.update()
    world_vertices = [
        object_.matrix_world @ vertex.co
        for object_ in objects
        for vertex in object_.data.vertices
    ]
    return (
        min(vertex.x for vertex in world_vertices),
        max(vertex.x for vertex in world_vertices),
        min(vertex.y for vertex in world_vertices),
        max(vertex.y for vertex in world_vertices),
        min(vertex.z for vertex in world_vertices),
        max(vertex.z for vertex in world_vertices),
    )


def bounds_volume(bounds):
    return (
        (bounds[1] - bounds[0])
        * (bounds[3] - bounds[2])
        * (bounds[5] - bounds[4])
    )


def bounds_overlap_volume(first, second):
    return (
        max(0.0, min(first[1], second[1]) - max(first[0], second[0]))
        * max(0.0, min(first[3], second[3]) - max(first[2], second[2]))
        * max(0.0, min(first[5], second[5]) - max(first[4], second[4]))
    )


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

    def test_positive_z_wall_maps_piece_centers_rotation_and_bounds_to_blender_world(self):
        wall = {
            **self.fixture["wall"],
            "id": "wall-z",
            "start": {"x": 1.0, "z": 2.0},
            "end": {"x": 1.0, "z": 6.0},
        }
        door = {
            **self.fixture["door"],
            "id": "door-z",
            "wallId": "wall-z",
        }

        wall_objects = build_wall_segments(wall, [door])
        objects_by_name = {obj.name: obj for obj in wall_objects}
        left = objects_by_name["wall__wall-z__left"]
        header = objects_by_name["wall__wall-z__header__door-z"]
        right = objects_by_name["wall__wall-z__right"]

        for object_ in wall_objects:
            self.assertAlmostEqual(object_.rotation_euler.z, -math.pi / 2.0, places=6)
        for actual, expected in zip(left.location, (1.0, -2.5, 0.0)):
            self.assertAlmostEqual(actual, expected, places=6)
        for actual, expected in zip(header.location, (1.0, -3.45, 2.1)):
            self.assertAlmostEqual(actual, expected, places=6)
        for actual, expected in zip(right.location, (1.0, -4.95, 0.0)):
            self.assertAlmostEqual(actual, expected, places=6)
        for object_, expected_bounds in (
            (left, (0.9, 1.1, -3.0, -2.0, 0.0, 2.8)),
            (header, (0.9, 1.1, -3.9, -3.0, 2.1, 2.8)),
            (right, (0.9, 1.1, -6.0, -3.9, 0.0, 2.8)),
        ):
            for actual, expected in zip(world_mesh_bounds([object_]), expected_bounds):
                self.assertAlmostEqual(actual, expected, places=6)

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

    def test_rotated_wall_places_door_window_roots_and_component_coverage_in_world_space(self):
        wall = {
            **self.fixture["wall"],
            "id": "wall-z",
            "start": {"x": 1.0, "z": 2.0},
            "end": {"x": 1.0, "z": 6.0},
        }
        door = {**self.fixture["door"], "wallId": "wall-z"}
        window = {**self.fixture["window"], "wallId": "wall-z"}

        door_root = build_door(door, wall)
        window_root = build_window(window, wall)

        for actual, expected in zip(door_root.location, (1.0, -3.0, 0.0)):
            self.assertAlmostEqual(actual, expected, places=6)
        self.assertAlmostEqual(door_root.rotation_euler.z, -math.pi / 2.0, places=6)
        for actual, expected in zip(
            world_mesh_bounds(list(door_root.children)),
            (0.9, 1.1, -3.9, -3.0, 0.0, 2.1),
        ):
            self.assertAlmostEqual(actual, expected, places=6)
        panel = bpy.data.objects["door__door-main__panel"]
        for actual, expected in zip(
            world_mesh_bounds([panel]),
            (0.965, 1.035, -3.82, -3.08, 0.0, 2.02),
        ):
            self.assertAlmostEqual(actual, expected, places=6)

        for actual, expected in zip(window_root.location, (1.0, -3.2, 0.9)):
            self.assertAlmostEqual(actual, expected, places=6)
        self.assertAlmostEqual(window_root.rotation_euler.z, -math.pi / 2.0, places=6)
        for actual, expected in zip(
            world_mesh_bounds(list(window_root.children)),
            (0.91, 1.09, -4.8, -3.2, 0.9, 2.1),
        ):
            self.assertAlmostEqual(actual, expected, places=6)
        glass = bpy.data.objects["window__window-main__glass"]
        for actual, expected in zip(
            world_mesh_bounds([glass]),
            (0.99, 1.01, -4.74, -3.26, 0.96, 2.04),
        ):
            self.assertAlmostEqual(actual, expected, places=6)

    def test_unsorted_openings_build_sorted_non_overlapping_wall_coverage(self):
        wall = {
            **self.fixture["wall"],
            "id": "wall-multi",
            "end": {"x": 8.0, "z": 0.0},
            "height": 3.0,
        }
        door = {
            **self.fixture["door"],
            "id": "door-a",
            "wallId": "wall-multi",
            "width": 1.0,
            "height": 2.0,
        }
        window_a = {
            **self.fixture["window"],
            "id": "window-a",
            "wallId": "wall-multi",
            "offset": 3.0,
            "width": 1.0,
            "height": 1.2,
            "sillHeight": 1.0,
        }
        window_b = {
            **self.fixture["window"],
            "id": "window-b",
            "wallId": "wall-multi",
            "offset": 5.0,
            "width": 1.5,
            "height": 1.2,
            "sillHeight": 0.8,
        }

        wall_objects = build_wall_segments(wall, [window_b, door, window_a])
        expected_x_intervals = {
            "wall__wall-multi__left": (0.0, 1.0),
            "wall__wall-multi__header__door-a": (1.0, 2.0),
            "wall__wall-multi__between__door-a__window-a": (2.0, 3.0),
            "wall__wall-multi__sill__window-a": (3.0, 4.0),
            "wall__wall-multi__header__window-a": (3.0, 4.0),
            "wall__wall-multi__between__window-a__window-b": (4.0, 5.0),
            "wall__wall-multi__sill__window-b": (5.0, 6.5),
            "wall__wall-multi__header__window-b": (5.0, 6.5),
            "wall__wall-multi__right": (6.5, 8.0),
        }
        expected_z_intervals = {
            "wall__wall-multi__left": (0.0, 3.0),
            "wall__wall-multi__header__door-a": (2.0, 3.0),
            "wall__wall-multi__between__door-a__window-a": (0.0, 3.0),
            "wall__wall-multi__sill__window-a": (0.0, 1.0),
            "wall__wall-multi__header__window-a": (2.2, 3.0),
            "wall__wall-multi__between__window-a__window-b": (0.0, 3.0),
            "wall__wall-multi__sill__window-b": (0.0, 0.8),
            "wall__wall-multi__header__window-b": (2.0, 3.0),
            "wall__wall-multi__right": (0.0, 3.0),
        }

        self.assertEqual({obj.name for obj in wall_objects}, set(expected_x_intervals))
        bounds_by_name = {obj.name: world_mesh_bounds([obj]) for obj in wall_objects}
        for object_ in wall_objects:
            expected_start, expected_end = expected_x_intervals[object_.name]
            self.assertAlmostEqual(mesh_span(object_, "x"), expected_end - expected_start, places=6)
            self.assertAlmostEqual(bounds_by_name[object_.name][0], expected_start, places=6)
            self.assertAlmostEqual(bounds_by_name[object_.name][1], expected_end, places=6)
            expected_bottom, expected_top = expected_z_intervals[object_.name]
            self.assertAlmostEqual(bounds_by_name[object_.name][4], expected_bottom, places=6)
            self.assertAlmostEqual(bounds_by_name[object_.name][5], expected_top, places=6)
        bounds = list(bounds_by_name.values())
        for index, first in enumerate(bounds):
            for second in bounds[index + 1 :]:
                self.assertAlmostEqual(bounds_overlap_volume(first, second), 0.0, places=6)
        self.assertAlmostEqual(sum(bounds_volume(item) for item in bounds), 3.8, places=6)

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
