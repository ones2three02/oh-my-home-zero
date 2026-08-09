from datetime import datetime, timezone
import hashlib
import json
from pathlib import Path

import bpy


def _sha256(path):
    digest = hashlib.sha256()
    with Path(path).open("rb") as artifact:
        for block in iter(lambda: artifact.read(1024 * 1024), b""):
            digest.update(block)
    return digest.hexdigest()


def _timestamp():
    return datetime.now(timezone.utc).isoformat()


def write_manifest(output_directory, house, build_id, started_at, scene_summary):
    output_directory = Path(output_directory)
    glb_path = output_directory / "house.glb"
    preview_path = output_directory / "preview.png"
    if not glb_path.is_file() or not preview_path.is_file():
        raise ValueError("manifest requires both exported artifacts")

    manifest = {
        "schemaVersion": house["schemaVersion"],
        "projectId": house["project"]["id"],
        "buildId": build_id,
        "status": "success",
        "blenderVersion": ".".join(str(part) for part in bpy.app.version),
        "startedAt": started_at,
        "finishedAt": _timestamp(),
        "stats": scene_summary["stats"],
        "bounds": scene_summary["bounds"],
        "hashes": {
            "house.glb": _sha256(glb_path),
            "preview.png": _sha256(preview_path),
        },
    }
    manifest_path = output_directory / "manifest.json"
    temporary_path = output_directory / "manifest.json.tmp"
    temporary_path.write_text(
        json.dumps(manifest, ensure_ascii=False, indent=2) + "\n",
        encoding="utf-8",
    )
    temporary_path.replace(manifest_path)
    return manifest
