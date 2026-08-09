import unittest

import bpy

from scene_builder import create_entity_object, reset_scene


EXPECTED_CHILD_COLLECTIONS = {
    "Architecture",
    "Rooms",
    "Walls",
    "Doors",
    "Windows",
    "Furniture",
    "Lights",
}


class SceneBuilderTests(unittest.TestCase):
    def test_reset_scene_leaves_only_the_house_collection_hierarchy(self):
        reset_scene()

        self.assertEqual({collection.name for collection in bpy.context.scene.collection.children}, {"HouseRoot"})
        house_root = bpy.data.collections["HouseRoot"]
        self.assertEqual({collection.name for collection in house_root.children}, EXPECTED_CHILD_COLLECTIONS)
        self.assertEqual({collection.name for collection in bpy.data.collections}, {"HouseRoot", *EXPECTED_CHILD_COLLECTIONS})
        self.assertEqual(list(bpy.data.objects), [])

    def test_create_entity_object_names_and_tags_house_metadata(self):
        reset_scene()

        entity_object = create_entity_object(
            "furniture",
            {
                "id": "chair-1",
                "roomId": "living",
                "displayName": "Accent Chair",
            },
            "Furniture",
        )

        self.assertEqual(entity_object.name, "furniture__chair-1")
        self.assertEqual(entity_object["entityId"], "chair-1")
        self.assertEqual(entity_object["entityType"], "furniture")
        self.assertEqual(entity_object["roomId"], "living")
        self.assertEqual(entity_object["displayName"], "Accent Chair")
        self.assertIn(entity_object, bpy.data.collections["Furniture"].objects.values())

    def test_create_entity_object_omits_absent_optional_metadata(self):
        reset_scene()

        entity_object = create_entity_object("wall", {"id": "wall-1"}, "Walls")

        self.assertNotIn("roomId", entity_object)
        self.assertNotIn("displayName", entity_object)


if __name__ == "__main__":
    unittest.main()
