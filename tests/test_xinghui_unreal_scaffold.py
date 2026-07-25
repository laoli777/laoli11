import json
import math
import unittest
from pathlib import Path


ROOT = Path(__file__).resolve().parents[1]
PROJECT = ROOT / "unreal" / "XinghuiObservatory"


class TestXinghuiUnrealScaffold(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.manifest = json.loads(
            (PROJECT / "SourceData" / "cast_manifest.json").read_text(encoding="utf-8")
        )

    def test_project_and_runtime_source_exist(self):
        self.assertTrue((PROJECT / "XinghuiObservatory.uproject").is_file())
        source = PROJECT / "Source" / "XinghuiObservatory"
        for filename in (
            "XinghuiSceneDirector.cpp", "XinghuiCharacterActor.cpp",
            "XinghuiIdleComponent.cpp", "XinghuiGameMode.cpp",
        ):
            self.assertTrue((source / filename).is_file(), filename)

    def test_cast_has_all_fifteen_unique_characters(self):
        cast = self.manifest["characters"]
        self.assertEqual(len(cast), 15)
        self.assertEqual(len({item["id"] for item in cast}), 15)
        self.assertEqual(len({item["name"] for item in cast}), 15)
        self.assertIn("卫队长陆沉", {item["name"] for item in cast})
        self.assertIn("护卫队副队长谢长留", {item["name"] for item in cast})

    def test_idle_periods_and_master_loop_are_seamless(self):
        master = self.manifest["master_loop_seconds"]
        self.assertEqual(master, 840)
        for item in self.manifest["characters"]:
            self.assertGreaterEqual(item["blink_seconds"], 5)
            self.assertLessEqual(item["blink_seconds"], 8)
            self.assertEqual(item["breath_seconds"], 3)
            self.assertEqual(master % item["blink_seconds"], 0, item["name"])
            self.assertEqual(master % item["breath_seconds"], 0, item["name"])
        for period in (4, 5):
            self.assertEqual(master % period, 0)

    def test_realtime_only_contract(self):
        self.assertTrue(self.manifest["fixed_camera"])
        self.assertEqual(self.manifest["target_fps"], 60)
        forbidden = set(self.manifest["forbidden_fallbacks"])
        self.assertIn("image-to-video", forbidden)
        self.assertIn("still-image-animation", forbidden)
        self.assertEqual(len(self.manifest["required_morph_targets"]), 7)

    def test_renderer_is_lumen_raytraced_and_camera_is_fixed(self):
        engine = (PROJECT / "Config" / "DefaultEngine.ini").read_text(encoding="utf-8")
        director = (PROJECT / "Source" / "XinghuiObservatory" / "XinghuiSceneDirector.cpp").read_text(encoding="utf-8")
        for setting in (
            "r.DynamicGlobalIlluminationMethod=1", "r.ReflectionMethod=1",
            "r.RayTracing=True", "FixedFrameRate=60.000000", "r.MotionBlurQuality=0",
        ):
            self.assertIn(setting, engine)
        self.assertIn("SetIgnoreLookInput(true)", director)
        self.assertIn("SetIgnoreMoveInput(true)", director)
        self.assertNotIn("AddLocalOffset", director)
        self.assertNotIn("AddLocalRotation", director)


if __name__ == "__main__":
    unittest.main()
