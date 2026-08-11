import math
import unittest

import bpy
from mathutils import Vector

from furniture.builders import build_furniture
from furniture.catalog import FURNITURE_CATALOG
from scene_builder import reset_scene


REQUIRED_CATALOG_IDS = {
    "bed-double",
    "bed-single",
    "wardrobe",
    "sofa-three-seat",
    "coffee-table",
    "tv-cabinet",
    "dining-table",
    "dining-chair",
    "kitchen-base-cabinet",
    "sink",
    "toilet",
    "vanity",
    "balcony-table",
    "balcony-chair",
}


def descendants(root):
    result = []
    for candidate in bpy.data.objects:
        parent = candidate.parent
        while parent is not None:
            if parent == root:
                result.append(candidate)
                break
            parent = parent.parent
    return result


def world_dimensions(mesh_objects):
    points = [obj.matrix_world @ Vector(corner) for obj in mesh_objects for corner in obj.bound_box]
    lower = Vector(tuple(min(point[axis] for point in points) for axis in range(3)))
    upper = Vector(tuple(max(point[axis] for point in points) for axis in range(3)))
    return upper - lower


def evaluated_triangle_count(mesh_objects):
    depsgraph = bpy.context.evaluated_depsgraph_get()
    triangle_count = 0
    for obj in mesh_objects:
        evaluated = obj.evaluated_get(depsgraph)
        mesh = evaluated.to_mesh()
        try:
            mesh.calc_loop_triangles()
            triangle_count += len(mesh.loop_triangles)
        finally:
            evaluated.to_mesh_clear()
    return triangle_count


class FurnitureBuilderTests(unittest.TestCase):
    def test_catalog_exactly_covers_canonical_house_128_furniture(self):
        self.assertEqual(set(FURNITURE_CATALOG), REQUIRED_CATALOG_IDS)

    def test_every_catalog_item_builds_positive_low_poly_geometry(self):
        for catalog_id in sorted(REQUIRED_CATALOG_IDS):
            with self.subTest(catalog_id=catalog_id):
                reset_scene()
                item = {
                    "id": f"test-{catalog_id}",
                    "catalogId": catalog_id,
                    "roomId": "test-room",
                    "position": {"x": 0, "y": 0, "z": 0},
                    "rotationY": 0,
                    "scale": {"x": 1, "y": 1, "z": 1},
                }

                root = build_furniture(item, FURNITURE_CATALOG)
                bpy.context.view_layer.update()
                mesh_objects = [obj for obj in descendants(root) if obj.type == "MESH"]
                dimensions = world_dimensions(mesh_objects)

                self.assertEqual(root.name, f"furniture__test-{catalog_id}")
                self.assertEqual(root["entityType"], "furniture")
                self.assertEqual(root["roomId"], "test-room")
                self.assertGreaterEqual(len(mesh_objects), 1)
                self.assertTrue(all(value > 0 for value in dimensions), tuple(dimensions))
                self.assertLess(evaluated_triangle_count(mesh_objects), 10_000)

    def test_root_maps_y_up_transform_and_preserves_catalog_metadata(self):
        reset_scene()
        item = {
            "id": "scaled-chair",
            "catalogId": "dining-chair",
            "roomId": "dining",
            "materialId": "wood-oak",
            "position": {"x": 2, "y": 0.5, "z": -3},
            "rotationY": 90,
            "scale": {"x": 2, "y": 3, "z": 4},
        }

        root = build_furniture(item, FURNITURE_CATALOG)

        self.assertEqual(tuple(root.location), (2.0, 3.0, 0.5))
        self.assertAlmostEqual(root.rotation_euler.z, math.pi / 2)
        self.assertEqual(tuple(root.scale), (2.0, 4.0, 3.0))
        self.assertEqual(root["catalogId"], "dining-chair")
        self.assertEqual(root["materialId"], "wood-oak")


if __name__ == "__main__":
    unittest.main()
