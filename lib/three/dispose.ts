import * as THREE from "three";

const TEXTURE_KEYS = [
  "map",
  "normalMap",
  "bumpMap",
  "roughnessMap",
  "metalnessMap",
  "emissiveMap",
  "aoMap",
  "alphaMap",
  "envMap",
  "lightMap",
  "displacementMap",
  "clearcoatMap",
  "clearcoatNormalMap",
  "clearcoatRoughnessMap",
  "sheenColorMap",
  "sheenRoughnessMap",
  "transmissionMap",
  "thicknessMap",
] as const;

function disposeMaterial(
  material: THREE.Material,
  disposedMaterials: Set<THREE.Material>,
  disposedTextures: Set<THREE.Texture>,
): void {
  if (disposedMaterials.has(material)) return;
  disposedMaterials.add(material);

  const record = material as unknown as Record<string, unknown>;
  for (const key of TEXTURE_KEYS) {
    const value = record[key];
    if (value instanceof THREE.Texture && !disposedTextures.has(value)) {
      disposedTextures.add(value);
      value.dispose();
    }
  }

  if (material instanceof THREE.ShaderMaterial && material.uniforms) {
    for (const uniform of Object.values(material.uniforms)) {
      const value = uniform?.value;
      if (value instanceof THREE.Texture && !disposedTextures.has(value)) {
        disposedTextures.add(value);
        value.dispose();
      }
    }
  }

  material.dispose();
}

export function disposeObject3D(root: THREE.Object3D): void {
  const disposedGeometries = new Set<THREE.BufferGeometry>();
  const disposedMaterials = new Set<THREE.Material>();
  const disposedTextures = new Set<THREE.Texture>();

  root.traverse((object) => {
    if ("geometry" in object) {
      const geometry = (object as { geometry?: unknown }).geometry;
      if (
        geometry instanceof THREE.BufferGeometry &&
        !disposedGeometries.has(geometry)
      ) {
        disposedGeometries.add(geometry);
        geometry.dispose();
      }
    }

    if ("material" in object) {
      const material = (object as { material?: unknown }).material;
      if (Array.isArray(material)) {
        for (const item of material) {
          if (item instanceof THREE.Material) {
            disposeMaterial(item, disposedMaterials, disposedTextures);
          }
        }
      } else if (material instanceof THREE.Material) {
        disposeMaterial(material, disposedMaterials, disposedTextures);
      }
    }

    if (object instanceof THREE.InstancedMesh) {
      object.dispose();
    }
  });
}

export function supportsWebGL(): boolean {
  if (typeof window === "undefined" || typeof document === "undefined") {
    return false;
  }

  try {
    const canvas = document.createElement("canvas");
    const gl =
      canvas.getContext("webgl2", { failIfMajorPerformanceCaveat: false }) ||
      canvas.getContext("webgl", { failIfMajorPerformanceCaveat: false });
    if (!gl) return false;

    const loseExt = gl.getExtension("WEBGL_lose_context");
    if (loseExt) loseExt.loseContext();
    return true;
  } catch {
    return false;
  }
}
