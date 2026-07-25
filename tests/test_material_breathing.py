import hashlib
import json
import unittest
from pathlib import Path


ROOT = Path(__file__).resolve().parents[1]


class TestMaterialBreathingAssets(unittest.TestCase):
    def test_six_presets_are_complete(self):
        path = ROOT / "engine-shaders" / "material-breathing-presets.json"
        data = json.loads(path.read_text(encoding="utf-8"))
        self.assertEqual(data["invariants"]["background_assets"], "unchanged")
        self.assertEqual(data["invariants"]["scene_layout"], "unchanged")
        self.assertEqual(len(data["presets"]), 6)
        required = {
            "id", "scenes", "targets", "surface", "period_seconds",
            "phase_offset_range", "color_a", "color_b", "emission_min",
            "emission_max", "uv_direction", "uv_amplitude", "uv_period_seconds", "uv_tiling",
        }
        for preset in data["presets"]:
            self.assertTrue(required.issubset(preset), preset["id"])
            self.assertGreater(preset["period_seconds"], 0)
            self.assertGreaterEqual(preset["period_seconds"], 1)
            self.assertLessEqual(preset["period_seconds"], 30)
            self.assertGreaterEqual(preset["uv_period_seconds"], 1)
            self.assertLessEqual(preset["uv_period_seconds"], 30)
            self.assertLessEqual(preset["emission_min"], preset["emission_max"])

    def test_unity_custom_functions_have_both_precisions(self):
        shader = (ROOT / "engine-shaders" / "unity" / "SineBreath.hlsl").read_text(
            encoding="utf-8"
        )
        for function in ("SineBreath", "ScrollUV", "GradientBreath"):
            self.assertIn(f"void {function}_float(", shader)
            self.assertIn(f"void {function}_half(", shader)
        self.assertNotIn("Speed * Time", shader)
        self.assertIn("Amplitude * pingPong", shader)

    def test_web_scene_uses_fixed_camera_cinematic_loop(self):
        dynamics = (ROOT / "webserver" / "static" / "scene-dynamics.js").read_text(
            encoding="utf-8"
        )
        style = (ROOT / "webserver" / "static" / "style.css").read_text(
            encoding="utf-8"
        )
        self.assertIn('mode: "cinematic-idle-loop"', dynamics)
        self.assertIn("MASTER_LOOP_SECONDS = 78", dynamics)
        self.assertIn("TARGET_FPS = 60", dynamics)
        self.assertIn("BLINK_GAPS = [5.4, 6.8, 7.7, 6.1]", dynamics)
        self.assertIn("transformStatic: true", dynamics)
        self.assertNotIn("--scene-vibration-y", dynamics)
        self.assertNotIn("recordAngle", dynamics)
        self.assertNotIn("droneX", dynamics)
        self.assertNotIn("coinY", dynamics)
        self.assertIn("transform: none", style)
        self.assertNotIn("scale(.82)", style)

    def test_v3_backgrounds_match_immutable_baseline(self):
        manifest = json.loads(
            (ROOT / "engine-shaders" / "background-v3-sha256.json").read_text(
                encoding="utf-8"
            )
        )
        background_dir = ROOT / "webserver" / "static" / "assets" / "bg"
        for filename, expected in manifest["files"].items():
            digest = hashlib.sha256((background_dir / filename).read_bytes()).hexdigest().upper()
            self.assertEqual(digest, expected, filename)


if __name__ == "__main__":
    unittest.main()
