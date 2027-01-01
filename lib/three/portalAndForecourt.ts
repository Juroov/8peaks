import * as THREE from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";

const MAX_RIPPLES = 4;

const VOL_CONE_VERT = /* glsl */ `
  varying vec2 vUv;
  varying vec3 vViewNormal;
  varying vec3 vViewDir;

  void main() {
    vUv = uv;
    vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
    vViewNormal = normalize(normalMatrix * normal);
    vViewDir = normalize(-mvPos.xyz);
    gl_Position = projectionMatrix * mvPos;
  }
`;

const VOL_CONE_FRAG = /* glsl */ `
  uniform vec3 uColor;
  uniform float uOpacity;
  uniform float uTime;

  varying vec2 vUv;
  varying vec3 vViewNormal;
  varying vec3 vViewDir;

  float vcHash(vec2 p) {
    return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
  }

  float vcNoise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(
      mix(vcHash(i), vcHash(i + vec2(1.0, 0.0)), f.x),
      mix(vcHash(i + vec2(0.0, 1.0)), vcHash(i + vec2(1.0, 1.0)), f.x),
      f.y
    );
  }

  float vcFbm(vec2 p) {
    float v = 0.0;
    float a = 0.5;
    for (int i = 0; i < 3; i++) {
      v += a * vcNoise(p);
      p = p * 2.13 + vec2(6.7, 2.9);
      a *= 0.5;
    }
    return v;
  }

  void main() {
    // View-grazing Fresnel fade removes hard cylinder silhouette edges from any camera angle
    float edgeFade = pow(max(dot(normalize(vViewNormal), normalize(vViewDir)), 0.0), 1.95);
    // Inverse-square style attenuation running from emitter (vUv.y = 1) down to floor (vUv.y = 0)
    float along = 1.0 - vUv.y;
    float emitterSoft = smoothstep(0.0, 0.14, vUv.y) * smoothstep(1.0, 0.88, vUv.y);
    float falloff = emitterSoft * pow(clamp(along, 0.0, 1.0), 1.35) * (1.0 - smoothstep(0.65, 1.0, along) * 0.4);
    // Keep peak near top narrow emitter fading smoothly outward
    float beamShape = smoothstep(0.0, 0.18, vUv.y) * pow(max(vUv.y, 0.0), 1.55);

    // Wind-advected volumetric aerosol turbulence
    float haze = vcFbm(vec2(vUv.x * 5.2 + uTime * 0.05, vUv.y * 2.4 - uTime * 0.09));
    float density = mix(0.62, 1.25, haze);

    float alpha = edgeFade * max(beamShape, falloff * 0.35) * density * uOpacity;
    gl_FragColor = vec4(uColor * alpha, alpha);
  }
`;

export interface WetForecourtController {
  group: THREE.Group;
  portalLight: THREE.PointLight;
  floodConesGroup: THREE.Group;
  forecourtMat: THREE.MeshPhysicalMaterial;
  uWfTime: { value: number };
  uWfGust: { value: number };
  uWfDuskGlow: { value: number };
  uWfPortalPulse: { value: number };
  uWfRipples: { value: THREE.Vector4[] };
  spawnRipple: (
    worldX: number,
    worldZ: number,
    time: number,
    amplitude?: number,
  ) => void;
  update: (
    activeTime: number,
    gust: number,
    duskGlow: number,
    workTowerActive: number,
    reducedMotion: boolean,
  ) => void;
  dispose: () => void;
}

export interface PortalAndForecourtOptions {
  concreteMat: THREE.MeshStandardMaterial;
  brassMat: THREE.MeshStandardMaterial;
  steelMat: THREE.MeshStandardMaterial;
  pavementMap: THREE.Texture;
  pavementNormalMap: THREE.Texture;
  pavementRoughnessMap: THREE.Texture;
  extraDisposables?: THREE.Texture[];
}

interface PortalStripRef {
  mat: THREE.MeshBasicMaterial;
  index: number;
}

interface FloodConeRef {
  mat: THREE.ShaderMaterial;
  baseOpacity: number;
  kind: "uplight" | "portal" | "worktower";
}

