from pathlib import Path
import sys
import unittest


TESTS_DIR = Path(__file__).resolve().parent
BLENDER_DIR = TESTS_DIR.parent
sys.path.insert(0, str(BLENDER_DIR))


suite = unittest.defaultTestLoader.discover(str(TESTS_DIR), pattern="test_*.py")
result = unittest.TextTestRunner(verbosity=2).run(suite)

if not result.wasSuccessful():
    sys.exit(1)
