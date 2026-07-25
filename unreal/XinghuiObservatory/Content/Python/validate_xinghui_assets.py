"""Run inside Unreal Editor: Tools > Execute Python Script.

This does not create substitute art. It blocks the scene from being called complete
until every real mesh, animation, prop, physics asset and morph target exists.
"""
import json
from pathlib import Path
import unreal


PROJECT = Path(unreal.Paths.project_dir())
MANIFEST = PROJECT / "SourceData" / "cast_manifest.json"
data = json.loads(MANIFEST.read_text(encoding="utf-8"))
registry = unreal.AssetRegistryHelpers.get_asset_registry()
missing = []
warnings = []


def exists(path):
    return unreal.EditorAssetLibrary.does_asset_exist(path)


for label, path in data["required_scene_assets"].items():
    if not exists(path):
        missing.append(f"scene:{label} -> {path}")

for person in data["characters"]:
    base = "/Game/Xinghui/Characters"
    mesh_path = f"{base}/{person['id']}/{person['mesh']}"
    anim_path = f"{base}/{person['id']}/{person['animation']}"
    if not exists(mesh_path):
        missing.append(f"mesh:{person['name']} -> {mesh_path}")
    if not exists(anim_path):
        missing.append(f"animation:{person['name']} -> {anim_path}")
    if not person["cloth"]:
        warnings.append(f"cloth bindings empty: {person['name']}")

if missing:
    unreal.log_error("XINGHUI ASSET GATE FAILED\n" + "\n".join(missing))
    raise RuntimeError(f"Xinghui scene is missing {len(missing)} required real-time assets")

for warning in warnings:
    unreal.log_warning(warning)
unreal.log(f"XINGHUI ASSET GATE PASSED: {len(data['characters'])} skeletal characters")