function createOrientedCone(
  from: THREE.Vector3,
  to: THREE.Vector3,
  topRadius: number,
  bottomRadius: number,
  mat: THREE.ShaderMaterial,
): THREE.Mesh {
  const dir = new THREE.Vector3().subVectors(to, from);
  const length = dir.length();
  const geo = new THREE.CylinderGeometry(topRadius, bottomRadius, length, 24, 1, true);
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.copy(from).addScaledVector(dir, 0.5);
  // Local cylinder +Y points toward emitter `from`; -Y points along beam direction toward `to`
  const upTarget = dir.clone().normalize().negate();
  mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), upTarget);
  mesh.renderOrder = 6;
  return mesh;
}

/**
 * Builds Halden-inspired architectural Podium Walkout Portal gallery (6 ribs +
 * chasing 3200K linear LED soffit strips), Mirror-Wet Sealed Concrete Forecourt
 * with analytical planar reflections & 4-slot interactive water ripples, and
 * true 3D volumetric spotlight/floodlight cones.
 */
export function buildPortalAndForecourt(
  opts: PortalAndForecourtOptions,
): WetForecourtController {
  const group = new THREE.Group();
  const floodConesGroup = new THREE.Group();

  // Shared shader uniforms
  const uWfTime = { value: 0 };
  const uWfGust = { value: 0 };
  const uWfDuskGlow = { value: 0 };
  const uWfPortalPulse = { value: 0 };
  const uWfRipples = {
    value: Array.from(
      { length: MAX_RIPPLES },
      () => new THREE.Vector4(0, 0, -100, 0),
    ),
  };

  let rippleCursor = 0;
  const spawnRipple = (
    worldX: number,
    worldZ: number,
    time: number,
    amplitude = 0.85,
  ) => {
    uWfRipples.value[rippleCursor].set(worldX, worldZ, time, amplitude);
    rippleCursor = (rippleCursor + 1) % MAX_RIPPLES;
  };

  // 1. Polished Wet-Sealed Concrete Forecourt Plaza (z = 2.6..8.8, width = 16.4m)
  const forecourtMat = new THREE.MeshPhysicalMaterial({
    color: 0x3b424d,
    map: opts.pavementMap,
    normalMap: opts.pavementNormalMap,
    normalScale: new THREE.Vector2(0.45, 0.45),
    roughnessMap: opts.pavementRoughnessMap,
    roughness: 0.14,
    metalness: 0.22,
    clearcoat: 1.0,
    clearcoatRoughness: 0.035,
    ior: 1.52,
    reflectivity: 0.96,
    envMapIntensity: 2.1,
  });

  forecourtMat.customProgramCacheKey = () => "8peaks-wet-forecourt-v1";
  forecourtMat.onBeforeCompile = (shader) => {
    shader.uniforms.uWfTime = uWfTime;
    shader.uniforms.uWfGust = uWfGust;
    shader.uniforms.uWfDuskGlow = uWfDuskGlow;
    shader.uniforms.uWfPortalPulse = uWfPortalPulse;
    shader.uniforms.uWfRipples = uWfRipples;

    shader.vertexShader = shader.vertexShader
      .replace(
        "#include <common>",
        /* glsl */ `#include <common>
varying vec3 vWfWorldPos;
varying vec3 vWfWorldNormal;`,
      )
      .replace(
        "#include <worldpos_vertex>",
        /* glsl */ `#include <worldpos_vertex>
vec4 wfWp = modelMatrix * vec4(transformed, 1.0);
vWfWorldPos = wfWp.xyz;
vWfWorldNormal = normalize(mat3(modelMatrix) * objectNormal);`,
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        /* glsl */ `#include <common>
uniform float uWfTime;
uniform float uWfGust;
uniform float uWfDuskGlow;
uniform float uWfPortalPulse;
uniform vec4 uWfRipples[4];
varying vec3 vWfWorldPos;
varying vec3 vWfWorldNormal;

float wfHash(vec2 p) {
  p = fract(p * vec2(127.1, 311.7));
  p += dot(p, p + 34.5);
  return fract(p.x * p.y);
}`,
      )
      .replace(
        "#include <normal_fragment_maps>",
        /* glsl */ `#include <normal_fragment_maps>
vec3 wfRipGrad = vec3(0.0);
if (uWfTime > 0.0) {
  float gustAmp = 0.65 + uWfGust * 1.1;
  // Subtle ambient wind capillary micro-ripples on standing water glaze
  vec2 rw1 = vWfWorldPos.xz * 3.1 + vec2(uWfTime * 1.6, uWfTime * 0.8);
  vec2 rw2 = vWfWorldPos.xz * 6.4 - vec2(uWfTime * 2.2, -uWfTime * 1.3);
  wfRipGrad.x += (cos(rw1.x + sin(rw1.y) * 0.7) * 0.012 + cos(rw2.x - rw2.y * 0.5) * 0.007) * gustAmp;
  wfRipGrad.z += (cos(rw1.y + sin(rw1.x) * 0.7) * 0.012 + sin(rw2.y + rw2.x * 0.5) * 0.007) * gustAmp;

  // 4-slot dispersive circular wave-equation ripples from cursor & clicks
  for (int i = 0; i < 4; i++) {
    vec4 rip = uWfRipples[i];
    if (rip.w > 0.001) {
      float age = uWfTime - rip.z;
      if (age >= 0.0 && age < 3.6) {
        vec2 delta = vWfWorldPos.xz - rip.xy;
        float r = length(delta);
        float front = r - age * 4.6;
        float env = exp(-abs(front) * 2.4) * exp(-age * 1.45) * smoothstep(0.0, 0.15, age) * rip.w;
        vec2 dirXZ = delta / max(r, 0.02);
        float slope = cos(front * 15.0) * env * 0.14;
        wfRipGrad.x += dirXZ.x * slope;
        wfRipGrad.z += dirXZ.y * slope;
      }
    }
  }
  normal = normalize(normal + mat3(viewMatrix) * wfRipGrad);
}`,
      )
      .replace(
        "#include <emissivemap_fragment>",
        /* glsl */ `#include <emissivemap_fragment>
vec3 wfWorldN = normalize(vec3(-wfRipGrad.x * 1.8, 1.0, -wfRipGrad.z * 1.8));
vec3 wfInc = normalize(vWfWorldPos - cameraPosition);
vec3 wfRefl = reflect(wfInc, wfWorldN);
float wfViewCos = max(dot(wfWorldN, -wfInc), 0.0);
float wfFres = pow(1.0 - wfViewCos, 3.4);
vec3 wfAccum = vec3(0.0);

// A) Analytical planar mirror reflection of the 6 glowing overhead portal LED ribs (y = 3.82)
if (wfRefl.y > 0.015) {
  float tSoffit = (3.82 - vWfWorldPos.y) / wfRefl.y;
  if (tSoffit > 0.0 && tSoffit < 36.0) {
    vec3 hitS = vWfWorldPos + wfRefl * tSoffit;
    if (abs(hitS.x) < 2.5 && hitS.z > 2.5 && hitS.z < 7.9) {
      float ribSum = 0.0;
      const float ribZs[6] = float[6](2.8, 3.75, 4.7, 5.65, 6.6, 7.55);
      for (int r = 0; r < 6; r++) {
        float dz = abs(hitS.z - ribZs[r]);
        float wave = 0.8 + 0.2 * sin(uWfPortalPulse - float(r) * 0.75);
        ribSum += (1.0 - smoothstep(0.03, 0.24, dz)) * wave;
      }
      float lateralSoft = 1.0 - smoothstep(1.9, 2.48, abs(hitS.x));
      wfAccum += vec3(1.18, 0.82, 0.44) * ribSum * lateralSoft * (0.28 + wfFres * 0.92);
    }
  }
}

// B) Shimmering vertical reflection of the illuminated tower south curtain wall (z = 4.07)
if (wfRefl.z < -0.02) {
  float tWall = (4.07 - vWfWorldPos.z) / wfRefl.z;
  if (tWall > 0.0 && tWall < 88.0) {
    vec3 hitW = vWfWorldPos + wfRefl * tWall;
    if (abs(hitW.x) < 5.35 && hitW.y > 0.2 && hitW.y < 36.0) {
      vec2 wCell = floor(vec2(hitW.x / 2.65 + 11.3, hitW.y / 1.24));
      vec2 wUv = vec2(fract(hitW.x / 2.65), fract(hitW.y / 1.24));
      float wOcc = step(0.38, wfHash(wCell));
      float wWin = smoothstep(0.14, 0.22, wUv.y) * (1.0 - smoothstep(0.88, 0.96, wUv.y)) *
                   smoothstep(0.04, 0.09, wUv.x) * (1.0 - smoothstep(0.91, 0.96, wUv.x));
      float wKelvin = wfHash(wCell + 3.1);
      vec3 wCol = mix(vec3(1.0, 0.70, 0.36), vec3(0.76, 0.88, 1.0), smoothstep(0.55, 0.92, wKelvin));
      float fadeDist = 1.0 - smoothstep(12.0, 74.0, tWall);
      wfAccum += wCol * wOcc * wWin * (0.22 + wfFres * 0.75) * fadeDist * mix(0.45, 1.2, uWfDuskGlow);
    }
    // Crown safety-orange aviation beacon reflection shimmer
    if (hitW.y > 36.5 && hitW.y < 43.0 && abs(hitW.x) < 1.2) {
      float bGlow = exp(-hitW.x * hitW.x * 1.4 - (hitW.y - 40.5) * (hitW.y - 40.5) * 0.28);
      wfAccum += vec3(1.4, 0.38, 0.14) * bGlow * (0.2 + wfFres * 0.65) * mix(0.4, 1.15, uWfDuskGlow);
    }
  }
}

totalEmissiveRadiance += wfAccum * (0.45 + 0.55 * uWfDuskGlow);`,
      );
  };

  const plazaSlab = new THREE.Mesh(
    new RoundedBoxGeometry(16.4, 0.16, 6.2, 2, 0.03),
    forecourtMat,
  );
  plazaSlab.position.set(0, 0.08, 5.7);
  plazaSlab.receiveShadow = true;
  group.add(plazaSlab);

  // Subtle brass expansion divider joints inset along the wet forecourt walkout axis
  const brassJointGeo = new THREE.BoxGeometry(0.055, 0.015, 6.1);
  for (const jx of [-5.4, -2.7, 2.7, 5.4]) {
    const joint = new THREE.Mesh(brassJointGeo, opts.brassMat);
    joint.position.set(jx, 0.164, 5.7);
    group.add(joint);
  }

  // 2. Architectural Podium Walkout Portal (6 sequential board-formed concrete & brass ribs)
  const ribZs = [2.8, 3.75, 4.7, 5.65, 6.6, 7.55];
  const innerClearW = 5.4;
  const innerClearH = 3.85;
  const pierW = 0.52;
  const ribDepth = 0.34;
  const headerH = 0.54;

  const pierGeo = new RoundedBoxGeometry(pierW, innerClearH, ribDepth, 2, 0.04);
  const headerGeo = new RoundedBoxGeometry(
    innerClearW + pierW * 2,
    headerH,
    ribDepth + 0.08,
    2,
    0.04,
  );
  const linerPierGeo = new THREE.BoxGeometry(0.06, innerClearH - 0.12, ribDepth + 0.03);
  const linerHeaderGeo = new THREE.BoxGeometry(innerClearW + 0.04, 0.06, ribDepth + 0.04);
  const ledCeilGeo = new THREE.BoxGeometry(innerClearW - 0.45, 0.055, 0.095);
  const ledBaseGeo = new THREE.BoxGeometry(0.07, 0.09, ribDepth * 0.85);

  const strips: PortalStripRef[] = [];

  ribZs.forEach((rz, idx) => {
    const ribGroup = new THREE.Group();
    ribGroup.position.set(0, 0.16, rz);

    // West & East concrete portal piers
    const pierWMesh = new THREE.Mesh(pierGeo, opts.concreteMat);
    pierWMesh.position.set(-(innerClearW * 0.5 + pierW * 0.5), innerClearH * 0.5, 0);
    pierWMesh.castShadow = true;
    pierWMesh.receiveShadow = true;
    const pierEMesh = pierWMesh.clone();
    pierEMesh.position.x = innerClearW * 0.5 + pierW * 0.5;
    ribGroup.add(pierWMesh, pierEMesh);

    // Top concrete beam header
    const header = new THREE.Mesh(headerGeo, opts.concreteMat);
    header.position.set(0, innerClearH + headerH * 0.5, 0);
    header.castShadow = true;
    header.receiveShadow = true;
    ribGroup.add(header);

    // Brushed anodized brass inner reveal liners
    const linerW = new THREE.Mesh(linerPierGeo, opts.brassMat);
    linerW.position.set(-innerClearW * 0.5 - 0.03, innerClearH * 0.5, 0);
    const linerE = linerW.clone();
    linerE.position.x = innerClearW * 0.5 + 0.03;
    const linerTop = new THREE.Mesh(linerHeaderGeo, opts.brassMat);
    linerTop.position.set(0, innerClearH - 0.03, 0);
    ribGroup.add(linerW, linerE, linerTop);

    // Sequential recessed 3200K linear LED soffit & wall-grazer base strips (HDR toneMapped: false)
    const stripMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(1.42, 0.98, 0.56),
      toneMapped: false,
      transparent: true,
      opacity: 0.92,
    });
    const ledCeil = new THREE.Mesh(ledCeilGeo, stripMat);
    ledCeil.position.set(0, innerClearH - 0.075, 0);
    const ledLeft = new THREE.Mesh(ledBaseGeo, stripMat);
    ledLeft.position.set(-innerClearW * 0.5 + 0.04, 0.24, 0);
    const ledRight = ledLeft.clone();
    ledRight.position.x = innerClearW * 0.5 - 0.04;
    ribGroup.add(ledCeil, ledLeft, ledRight);

    strips.push({ mat: stripMat, index: idx });
    group.add(ribGroup);
  });

  // Recessed dark soffit canopy roof linking all 6 ribs so walkout reads as a true enclosed tunnel
  const roofDeck = new THREE.Mesh(
    new RoundedBoxGeometry(innerClearW + pierW * 2 + 0.22, 0.18, 5.2, 2, 0.04),
    opts.steelMat,
  );
  roofDeck.position.set(0, 0.16 + innerClearH + headerH + 0.06, 5.18);
  roofDeck.castShadow = true;
  roofDeck.receiveShadow = true;
  group.add(roofDeck);

  // Subtle brass edge fascia running along the portal canopy perimeter
  const fasciaSideGeo = new THREE.BoxGeometry(0.08, 0.14, 5.24);
  for (const sx of [-1, 1]) {
    const fascia = new THREE.Mesh(fasciaSideGeo, opts.brassMat);
    fascia.position.set(
      sx * (innerClearW * 0.5 + pierW + 0.12),
      0.16 + innerClearH + headerH + 0.05,
      5.18,
    );
    group.add(fascia);
  }

  // Dedicated warm 3200K practical PointLight illuminating tunnel interior & spilling out onto forecourt
  const portalLight = new THREE.PointLight(0xffcf96, 18, 16, 1.7);
  portalLight.position.set(0, 3.45, 5.2);
  group.add(portalLight);

  // 3. True 3D Volumetric Spotlight / Floodlight Cones
  const coneRefs: FloodConeRef[] = [];

  const makeConeMat = (hex: string, opacity: number) =>
    new THREE.ShaderMaterial({
      vertexShader: VOL_CONE_VERT,
      fragmentShader: VOL_CONE_FRAG,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.FrontSide,
      uniforms: {
        uColor: { value: new THREE.Color(hex) },
        uOpacity: { value: opacity },
        uTime: { value: 0 },
      },
    });

  // Left & Right architectural facade uplight cones
  const uplightLeftMat = makeConeMat("#ffb86e", 0.11);
  const uplightRightMat = makeConeMat("#ffd29a", 0.10);
  floodConesGroup.add(
    createOrientedCone(
      new THREE.Vector3(-10.5, 1.5, 8.8),
      new THREE.Vector3(-1.6, 17.5, 0.5),
      0.32,
      4.6,
      uplightLeftMat,
    ),
    createOrientedCone(
      new THREE.Vector3(11.0, 1.5, 8.2),
      new THREE.Vector3(1.6, 19.5, 0.5),
      0.32,
      4.8,
      uplightRightMat,
    ),
  );
  coneRefs.push(
    { mat: uplightLeftMat, baseOpacity: 0.11, kind: "uplight" },
    { mat: uplightRightMat, baseOpacity: 0.10, kind: "uplight" },
  );

  // Podium portal threshold outward down-beam
  const portalConeMat = makeConeMat("#ffd8a2", 0.14);
  floodConesGroup.add(
    createOrientedCone(
      new THREE.Vector3(0, 3.82, 7.55),
      new THREE.Vector3(0, 0.16, 10.6),
      1.15,
      3.8,
      portalConeMat,
    ),
  );
  coneRefs.push({ mat: portalConeMat, baseOpacity: 0.14, kind: "portal" });

  // Dual portable site work-lamp tower cones
  const workConeMatA = makeConeMat("#ffd08e", 0.12);
  const workConeMatB = makeConeMat("#ffd08e", 0.12);
  floodConesGroup.add(
    createOrientedCone(
      new THREE.Vector3(-13.4, 5.65, -5.6),
      new THREE.Vector3(-9.8, 0.1, -2.1),
      0.24,
      3.6,
      workConeMatA,
    ),
    createOrientedCone(
      new THREE.Vector3(12.2, 5.65, 6.2),
      new THREE.Vector3(8.5, 0.1, 2.7),
      0.24,
      3.6,
      workConeMatB,
    ),
  );
  coneRefs.push(
    { mat: workConeMatA, baseOpacity: 0.12, kind: "worktower" },
    { mat: workConeMatB, baseOpacity: 0.12, kind: "worktower" },
  );

  const update = (
    activeTime: number,
    gust: number,
    duskGlow: number,
    workTowerActive: number,
    reducedMotion: boolean,
  ) => {
    uWfTime.value = activeTime;
    uWfGust.value = gust;
    uWfDuskGlow.value = duskGlow;
    const pulse = reducedMotion ? 0 : activeTime * 2.4;
    uWfPortalPulse.value = pulse;

    for (let i = 0; i < strips.length; i++) {
      const s = strips[i];
      const wave = reducedMotion ? 1.0 : 0.78 + 0.22 * Math.sin(pulse - s.index * 0.75);
      const gain = (0.55 + duskGlow * 0.85) * wave;
      s.mat.color.setRGB(1.42 * gain, 0.98 * gain, 0.56 * gain);
      s.mat.opacity = 0.68 + duskGlow * 0.3;
    }

    portalLight.intensity = 10 + duskGlow * 22;

    for (let i = 0; i < coneRefs.length; i++) {
      const cone = coneRefs[i];
      cone.mat.uniforms.uTime.value = activeTime;
      if (cone.kind === "worktower") {
        cone.mat.uniforms.uOpacity.value = cone.baseOpacity * workTowerActive;
      } else if (cone.kind === "uplight") {
        cone.mat.uniforms.uOpacity.value =
          cone.baseOpacity * (0.28 + duskGlow * 0.92);
      } else {
        cone.mat.uniforms.uOpacity.value =
          cone.baseOpacity * (0.35 + duskGlow * 0.85);
      }
    }
  };

  const dispose = () => {
    forecourtMat.dispose();
    for (const s of strips) {
      s.mat.dispose();
    }
    for (const c of coneRefs) {
      c.mat.dispose();
    }
    if (opts.extraDisposables) {
      for (const tex of opts.extraDisposables) {
        tex.dispose();
      }
    }
  };

  return {
    group,
    portalLight,
    floodConesGroup,
    forecourtMat,
    uWfTime,
    uWfGust,
    uWfDuskGlow,
    uWfPortalPulse,
    uWfRipples,
    spawnRipple,
    update,
    dispose,
  };
}
