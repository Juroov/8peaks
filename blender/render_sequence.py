"""
Renders all 96 frames from `blender/8peaks_construction.blend` cleanly to
`public/sequence/frame_0001.webp` .. `frame_0096.webp` (resuming/skipping any
preview frames already present).
"""

import os
import sys
import time
import bpy

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
ROOT_DIR = os.path.dirname(SCRIPT_DIR)
OUT_DIR = os.path.join(ROOT_DIR, "public", "sequence")

FORCE = "--force" in sys.argv


def main():
    os.makedirs(OUT_DIR, exist_ok=True)
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    scene.cycles.device = "CPU"
    scene.render.image_settings.file_format = "WEBP"
    scene.render.image_settings.quality = 88

    total = scene.frame_end - scene.frame_start + 1
    t0 = time.time()

    for f in range(scene.frame_start, scene.frame_end + 1):
        out_path = os.path.join(OUT_DIR, f"frame_{f:04d}.webp")
        if (not FORCE) and os.path.exists(out_path) and os.path.getsize(out_path) > 4096:
            print(f"[8PEAKS] Skip existing frame {f:04d}/{total}")
            continue
        scene.frame_set(f)
        scene.render.filepath = out_path
        ft0 = time.time()
        bpy.ops.render.render(write_still=True)
        elapsed = time.time() - ft0
        total_elapsed = time.time() - t0
        print(f"[8PEAKS] Rendered frame {f:04d}/{total} ({elapsed:.1f}s, total {total_elapsed:.1f}s)", flush=True)


if __name__ == "__main__":
    main()
