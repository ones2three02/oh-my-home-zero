from pathlib import Path
import tempfile
import unittest

import bpy

from materials.builder import build_material


PROJECT_ROOT = Path(__file__).resolve().parents[2]
EXAMPLES_ROOT = PROJECT_ROOT / "examples"


def write_png(path):
    image = bpy.data.images.new("test-texture-source", width=1, height=1)
    image.filepath_raw = str(path)
    image.file_format = "PNG"
    image.save()
    bpy.data.images.remove(image)


class MaterialBuilderTests(unittest.TestCase):
    def setUp(self):
        for material in list(bpy.data.materials):
            bpy.data.materials.remove(material)
        for image in list(bpy.data.images):
            bpy.data.images.remove(image)

    def test_same_id_and_rendering_reuses_material_when_only_display_name_changes(self):
        config = {
            "id": "marble-light",
            "name": "Light Marble",
            "baseColor": "#E8E3D9",
            "roughness": 0.28,
            "metalness": 0,
            "opacity": 1,
            "transmission": 0,
        }

        material = build_material(config)
        cached_material = build_material({**config, "name": "Ignored Cache Rename"})
        principled = material.node_tree.nodes.get("Principled BSDF")

        self.assertIs(cached_material, material)
        self.assertEqual(material.name, "material__marble-light")
        self.assertTrue(material.use_nodes)
        self.assertIsNotNone(principled)
        expected_color = (232 / 255, 227 / 255, 217 / 255, 1.0)
        for actual, expected in zip(principled.inputs["Base Color"].default_value, expected_color):
            self.assertAlmostEqual(actual, expected)
        self.assertAlmostEqual(principled.inputs["Roughness"].default_value, 0.28)
        self.assertAlmostEqual(principled.inputs["Metallic"].default_value, 0.0)

    def test_same_id_with_different_rendering_config_is_rejected(self):
        config = {
            "id": "conflicting-marble",
            "baseColor": "#E8E3D9",
            "roughness": 0.28,
            "metalness": 0,
            "opacity": 1,
            "transmission": 0,
        }
        original = build_material(config)

        with self.assertRaisesRegex(ValueError, "rendering config"):
            build_material({**config, "roughness": 0.9})

        self.assertIs(bpy.data.materials["material__conflicting-marble"], original)

    def test_foreign_same_name_material_is_not_treated_as_builder_cache(self):
        foreign = bpy.data.materials.new("material__foreign-name")

        with self.assertRaisesRegex(ValueError, "not owned"):
            build_material({"id": "foreign-name", "baseColor": "#FFFFFF"})

        self.assertIs(bpy.data.materials["material__foreign-name"], foreign)

    def test_glass_uses_transmission_weight_and_blended_alpha(self):
        material = build_material(
            {
                "id": "glass-clear",
                "baseColor": "#DDEAF0",
                "roughness": 0.08,
                "metalness": 0,
                "opacity": 0.35,
                "transmission": 0.92,
            }
        )

        principled = material.node_tree.nodes["Principled BSDF"]

        self.assertAlmostEqual(principled.inputs["Transmission Weight"].default_value, 0.92)
        self.assertAlmostEqual(principled.inputs["Alpha"].default_value, 0.35)
        self.assertAlmostEqual(material.diffuse_color[3], 0.35)
        self.assertEqual(material.surface_render_method, "BLENDED")

    def test_base_color_texture_loads_only_from_project_assets(self):
        with tempfile.TemporaryDirectory(prefix="material-test-", dir=EXAMPLES_ROOT) as project_dir:
            project_path = Path(project_dir)
            assets_path = project_path / "assets"
            assets_path.mkdir()
            texture_path = assets_path / "albedo.png"
            write_png(texture_path)

            material = build_material(
                {
                    "id": "textured-safe",
                    "projectId": project_path.name,
                    "baseColor": "#FFFFFF",
                    "roughness": 0.5,
                    "metalness": 0,
                    "baseColorTexture": "albedo.png",
                }
            )

            texture_node = next(node for node in material.node_tree.nodes if node.type == "TEX_IMAGE")
            principled = material.node_tree.nodes["Principled BSDF"]

            self.assertEqual(Path(texture_node.image.filepath).resolve(), texture_path.resolve())
            self.assertTrue(principled.inputs["Base Color"].is_linked)

    def test_absolute_texture_path_inside_assets_is_lexically_rejected_before_image_load(self):
        with tempfile.TemporaryDirectory(prefix="material-test-", dir=EXAMPLES_ROOT) as project_dir:
            project_path = Path(project_dir)
            assets_path = project_path / "assets"
            assets_path.mkdir()
            texture_path = assets_path / "albedo.png"
            write_png(texture_path)
            image_count_before = len(bpy.data.images)

            with self.assertRaisesRegex(ValueError, "absolute"):
                build_material(
                    {
                        "id": "textured-absolute-inside",
                        "projectId": project_path.name,
                        "baseColor": "#FFFFFF",
                        "baseColorTexture": str(texture_path),
                    }
                )

            self.assertEqual(len(bpy.data.images), image_count_before)

    def test_windows_root_only_texture_path_is_lexically_rejected_before_image_load(self):
        with tempfile.TemporaryDirectory(prefix="material-test-", dir=EXAMPLES_ROOT) as project_dir:
            project_path = Path(project_dir)
            assets_path = project_path / "assets"
            assets_path.mkdir()
            texture_reference = r"\assets\albedo.png"
            staging_texture = assets_path / "staging.png"
            write_png(staging_texture)
            staging_texture.rename(assets_path / texture_reference)
            (assets_path / "assets").mkdir()
            write_png(assets_path / "assets" / "albedo.png")
            image_count_before = len(bpy.data.images)

            with self.assertRaisesRegex(ValueError, "absolute"):
                build_material(
                    {
                        "id": "textured-windows-root",
                        "projectId": project_path.name,
                        "baseColor": "#FFFFFF",
                        "baseColorTexture": texture_reference,
                    }
                )

            self.assertEqual(len(bpy.data.images), image_count_before)

    def test_windows_drive_relative_texture_path_is_lexically_rejected_before_image_load(self):
        with tempfile.TemporaryDirectory(prefix="material-test-", dir=EXAMPLES_ROOT) as project_dir:
            project_path = Path(project_dir)
            assets_path = project_path / "assets"
            assets_path.mkdir()
            texture_reference = r"C:assets\albedo.png"
            staging_texture = assets_path / "staging.png"
            write_png(staging_texture)
            staging_texture.rename(assets_path / texture_reference)
            (assets_path / "C:assets").mkdir()
            write_png(assets_path / "C:assets" / "albedo.png")
            image_count_before = len(bpy.data.images)

            with self.assertRaisesRegex(ValueError, "absolute"):
                build_material(
                    {
                        "id": "textured-windows-drive",
                        "projectId": project_path.name,
                        "baseColor": "#FFFFFF",
                        "baseColorTexture": texture_reference,
                    }
                )

            self.assertEqual(len(bpy.data.images), image_count_before)

    def test_parent_component_resolving_inside_assets_is_lexically_rejected_before_image_load(self):
        with tempfile.TemporaryDirectory(prefix="material-test-", dir=EXAMPLES_ROOT) as project_dir:
            project_path = Path(project_dir)
            assets_path = project_path / "assets"
            assets_path.mkdir()
            (assets_path / "nested").mkdir()
            texture_path = assets_path / "albedo.png"
            write_png(texture_path)
            image_count_before = len(bpy.data.images)

            with self.assertRaisesRegex(ValueError, "parent"):
                build_material(
                    {
                        "id": "textured-normalized-parent",
                        "projectId": project_path.name,
                        "baseColor": "#FFFFFF",
                        "baseColorTexture": "nested/../albedo.png",
                    }
                )

            self.assertEqual(len(bpy.data.images), image_count_before)

    def test_parent_traversal_is_rejected_before_image_load(self):
        with tempfile.TemporaryDirectory(prefix="material-test-", dir=EXAMPLES_ROOT) as project_dir:
            project_path = Path(project_dir)
            assets_path = project_path / "assets"
            assets_path.mkdir()
            outside_texture = project_path / "outside.png"
            write_png(outside_texture)
            image_count_before = len(bpy.data.images)

            with self.assertRaisesRegex(ValueError, "parent"):
                build_material(
                    {
                        "id": "textured-parent-escape",
                        "projectId": project_path.name,
                        "baseColor": "#FFFFFF",
                        "baseColorTexture": "../outside.png",
                    }
                )

            self.assertEqual(len(bpy.data.images), image_count_before)

    def test_symlink_escape_is_rejected_before_image_load(self):
        with tempfile.TemporaryDirectory(prefix="material-test-", dir=EXAMPLES_ROOT) as project_dir:
            project_path = Path(project_dir)
            assets_path = project_path / "assets"
            assets_path.mkdir()
            outside_texture = project_path / "outside.png"
            write_png(outside_texture)
            (assets_path / "linked.png").symlink_to(outside_texture)
            image_count_before = len(bpy.data.images)

            with self.assertRaisesRegex(ValueError, "assets"):
                build_material(
                    {
                        "id": "textured-symlink-escape",
                        "projectId": project_path.name,
                        "baseColor": "#FFFFFF",
                        "baseColorTexture": "linked.png",
                    }
                )

            self.assertEqual(len(bpy.data.images), image_count_before)

    def test_cached_id_does_not_bypass_texture_containment_validation(self):
        build_material({"id": "cached-path-boundary", "baseColor": "#FFFFFF"})

        with tempfile.TemporaryDirectory(prefix="material-test-", dir=EXAMPLES_ROOT) as project_dir:
            project_path = Path(project_dir)
            assets_path = project_path / "assets"
            assets_path.mkdir()
            outside_texture = project_path / "outside.png"
            write_png(outside_texture)
            image_count_before = len(bpy.data.images)

            with self.assertRaisesRegex(ValueError, "parent"):
                build_material(
                    {
                        "id": "cached-path-boundary",
                        "projectId": project_path.name,
                        "baseColor": "#FFFFFF",
                        "baseColorTexture": "../outside.png",
                    }
                )

            self.assertEqual(len(bpy.data.images), image_count_before)


if __name__ == "__main__":
    unittest.main()
