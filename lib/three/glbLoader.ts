import type * as THREE from "three";
import { DRACOLoader } from "three/addons/loaders/DRACOLoader.js";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";

export interface LoadOptionalGlbOptions {
  dracoDecoderPath?: string;
  enabled?: boolean;
}

export async function loadOptionalGlb(
  url: string,
  opts?: LoadOptionalGlbOptions,
): Promise<THREE.Group | null> {
  if (typeof window === "undefined") return null;

  const isEnabled =
    opts?.enabled ?? process.env.NEXT_PUBLIC_ENABLE_GLB === "true";
  if (!isEnabled) return null;

  try {
    const probe = await fetch(url, { method: "HEAD" });
    if (!probe.ok) return null;

    const contentType = probe.headers.get("content-type") ?? "";
    if (contentType.includes("text/html")) return null;
  } catch {
    return null;
  }

  const dracoLoader = new DRACOLoader();
  dracoLoader.setDecoderPath(opts?.dracoDecoderPath ?? "/draco/");

  const gltfLoader = new GLTFLoader();
  gltfLoader.setDRACOLoader(dracoLoader);

  try {
    const gltf = await gltfLoader.loadAsync(url);
    return gltf.scene ?? null;
  } catch {
    return null;
  } finally {
    dracoLoader.dispose();
  }
}
