import unittest

from coordinates import from_blender_position, to_blender_position


class CoordinateTransformTests(unittest.TestCase):
    def test_y_up_to_blender_z_up(self):
        self.assertEqual(to_blender_position((2.0, 3.0, 4.0)), (2.0, -4.0, 3.0))

    def test_round_trip(self):
        point = (-1.2, 0.8, 6.1)
        self.assertEqual(from_blender_position(to_blender_position(point)), point)


if __name__ == "__main__":
    unittest.main()
