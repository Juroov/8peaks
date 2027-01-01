import * as THREE from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { Lensflare, LensflareElement } from "three/addons/objects/Lensflare.js";
import { disposeObject3D } from "@/lib/three/dispose";
import {
  applyAnisotropicMetalShader,
  applyArchitecturalWeathering,
  applySolarCellOpticalShader,
  createArchitecturalEnvMap,
  createBrushedSteelTextures,
  createConcreteTextures,
  createContactShadowTexture,
  createLensFlareTextures,
  createPavementTextures,
  createSoilGravelTextures,
  createSolarPanelPbrTextures,
  type ArchitecturalWeatheringUniforms,
  type ElevationScanUniforms,
  type StructuralResponseUniforms,
} from "@/lib/three/materials";
import {
  buildTectonicEnvelope,
  type BuildingEnvelopeController,
} from "@/lib/three/buildingEnvelope";
import { BuildingPhysicsSystem } from "@/lib/three/buildingPhysics";
import { createCinemaPipeline, type CinemaPipeline } from "@/lib/three/postprocessing";
import { loadOptionalGlb } from "@/lib/three/glbLoader";
import {
  buildPortalAndForecourt,
  type WetForecourtController,
} from "@/lib/three/portalAndForecourt";
import {
  CameraGimbalRig,
  VantagePinProjector,
  VerletCableSystem,
} from "@/lib/three/physicsWorld";
import {
  TIER_ELEVATION_BANDS,
  VANTAGE_STATIONS,
  getActiveVantage,
  getHighlightedTier,
  publishVantageHudFrame,
  subscribeActiveVantage,
  subscribeHighlightedTier,
  type TierId,
  type VantageId,
} from "@/lib/scrollContinuum";

export interface TimelapseTelemetry {
  phase: 0 | 1 | 2 | 3;
  day: number;
  elevationLabel: string;
}

export interface TowerTimelapseSceneOptions {
  canvas: HTMLCanvasElement;
  container: HTMLElement;
  reducedMotion?: boolean;
  initialProgress?: number;
  getProgress?: () => number;
  onTelemetry?: (data: TimelapseTelemetry) => void;
  onContextLost?: () => void;
  onReady?: () => void;
}

interface CraneRig {
  group: THREE.Group;
  mastGroup: THREE.Group;
  slewGroup: THREE.Group;
  trolleyGroup: THREE.Group;
  hookCable: THREE.Mesh;
  hookBlock: THREE.Group;
  beaconMat: THREE.MeshStandardMaterial;
  cabGlowMat: THREE.MeshBasicMaterial;
  aoDecal: THREE.Mesh;
  baseAngle: number;
  slewDir: number;
  phaseOffset: number;
  mastScaleBase: number;
  // Pendulum physics state (hook swing in-plane along jib `x` and out-of-plane `z`)
  swingX: number;
  swingVX: number;
  swingZ: number;
  swingVZ: number;
  prevTrolleyX: number;
  prevTrolleyVx: number;
  prevSlew: number;
  prevSlewRate: number;
  physicsPrimed: boolean;
}

interface SlabMeta {
  y: number;
  sx: number;
  sz: number;
  sy: number;
}

interface ColumnMeta {
  x: number;
  z: number;
  floor: number;
}

interface MullionMeta {
  x: number;
  z: number;
  rotY: number;
  floor: number;
  isHorizontal: boolean;
  width: number;
}

interface TrafficVehicleMeta {
  laneZ: number;
  dir: 1 | -1;
  speed: number;
  phase: number;
  length: number;
}

const TOTAL_FLOORS = 28;
const FLOOR_HEIGHT = 1.24;
const PIT_DEPTH = 5.6;
const PIT_WIDTH = 17.6;
const PIT_LENGTH = 13.8;
const TOWER_W = 10.6;
const TOWER_D = 8.0;
const TOWER_HEIGHT = TOTAL_FLOORS * FLOOR_HEIGHT;

const SKY_VERT = /* glsl */ `
  varying vec3 vWorldDir;
  void main() {
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWorldDir = normalize(position);
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

const SKY_FRAG = /* glsl */ `
  uniform vec3 uSunDir;
  uniform float uTime;
  uniform float uMorning;
  uniform float uGolden;
  uniform float uDusk;
  uniform vec3 uHorizonColor;
  varying vec3 vWorldDir;

  float hash21(vec2 p) {
    p = fract(p * vec2(123.34, 456.21));
    p += dot(p, p + 45.32);
    return fract(p.x * p.y);
  }

  float noise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    float a = hash21(i);
    float b = hash21(i + vec2(1.0, 0.0));
    float c = hash21(i + vec2(0.0, 1.0));
    float d = hash21(i + vec2(1.0, 1.0));
    return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
  }

  float fbm(vec2 p) {
    float v = 0.0;
    float amp = 0.5;
    mat2 rot = mat2(0.8, 0.6, -0.6, 0.8);
    for (int i = 0; i < 4; i++) {
      v += amp * noise(p);
      p = rot * p * 2.05 + vec2(17.1, 31.7);
      amp *= 0.5;
    }
    return v;
  }

  void main() {
    vec3 dir = normalize(vWorldDir);
    vec3 sunDir = normalize(uSunDir);
    float h = clamp(dir.y, -0.08, 1.0);
    float sunDot = max(dot(dir, sunDir), 0.0);

    // Richer Rayleigh zenith-to-horizon gradient with subtle ozone twilight absorption
    vec3 dawnZenith = vec3(0.056, 0.098, 0.192);
    vec3 dayZenith = vec3(0.072, 0.228, 0.485);
    vec3 goldenZenith = vec3(0.068, 0.118, 0.295);
    vec3 duskZenith = vec3(0.014, 0.028, 0.078);

    vec3 zenith = mix(dawnZenith, dayZenith, uMorning);
    zenith = mix(zenith, goldenZenith, uGolden);
    zenith = mix(zenith, duskZenith, uDusk);

    float rayleighCurve = pow(max(h, 0.0), 0.46);
    vec3 col = mix(uHorizonColor, zenith, rayleighCurve);

    // Chappuis ozone band enhancing rich cobalt zenith & warm apricot-rose horizon during dusk
    float ozoneBand = exp(-pow((max(h, 0.0) - 0.24) * 4.2, 2.0));
    col = mix(col, col * vec3(0.76, 0.88, 1.24), ozoneBand * (0.28 + uDusk * 0.34));

    // Subtle twilight Belt-of-Venus rose/violet atmospheric band around horizon
    float beltBand = exp(-pow((max(h, 0.0) - 0.11) * 7.5, 2.0));
    vec3 beltCol = mix(vec3(0.58, 0.34, 0.40), vec3(0.30, 0.22, 0.48), uDusk);
    col += beltCol * beltBand * (uGolden * 0.30 + uDusk * 0.22);

    // Physical dual-lobe Henyey-Greenstein Mie forward-scattering horizon haze
    float horizonBand = exp(-max(h, 0.0) * 5.6);
    float broadHorizon = exp(-max(h, 0.0) * 2.3);
    float g1 = 0.76;
    float g2 = -0.35;
    float cosT = clamp(dot(dir, sunDir), -1.0, 1.0);
    float hgForward = (1.0 - g1 * g1) / pow(max(1.0 + g1 * g1 - 2.0 * g1 * cosT, 0.04), 1.5);
    float hgBack = (1.0 - g2 * g2) / pow(max(1.0 + g2 * g2 - 2.0 * g2 * cosT, 0.04), 1.5);
    float miePhase = clamp(hgForward * 0.12 + hgBack * 0.08, 0.0, 2.4);
    float mieStrength = mix(0.36, 1.18, uGolden) * (1.0 - uDusk * 0.68);
    vec3 mieCol = mix(vec3(0.92, 0.74, 0.56), vec3(1.28, 0.58, 0.22), uGolden);
    col += mieCol * miePhase * horizonBand * mieStrength;
    col += mix(vec3(0.45, 0.52, 0.65), vec3(0.76, 0.39, 0.24), uGolden) * broadHorizon * 0.13 * (1.0 - uDusk * 0.62);

    // HDR solar disc & crisp corona aureole (triggers selective AgX + mipmap bloom + halation)
    float discMask = smoothstep(0.9984, 0.9996, sunDot) * smoothstep(-0.02, 0.06, dir.y);
    float aureole = pow(sunDot, 48.0) * smoothstep(-0.04, 0.14, dir.y);
    float sunVis = (1.0 - uDusk * 0.90);
    col += mix(vec3(1.28, 1.10, 0.92), vec3(1.60, 0.82, 0.36), uGolden) * (aureole * 0.85 + discMask * 5.0) * sunVis;

    // Two-layer atmospheric clouds: high-altitude wispy cirrus + 6-step volumetric raymarched cumulus shell
    if (dir.y > 0.015) {
      // 1) High-altitude cirrus wisps catching high sun even into blue hour
      vec2 cirrusUv = dir.xz / (dir.y + 0.34);
      vec2 warp = vec2(
        fbm(cirrusUv * 0.9 + vec2(uTime * 0.004, 1.7)),
        fbm(cirrusUv * 0.9 + vec2(-2.3, uTime * 0.003))
      );
      float cirrusRaw = fbm(vec2(cirrusUv.x * 2.4 + warp.x * 0.85, cirrusUv.y * 0.75 + warp.y * 0.55) + vec2(uTime * 0.005, 0.0));
      float cirrusFade = smoothstep(0.06, 0.28, dir.y) * (1.0 - smoothstep(0.58, 0.98, dir.y));
      float cirrusDens = smoothstep(0.54, 0.84, cirrusRaw) * cirrusFade * 0.34;
      vec3 cirrusCol = mix(vec3(0.76, 0.82, 0.92), vec3(1.22, 0.70, 0.44), uGolden);
      cirrusCol = mix(cirrusCol, vec3(0.28, 0.32, 0.48), uDusk);
      col = mix(col, cirrusCol, cirrusDens);

      // 2) 6-step volumetric raymarch through elevated cumulus shell (hMin=0.08, hMax=0.24)
      float hMin = 0.08;
      float hMax = 0.24;
      float invDirY = 1.0 / max(dir.y, 0.055);
      float tStart = hMin * invDirY;
      float tEnd = hMax * invDirY;
      float dtCloud = (tEnd - tStart) / 6.0;
      vec2 drift = vec2(uTime * 0.009, -uTime * 0.0045);
      vec2 sunHoriz = normalize(sunDir.xz + vec2(0.0001));

      vec3 cloudShadow = mix(vec3(0.18, 0.23, 0.34), vec3(0.40, 0.49, 0.63), uMorning);
      cloudShadow = mix(cloudShadow, vec3(0.20, 0.16, 0.26), uGolden);
      cloudShadow = mix(cloudShadow, vec3(0.048, 0.068, 0.118), uDusk);

      vec3 cloudLit = mix(vec3(1.02, 0.89, 0.76), vec3(1.36, 0.72, 0.34), uGolden);
      cloudLit = mix(cloudLit, vec3(0.24, 0.30, 0.48), uDusk * 0.82);

      float transmittance = 1.0;
      vec3 cloudAccum = vec3(0.0);
      float silverLining = pow(sunDot, 4.0) * (1.0 - uDusk * 0.82);
      float horizonFade = smoothstep(0.025, 0.18, dir.y) * (1.0 - smoothstep(0.62, 0.98, dir.y));

      for (int i = 0; i < 6; i++) {
        float hFrac = (float(i) + 0.5) / 6.0;
        float tSample = tStart + dtCloud * (float(i) + 0.5);
        vec2 cPos = dir.xz * tSample * 0.62 + drift;
        float baseN = fbm(cPos * 1.15);
        float detailN = fbm(cPos * 2.55 - drift * 0.6);
        // Rounded cumulus profile: fuller in middle, feathered at base & anvil top
        float heightShape = smoothstep(0.0, 0.28, hFrac) * (1.0 - smoothstep(0.55, 1.0, hFrac));
        float stepDens = smoothstep(0.44, 0.76, baseN * 0.70 + detailN * 0.30) * heightShape;

        if (stepDens > 0.005) {
          // 2-step directional self-shadow march toward the sun
          float s1 = smoothstep(0.44, 0.76, fbm((cPos + sunHoriz * 0.11) * 1.15));
          float s2 = smoothstep(0.44, 0.76, fbm((cPos + sunHoriz * 0.26) * 1.15));
          float sunOptical = (s1 + s2) * 0.72;
          float sunTrans = exp(-sunOptical * 1.65);

          // Beer-Lambert powder effect giving dark edges & bright sculpted sunlit tops
          float powder = 1.0 - exp(-stepDens * 2.2);
          float litMix = clamp(sunTrans * mix(0.65, 1.15, hFrac) + silverLining * 0.42 * powder, 0.0, 1.0);
          vec3 sampleCol = mix(cloudShadow, cloudLit, litMix);

          float alphaStep = (1.0 - exp(-stepDens * 0.85)) * horizonFade;
          cloudAccum += transmittance * sampleCol * alphaStep;
          transmittance *= (1.0 - alphaStep);
          if (transmittance < 0.04) break;
        }
      }

      col = col * transmittance + cloudAccum;
    }

    // Subtle high-altitude stars during blue-hour twilight
    if (uDusk > 0.15 && dir.y > 0.1) {
      vec2 starGrid = floor(dir.xz / max(dir.y, 0.15) * 95.0);
      float sRand = hash21(starGrid);
      float starMask = step(0.9965, sRand) * smoothstep(0.12, 0.55, dir.y);
      float twinkle = 0.7 + 0.3 * sin(uTime * 1.4 + sRand * 120.0);
      col += vec3(0.85, 0.90, 1.08) * starMask * uDusk * 0.95 * twinkle;
    }

    // Layered distant Philippine mountain ridges fading seamlessly into aerial horizon haze
    float ang = atan(dir.z, dir.x);
    float farRidge =
      0.044 +
      sin(ang * 2.0 + 1.4) * 0.020 +
      sin(ang * 5.0 - 0.8) * 0.011 +
      sin(ang * 11.0 + 1.9) * 0.005;
    if (dir.y < farRidge && dir.y > -0.04) {
      float farAlpha = 1.0 - smoothstep(farRidge - 0.009, farRidge, dir.y);
      vec3 farCol = mix(uHorizonColor * 0.78, vec3(0.06, 0.08, 0.13), 0.25 + uDusk * 0.32);
      col = mix(col, farCol, farAlpha * 0.62);
    }

    float nearRidge =
      0.028 +
      sin(ang * 3.0 + 0.6) * 0.015 +
      sin(ang * 7.0 - 1.2) * 0.008 +
      sin(ang * 13.0 + 2.4) * 0.004;
    if (dir.y < nearRidge && dir.y > -0.04) {
      float nearAlpha = 1.0 - smoothstep(nearRidge - 0.006, nearRidge, dir.y);
      vec3 nearCol = mix(uHorizonColor * 0.54, vec3(0.028, 0.036, 0.054), 0.42 + uDusk * 0.30);
      col = mix(col, nearCol, nearAlpha * 0.84);
    }

    if (dir.y < 0.0) {
      col = mix(col, uHorizonColor * 0.48, clamp(-dir.y * 8.0, 0.0, 1.0));
    }

    gl_FragColor = vec4(col, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

const GODRAY_VERT = /* glsl */ `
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

const GODRAY_FRAG = /* glsl */ `
  uniform float uOpacity;
  uniform float uTime;
  uniform vec3 uColor;
  varying vec2 vUv;
  varying vec3 vViewNormal;
  varying vec3 vViewDir;

  float grHash(vec2 p) {
    return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
  }
  float grNoise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(
      mix(grHash(i), grHash(i + vec2(1.0, 0.0)), f.x),
      mix(grHash(i + vec2(0.0, 1.0)), grHash(i + vec2(1.0, 1.0)), f.x),
      f.y
    );
  }
  float grFbm(vec2 p) {
    float v = 0.0;
    float a = 0.5;
    for (int i = 0; i < 3; i++) {
      v += a * grNoise(p);
      p = p * 2.12 + vec2(5.3, 1.9);
      a *= 0.5;
    }
    return v;
  }

  void main() {
    float across = pow(max(sin(vUv.x * 3.14159265), 0.0), 2.1);
    float along = smoothstep(0.0, 0.24, vUv.y) * (1.0 - smoothstep(0.18, 1.0, vUv.y));
    // Smooth grazing fade so orbiting never reveals hard plane edges
    float viewFade = pow(abs(dot(normalize(vViewNormal), normalize(vViewDir))), 1.55);
    // Domain-warped organic volumetric light shafts
    vec2 uvWarp = vec2(vUv.x * 5.2, vUv.y * 1.4 - uTime * 0.025);
    float w = grFbm(uvWarp + vec2(uTime * 0.015, 0.0));
    float shafts = smoothstep(0.28, 0.84, grFbm(vec2(vUv.x * 6.8 + w * 0.9, vUv.y * 0.85)));
    float alpha = across * along * viewFade * (0.35 + 0.65 * shafts) * uOpacity;
    gl_FragColor = vec4(uColor * alpha, alpha);
  }
`;

const MIST_VERT = /* glsl */ `
  varying vec2 vXZ;
  void main() {
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vXZ = wp.xz;
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

const MIST_FRAG = /* glsl */ `
  uniform float uTime;
  uniform vec2 uWind;
  uniform float uStrength;
  uniform float uScale;
  uniform float uDuskGlow;
  uniform vec3 uColor;
  varying vec2 vXZ;

  float mHash(vec2 p) {
    p = fract(p * vec2(123.34, 456.21));
    p += dot(p, p + 45.32);
    return fract(p.x * p.y);
  }
  float mNoise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(mHash(i), mHash(i + vec2(1.0, 0.0)), f.x),
               mix(mHash(i + vec2(0.0, 1.0)), mHash(i + vec2(1.0, 1.0)), f.x), f.y);
  }
  float mFbm(vec2 p) {
    float v = 0.0;
    float a = 0.5;
    for (int i = 0; i < 4; i++) {
      v += a * mNoise(p);
      p = p * 2.07 + vec2(11.3, 4.7);
      a *= 0.5;
    }
    return v;
  }

  void main() {
    // Wind-advected, domain-warped fBm so ground mist drifts and shears like real thermal fog
    vec2 q = vXZ * uScale + uWind * uTime;
    vec2 warp = vec2(mFbm(q + 3.1), mFbm(q + 7.7)) - 0.5;
    float d = mFbm(q + warp * 1.6);
    float density = smoothstep(0.38, 0.82, d);
    float radial = 1.0 - smoothstep(22.0, 64.0, length(vXZ));
    // Clear a soft hole around the site core so the tower base stays crisp
    float core = smoothstep(4.0, 16.0, length(vXZ));
    float alpha = density * radial * core * uStrength;

    // Practical Mie forward-scatter glow catching the 6 roadway lamps & illuminated plaza at dusk
    float lampScatter = 0.0;
    const float lampX[6] = float[6](-16.0, -9.6, -3.2, 3.2, 9.6, 16.0);
    for (int i = 0; i < 6; i++) {
      float dx = vXZ.x - lampX[i];
      float dz = vXZ.y - 10.6;
      lampScatter += exp(-(dx * dx + dz * dz) * 0.045);
    }
    float plazaDx = vXZ.x;
    float plazaDz = vXZ.y - 6.2;
    lampScatter += exp(-(plazaDx * plazaDx * 0.025 + plazaDz * plazaDz * 0.055)) * 1.35;
    vec3 mistCol = uColor + vec3(1.15, 0.68, 0.30) * clamp(lampScatter * 0.65, 0.0, 1.4) * uDuskGlow;
    gl_FragColor = vec4(mistCol, alpha);
  }
`;

const DUST_VERT = /* glsl */ `
  attribute float aPhase;
  uniform float uTime;
  uniform float uGust;
  uniform vec2 uWindVec;
  uniform vec3 uCursorGroundPos;
  uniform float uCursorImpulse;
  varying float vAlpha;
  void main() {
    vec3 p = position;
    // Buoyant rise + wind advection (gust-scaled) with turbulent eddies, wrapped into the volume
    float windSpeed = 0.55 + uGust * 1.9;
    p.y += mod(uTime * 0.38 + aPhase * 12.0, 32.0) - 16.0;
    p.x = mod(p.x + 28.0 + uWindVec.x * uTime * windSpeed, 56.0) - 28.0;
    p.z = mod(p.z + 21.0 + uWindVec.y * uTime * windSpeed, 42.0) - 21.0;
    p.x += sin(uTime * 0.9 + aPhase * 6.28 + p.y * 0.4) * (0.5 + uGust * 0.9);
    p.z += cos(uTime * 0.7 + aPhase * 4.71 + p.x * 0.3) * (0.4 + uGust * 0.7);
    p.y += sin(uTime * 1.7 + aPhase * 17.0) * 0.18 * (0.4 + uGust);
    // Subtle 3D cursor aerodynamic repulsion field parting dust motes
    if (uCursorImpulse > 0.01) {
      vec3 diff = p - uCursorGroundPos;
      float d = length(diff);
      float push = (1.0 - smoothstep(0.0, 7.5, d)) * uCursorImpulse * 2.2;
      p += (diff / max(d, 0.25)) * push;
    }
    vec4 mvPos = modelViewMatrix * vec4(p, 1.0);
    gl_Position = projectionMatrix * mvPos;
    gl_PointSize = clamp(42.0 / max(-mvPos.z, 2.0), 1.5, 5.5);
    float edgeY = smoothstep(0.5, 5.0, p.y) * (1.0 - smoothstep(26.0, 34.0, p.y));
    vAlpha = edgeY * (0.28 + 0.22 * sin(uTime * 0.8 + aPhase * 9.0));
  }
`;

const DUST_FRAG = /* glsl */ `
  uniform vec3 uColor;
  uniform float uOpacity;
  varying float vAlpha;
  void main() {
    float d = length(gl_PointCoord - 0.5);
    float mask = 1.0 - smoothstep(0.05, 0.5, d);
    gl_FragColor = vec4(uColor, mask * vAlpha * uOpacity);
  }
`;

function clamp01(v: number): number {
  return Math.max(0, Math.min(1, v));
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp01((x - edge0) / (edge1 - edge0));
  return t * t * (3 - 2 * t);
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

export function computeTimelapseTelemetry(progress: number): TimelapseTelemetry {
  const p = clamp01(progress);

  if (p < 0.28) {
    const local = p / 0.28;
    return { phase: 0, day: Math.round(lerp(0, 28, local)), elevationLabel: "EL +48M · SOLAR PV" };
  }

  if (p < 0.56) {
    const local = (p - 0.28) / 0.28;
    return { phase: 1, day: Math.round(lerp(29, 56, local)), elevationLabel: "EL +28M · ENVELOPE" };
  }

  if (p < 0.82) {
    const local = (p - 0.56) / 0.26;
    return { phase: 2, day: Math.round(lerp(57, 82, local)), elevationLabel: "EL +12M · STRUCTURE" };
  }

  const local = clamp01((p - 0.82) / 0.16);
  const pct = Math.min(100, Math.round(lerp(83, 100, local)));
  return {
    phase: 3,
    day: pct,
    elevationLabel: "EL ±00M · GROUND & PCCP",
  };
}

export class TowerTimelapseScene {
  private readonly canvas: HTMLCanvasElement;
  private readonly container: HTMLElement;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene: THREE.Scene;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly pipeline: CinemaPipeline;
  private readonly getProgress?: () => number;
  private readonly onTelemetry?: (data: TimelapseTelemetry) => void;
  private readonly onContextLost?: () => void;
  private readonly onReady?: () => void;
  private readyFired = false;

  // Shared elevation laser-datum scan uniforms driven by Anatomy tier hover / Vantage pin hover
  private readonly elevationScanUniforms: ElevationScanUniforms = {
    uScanY: { value: 24.0 },
    uScanHalfHeight: { value: 4.5 },
    uScanStrength: { value: 0.0 },
    uScanTime: { value: 0.0 },
  };
  // Shared Euler-Bernoulli cantilever modal sway & 28 m/s elastic structural shear-wave uniforms
  private readonly structuralUniforms: StructuralResponseUniforms = {
    uModalDrift: { value: new THREE.Vector2(0, 0) },
    uWaveOriginY: { value: 18.0 },
    uWaveAge: { value: 10.0 },
    uWaveAmp: { value: 0.0 },
  };
  private readonly solarOpticalUniforms = {
    uTime: { value: 0.0 },
  };
  private targetScanY = 24.0;
  private targetScanHalf = 4.5;
  private targetScanStrength = 0.0;

  // Halden-inspired spatial & structural building subsystems
  private readonly forecourtController: WetForecourtController;
  private readonly buildingEnvelope: BuildingEnvelopeController;
  private readonly buildingPhysics: BuildingPhysicsSystem;
  private readonly cableSystem: VerletCableSystem;
  private readonly gimbalRig = new CameraGimbalRig();
  private readonly pinProjector = new VantagePinProjector();
  private readonly raycaster = new THREE.Raycaster();
  private readonly groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -0.16);
  private readonly rayNdc = new THREE.Vector2();
  private readonly cursorGroundPos = new THREE.Vector3(0, -100, 0);
  private readonly prevCursorGroundPos = new THREE.Vector3(0, -100, 0);
  private readonly cursorGroundHit = new THREE.Vector3();
  private cursorGroundValid = false;
  private cursorImpulse = 0;
  private lastWakeRippleTime = -10;
  private prevPointerNormX = 0;
  private prevPointerNormY = 0;
  private pointerVelX = 0;
  private pointerVelY = 0;
  private scrollSlewOffset = 0;
  private unsubActiveVantage: (() => void) | null = null;
  private unsubHighlightedTier: (() => void) | null = null;

  private readonly envMap: THREE.Texture;
  private readonly extraTextures: THREE.Texture[] = [];
  private readonly fog: THREE.FogExp2;
  private readonly bgColor = new THREE.Color("#131924");

  // Sky, volumetric god-rays, optical lensflare & dust motes
  private readonly skyMat: THREE.ShaderMaterial;
  private readonly godRayGroup: THREE.Group;
  private readonly godRayMat: THREE.ShaderMaterial;
  private readonly lensflare: Lensflare;
  private readonly dustPoints: THREE.Points;
  private readonly dustMat: THREE.ShaderMaterial;

  // Curtain-wall 3D interior parallax, foliage wind & urban facade shader uniforms
  private readonly facadeParallaxUniforms = {
    uRoomGlow: { value: 0.0 },
    uTime: { value: 0.0 },
  };
  private readonly foliageWindUniforms = {
    uWindTime: { value: 0.0 },
    uGust: { value: 0.0 },
    uCursorGroundPos: { value: new THREE.Vector3(0, -100, 0) },
    uCursorImpulse: { value: 0.0 },
  };

  // Physics state
  private frameDt = 0;
  private progressVel = 0;
  private windGust = 0;
  private readonly mistGroup: THREE.Group;
  private readonly mistMat: THREE.ShaderMaterial;
  private readonly physDir = new THREE.Vector3();
  private readonly physQuat = new THREE.Quaternion();
  private readonly physDown = new THREE.Vector3(0, -1, 0);
  private readonly cityFacadeUniforms = {
    uDuskGlow: { value: 0.0 },
  };
  private readonly wetRoadUniforms = {
    uWrTime: { value: 0.0 },
    uWrGust: { value: 0.0 },
    uWrDuskGlow: { value: 0.0 },
  };
  private roadAwUniforms: ArchitecturalWeatheringUniforms | null = null;

  // Horizon/lighting palette tuned for cinematic dusk blending seamlessly into #0c0e12
  private readonly dawnHorizon = new THREE.Color("#3c4b62");
  private readonly morningHorizon = new THREE.Color("#637fa2");
  private readonly goldenHorizon = new THREE.Color("#9e5838");
  private readonly duskHorizon = new THREE.Color("#0c0e12");

  private readonly dawnSunColor = new THREE.Color("#d0dff0");
  private readonly morningSunColor = new THREE.Color("#fff7eb");
  private readonly goldenSunColor = new THREE.Color("#ffa454");
  private readonly duskSunColor = new THREE.Color("#6682b8");

  private readonly dawnHemiSky = new THREE.Color("#7387a6");
  private readonly goldenHemiSky = new THREE.Color("#de9d6e");
  private readonly duskHemiSky = new THREE.Color("#223054");

  private readonly tmpColor = new THREE.Color();
  private readonly tmpColor2 = new THREE.Color();
  private readonly tmpObj = new THREE.Object3D();
  private readonly tmpVec = new THREE.Vector3();
  private readonly tmpTarget = new THREE.Vector3();
  private readonly tmpTanPrev = new THREE.Vector3();
  private readonly tmpTanNext = new THREE.Vector3();
  private readonly tmpSunDir = new THREE.Vector3();
  private readonly camRight = new THREE.Vector3();
  private readonly camForward = new THREE.Vector3();
  private readonly worldUp = new THREE.Vector3(0, 1, 0);

  private readonly sunLight: THREE.DirectionalLight;
  private readonly rimLight: THREE.DirectionalLight;
  private readonly hemiLight: THREE.HemisphereLight;
  private readonly facadeUplightLeft: THREE.SpotLight;
  private readonly facadeUplightRight: THREE.SpotLight;
  private readonly podiumAccentSpot: THREE.SpotLight;
  private readonly workTowerLightA: THREE.PointLight;
  private readonly workTowerLightB: THREE.PointLight;
  private readonly pitLight: THREE.PointLight;
  private readonly plazaLight: THREE.PointLight;
  private readonly roadLampLeft: THREE.PointLight;
  private readonly roadLampRight: THREE.PointLight;
  private readonly crownLight: THREE.PointLight;

  // Procedural assembly references
  private readonly proceduralRoot = new THREE.Group();
  private readonly towerGroup = new THREE.Group();
  private readonly towerAoDecal: THREE.Mesh;
  private readonly matFoundation: THREE.Mesh;
  private readonly coreGroup: THREE.Group;
  private readonly coreMesh: THREE.Mesh;
  private readonly slabsMesh: THREE.InstancedMesh;
  private readonly slabMeta: SlabMeta[] = [];
  private readonly spandrelsMesh: THREE.InstancedMesh;
  private readonly columnsMesh: THREE.InstancedMesh;
  private readonly columnMeta: ColumnMeta[] = [];
  private readonly facadeMesh: THREE.Mesh;
  private readonly facadeMat: THREE.MeshPhysicalMaterial;
  private readonly mullionsMesh: THREE.InstancedMesh;
  private readonly mullionMeta: MullionMeta[] = [];
  private readonly jumpFormGroup: THREE.Group;
  private readonly jumpFormGlowMat: THREE.MeshBasicMaterial;
  private readonly crownGroup: THREE.Group;
  private readonly beaconMat: THREE.MeshStandardMaterial;
  private readonly plazaGlowGroup: THREE.Group;
  private readonly roadLampsGroup: THREE.Group;
  private readonly fieldOfficeGlowMat: THREE.MeshBasicMaterial;
  private readonly barrierBeaconMat: THREE.MeshStandardMaterial;
  private readonly workTowersGroup: THREE.Group;
  private readonly safetyFenceGroup: THREE.Group;
  private readonly mspvRowGroups: THREE.Group[] = [];
  private readonly mspvAoDecals: THREE.Mesh[] = [];
  private readonly rooftopSolarGroup: THREE.Group;
  private readonly cranes: CraneRig[] = [];
  private readonly cityWindowsMat: THREE.MeshStandardMaterial;
  private readonly cityRoofBeaconMat: THREE.MeshStandardMaterial;
  private readonly trafficGroup: THREE.Group;
  private readonly headlightMesh: THREE.InstancedMesh;
  private readonly taillightMesh: THREE.InstancedMesh;
  private readonly headReflectMesh: THREE.InstancedMesh;
  private readonly tailReflectMesh: THREE.InstancedMesh;
  private readonly headlightMat: THREE.MeshBasicMaterial;
  private readonly taillightMat: THREE.MeshBasicMaterial;
  private readonly headReflectMat: THREE.MeshBasicMaterial;
  private readonly tailReflectMat: THREE.MeshBasicMaterial;
  private readonly trafficVehicles: TrafficVehicleMeta[] = [];

  private glbGroup: THREE.Group | null = null;
  private staticBuildingInitialized = false;

  private readonly cameraCurve: THREE.CatmullRomCurve3;
  private readonly targetCurve: THREE.CatmullRomCurve3;

  private targetProgress: number;
  private currentProgress: number;
  private reducedMotion: boolean;
  private pointerX = 0;
  private pointerY = 0;
  private smoothPointerX = 0;
  private smoothPointerY = 0;
  private elapsed = 0;
  private lastTime = 0;
  private rafId: number | null = null;
  private isVisible = true;
  private isPageVisible = true;
  private disposed = false;
  private lastTelemetryKey = "";

  private readonly resizeObserver: ResizeObserver;
  private readonly intersectionObserver: IntersectionObserver;
  private readonly handleVisibilityChange: () => void;
  private readonly handlePointerMove: (e: PointerEvent) => void;
  private readonly handleContextLost: (e: Event) => void;

  constructor(options: TowerTimelapseSceneOptions) {
    this.canvas = options.canvas;
    this.container = options.container;
    this.reducedMotion = Boolean(options.reducedMotion);
    this.targetProgress = clamp01(options.initialProgress ?? 0);
    this.currentProgress = this.targetProgress;
    this.getProgress = options.getProgress;
    this.onTelemetry = options.onTelemetry;
    this.onContextLost = options.onContextLost;
    this.onReady = options.onReady;

    const isMobile = window.innerWidth < 768;

    this.renderer = new THREE.WebGLRenderer({
      canvas: this.canvas,
      antialias: !isMobile,
      alpha: false,
      powerPreference: "high-performance",
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, isMobile ? 1.5 : 2));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.06;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;

    this.scene = new THREE.Scene();
    this.scene.background = this.bgColor;
    this.fog = new THREE.FogExp2("#45546c", 0.0085);
    this.scene.fog = this.fog;

    this.envMap = createArchitecturalEnvMap(this.renderer, "dusk");
    this.scene.environment = this.envMap;

    const width = Math.max(1, this.container.clientWidth);
    const height = Math.max(1, this.container.clientHeight);
    this.camera = new THREE.PerspectiveCamera(38, width / height, 0.5, 290);
    this.renderer.setSize(width, height, false);

    // Cinema Postprocessing Pipeline (N8AO + Mipmap Bloom + SMAA + Blender 4 AgX + Vignette)
    this.pipeline = createCinemaPipeline({
      renderer: this.renderer,
      scene: this.scene,
      camera: this.camera,
      width,
      height,
      isMobile,
      mode: "timelapse",
    });

    // Atmospheric sky dome
    this.skyMat = new THREE.ShaderMaterial({
      vertexShader: SKY_VERT,
      fragmentShader: SKY_FRAG,
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      uniforms: {
        uSunDir: { value: new THREE.Vector3(0.6, 0.4, 0.5).normalize() },
        uTime: { value: 0 },
        uMorning: { value: 0 },
        uGolden: { value: 0 },
        uDusk: { value: 0 },
        uHorizonColor: { value: this.dawnHorizon.clone() },
      },
    });
    const skyDome = new THREE.Mesh(new THREE.SphereGeometry(215, 48, 32), this.skyMat);
    skyDome.renderOrder = -10;
    this.scene.add(skyDome);

    // Subtle volumetric golden-hour god-rays streaming across tower & cranes
    const { group: godRayGroup, mat: godRayMat } = this.buildVolumetricGodRays();
    this.godRayGroup = godRayGroup;
    this.godRayMat = godRayMat;
    this.scene.add(this.godRayGroup);

    // Sunlit atmospheric dust motes (hidden when reducedMotion is true)
    const { points: dustPoints, mat: dustMat } = this.buildAtmosphericDust();
    this.dustPoints = dustPoints;
    this.dustMat = dustMat;
    this.dustPoints.visible = !this.reducedMotion;
    this.scene.add(this.dustPoints);

    // Wind-advected low ground mist banks
    const { group: mistGroup, mat: mistMat } = this.buildGroundMist();
    this.mistGroup = mistGroup;
    this.mistMat = mistMat;
    this.scene.add(this.mistGroup);

    // Lighting rig with tight high-resolution soft shadows
    this.hemiLight = new THREE.HemisphereLight(0x7387a6, 0x1a1e26, 0.78);
    this.scene.add(this.hemiLight);

    this.sunLight = new THREE.DirectionalLight(0xd0dff0, 2.35);
    this.sunLight.position.set(28, 18, 22);
    this.sunLight.castShadow = true;
    const shadowSize = isMobile ? 1024 : 2048;
    this.sunLight.shadow.mapSize.set(shadowSize, shadowSize);
    this.sunLight.shadow.camera.near = 4;
    this.sunLight.shadow.camera.far = 115;
    const d = 26;
    this.sunLight.shadow.camera.left = -d;
    this.sunLight.shadow.camera.right = d;
    this.sunLight.shadow.camera.top = 44;
    this.sunLight.shadow.camera.bottom = -14;
    this.sunLight.shadow.bias = -0.00035;
    this.sunLight.shadow.normalBias = 0.025;
    this.sunLight.shadow.radius = 3.5;

    // Optical solar lensflare attached to sunLight
    const flareTextures = createLensFlareTextures();
    this.extraTextures.push(flareTextures.glow, flareTextures.hex);
    this.lensflare = new Lensflare();
    this.lensflare.addElement(new LensflareElement(flareTextures.glow, 220, 0.0, new THREE.Color("#ffd099")));
    this.lensflare.addElement(new LensflareElement(flareTextures.hex, 58, 0.35, new THREE.Color("#ffad66")));
    this.lensflare.addElement(new LensflareElement(flareTextures.hex, 92, 0.62, new THREE.Color("#a8c4e8")));
    this.lensflare.addElement(new LensflareElement(flareTextures.hex, 44, 0.88, new THREE.Color("#ffdca8")));
    this.lensflare.visible = !this.reducedMotion;
    this.sunLight.add(this.lensflare);
    this.scene.add(this.sunLight);

    this.rimLight = new THREE.DirectionalLight(0x7ca2d8, 0.95);
    this.rimLight.position.set(-28, 24, -26);
    this.scene.add(this.rimLight);

    // Studio + Film multi-layer architectural grazing uplights (gsap_macbook_landing 3-spot ratio)
    this.facadeUplightLeft = new THREE.SpotLight(0xffb56b, 0, 58, 0.34, 0.72, 1.35);
    this.facadeUplightLeft.position.set(-10.5, 1.5, 8.8);
    this.facadeUplightLeft.target.position.set(-1.2, 18.0, 0.0);
    this.scene.add(this.facadeUplightLeft, this.facadeUplightLeft.target);

    this.facadeUplightRight = new THREE.SpotLight(0xffcb8c, 0, 56, 0.36, 0.76, 1.35);
    this.facadeUplightRight.position.set(11.0, 1.5, 8.2);
    this.facadeUplightRight.target.position.set(1.2, 21.5, 0.0);
    this.scene.add(this.facadeUplightRight, this.facadeUplightRight.target);

    this.podiumAccentSpot = new THREE.SpotLight(0xffe0b0, 0, 30, 0.48, 0.82, 1.5);
    this.podiumAccentSpot.position.set(0.0, 7.6, 13.8);
    this.podiumAccentSpot.target.position.set(0.0, 1.8, 4.2);
    this.scene.add(this.podiumAccentSpot, this.podiumAccentSpot.target);

    // Portable site work-lamp light towers casting warm halide pools during construction
    this.workTowerLightA = new THREE.PointLight(0xffc97d, 16, 22, 1.65);
    this.workTowerLightA.position.set(-13.4, 5.4, -5.6);
    this.scene.add(this.workTowerLightA);

    this.workTowerLightB = new THREE.PointLight(0xffc97d, 16, 22, 1.65);
    this.workTowerLightB.position.set(12.2, 5.4, 6.2);
    this.scene.add(this.workTowerLightB);

    this.pitLight = new THREE.PointLight(0xffad66, 20, 28, 1.8);
    this.pitLight.position.set(-4.5, -1.6, 3.2);
    this.scene.add(this.pitLight);

    this.plazaLight = new THREE.PointLight(0xf3c98a, 0, 28, 1.6);
    this.plazaLight.position.set(0, 2.8, 7.6);
    this.scene.add(this.plazaLight);

    this.roadLampLeft = new THREE.PointLight(0xffbf75, 0, 20, 1.7);
    this.roadLampLeft.position.set(-9.6, 4.2, 9.6);
    this.scene.add(this.roadLampLeft);

    this.roadLampRight = new THREE.PointLight(0xffbf75, 0, 22, 1.7);
    this.roadLampRight.position.set(9.6, 4.2, 9.6);
    this.scene.add(this.roadLampRight);

    this.crownLight = new THREE.PointLight(0xff6b2b, 0, 30, 1.8);
    this.crownLight.position.set(0, TOWER_HEIGHT + 2.5, 0);
    this.scene.add(this.crownLight);

    // Full photorealistic procedural PBR texture suite
    const concrete = createConcreteTextures();
    concrete.map.repeat.set(2, 6);
    concrete.normalMap.repeat.set(2, 6);
    concrete.roughnessMap.repeat.set(2, 6);
    this.extraTextures.push(concrete.map, concrete.bumpMap, concrete.normalMap, concrete.roughnessMap);

    const pavement = createPavementTextures();
    pavement.map.repeat.set(8, 2);
    pavement.normalMap.repeat.set(8, 2);
    pavement.roughnessMap.repeat.set(8, 2);
    this.extraTextures.push(pavement.map, pavement.normalMap, pavement.roughnessMap);

    const soil = createSoilGravelTextures();
    soil.map.repeat.set(16, 16);
    soil.normalMap.repeat.set(16, 16);
    soil.roughnessMap.repeat.set(16, 16);
    this.extraTextures.push(soil.map, soil.normalMap, soil.roughnessMap);

    const brushedSteel = createBrushedSteelTextures();
    brushedSteel.normalMap.repeat.set(2, 4);
    brushedSteel.roughnessMap.repeat.set(2, 4);
    this.extraTextures.push(brushedSteel.normalMap, brushedSteel.roughnessMap);

    const contactShadowTex = createContactShadowTexture();
    this.extraTextures.push(contactShadowTex);

    // Weathered concrete pit & climbing shear core materials
    const pitConcreteMat = new THREE.MeshStandardMaterial({
      color: 0x767a80,
      map: concrete.map,
      normalMap: concrete.normalMap,
      normalScale: new THREE.Vector2(0.85, 0.85),
      roughnessMap: concrete.roughnessMap,
      roughness: 0.9,
      metalness: 0.05,
    });
    applyArchitecturalWeathering(pitConcreteMat, {
      groundY: -PIT_DEPTH,
      dampHeight: 2.5,
      rainStrength: 0.34,
      formworkRelief: true,
      scanUniforms: this.elevationScanUniforms,
    });

    const coreConcreteMat = new THREE.MeshStandardMaterial({
      color: 0x91969c,
      map: concrete.map,
      normalMap: concrete.normalMap,
      normalScale: new THREE.Vector2(0.75, 0.75),
      roughnessMap: concrete.roughnessMap,
      roughness: 0.84,
      metalness: 0.06,
    });
    applyArchitecturalWeathering(coreConcreteMat, {
      groundY: 0,
      dampHeight: 2.6,
      rainStrength: 0.28,
      formworkRelief: true,
      scanUniforms: this.elevationScanUniforms,
      structuralUniforms: this.structuralUniforms,
    });

    const siteConcreteMat = new THREE.MeshStandardMaterial({
      color: 0x8e9399,
      map: concrete.map,
      normalMap: concrete.normalMap,
      normalScale: new THREE.Vector2(0.75, 0.75),
      roughnessMap: concrete.roughnessMap,
      roughness: 0.85,
      metalness: 0.05,
    });
    applyArchitecturalWeathering(siteConcreteMat, {
      groundY: 0,
      dampHeight: 1.8,
      rainStrength: 0.24,
      formworkRelief: true,
    });

    const soilGroundMat = new THREE.MeshStandardMaterial({
      color: 0x45413e,
      map: soil.map,
      normalMap: soil.normalMap,
      normalScale: new THREE.Vector2(0.9, 0.9),
      roughnessMap: soil.roughnessMap,
      roughness: 0.94,
      metalness: 0.02,
    });
    applyArchitecturalWeathering(soilGroundMat, {
      groundY: 0,
      dampHeight: 0.35,
      rainStrength: 0,
      puddleStrength: 0.22,
      macroScale: 0.045,
    });

    // Wet-cured PCCP concrete roadway with sky-reflecting puddle sheen catching dusk lamps & traffic streaks
    const roadMat = new THREE.MeshPhysicalMaterial({
      color: 0x676e78,
      map: pavement.map,
      normalMap: pavement.normalMap,
      normalScale: new THREE.Vector2(0.75, 0.75),
      roughnessMap: pavement.roughnessMap,
      roughness: 0.34,
      metalness: 0.16,
      clearcoat: 0.58,
      clearcoatRoughness: 0.16,
      ior: 1.5,
      reflectivity: 0.9,
      envMapIntensity: 1.65,
    });
    applyArchitecturalWeathering(roadMat, {
      groundY: 0,
      dampHeight: 0.35,
      rainStrength: 0,
      puddleStrength: 0.72,
      macroScale: 0.08,
      animatedRipples: true,
      scanUniforms: this.elevationScanUniforms,
    });
    this.roadAwUniforms = (roadMat.userData.awUniforms as ArchitecturalWeatheringUniforms | undefined) ?? null;

    const slabMat = new THREE.MeshStandardMaterial({
      color: 0xa6abb1,
      roughnessMap: concrete.roughnessMap,
      roughness: 0.76,
      metalness: 0.14,
    });
    applyArchitecturalWeathering(slabMat, {
      groundY: 0,
      dampHeight: 0.6,
      rainStrength: 0.16,
      rustStrength: 0.12,
      cavityStrength: 0.34,
      scanUniforms: this.elevationScanUniforms,
      structuralUniforms: this.structuralUniforms,
    });

    const steelMat = new THREE.MeshStandardMaterial({
      color: 0x2c3440,
      normalMap: brushedSteel.normalMap,
      normalScale: new THREE.Vector2(0.45, 0.45),
      roughnessMap: brushedSteel.roughnessMap,
      roughness: 0.36,
      metalness: 0.84,
    });
    applyAnisotropicMetalShader(steelMat, {
      spliceInterval: 4.96,
      brushScale: 34.0,
    });

    const towerSteelMat = new THREE.MeshStandardMaterial({
      color: 0x262e3a,
      normalMap: brushedSteel.normalMap,
      normalScale: new THREE.Vector2(0.48, 0.48),
      roughnessMap: brushedSteel.roughnessMap,
      roughness: 0.34,
      metalness: 0.86,
    });
    applyAnisotropicMetalShader(towerSteelMat, {
      spliceInterval: 4.96,
      brushScale: 38.0,
      scanUniforms: this.elevationScanUniforms,
      structuralUniforms: this.structuralUniforms,
    });

    const safetyOrangeMat = new THREE.MeshStandardMaterial({
      color: 0xff6b2b,
      normalMap: brushedSteel.normalMap,
      normalScale: new THREE.Vector2(0.28, 0.28),
      roughnessMap: brushedSteel.roughnessMap,
      roughness: 0.36,
      metalness: 0.36,
    });

    const towerOrangeMat = new THREE.MeshStandardMaterial({
      color: 0xff6b2b,
      normalMap: brushedSteel.normalMap,
      normalScale: new THREE.Vector2(0.28, 0.28),
      roughnessMap: brushedSteel.roughnessMap,
      roughness: 0.34,
      metalness: 0.42,
    });
    applyAnisotropicMetalShader(towerOrangeMat, {
      spliceInterval: 2.48,
      brushScale: 28.0,
      structuralUniforms: this.structuralUniforms,
    });

    const siteBrassMat = new THREE.MeshStandardMaterial({
      color: 0xc9a870,
      normalMap: brushedSteel.normalMap,
      normalScale: new THREE.Vector2(0.32, 0.32),
      roughnessMap: brushedSteel.roughnessMap,
      roughness: 0.3,
      metalness: 0.86,
    });
    applyAnisotropicMetalShader(siteBrassMat, {
      spliceInterval: 3.85,
      brushScale: 44.0,
    });

    const brassMullionMat = new THREE.MeshStandardMaterial({
      color: 0xc9a870,
      normalMap: brushedSteel.normalMap,
      normalScale: new THREE.Vector2(0.32, 0.32),
      roughnessMap: brushedSteel.roughnessMap,
      roughness: 0.28,
      metalness: 0.88,
    });
    applyAnisotropicMetalShader(brassMullionMat, {
      spliceInterval: 2.48,
      brushScale: 46.0,
      scanUniforms: this.elevationScanUniforms,
      structuralUniforms: this.structuralUniforms,
    });

    const galvSteelMat = new THREE.MeshStandardMaterial({
      color: 0xa4aeb9,
      normalMap: brushedSteel.normalMap,
      normalScale: new THREE.Vector2(0.55, 0.55),
      roughnessMap: brushedSteel.roughnessMap,
      roughness: 0.32,
      metalness: 0.86,
    });

    this.cityWindowsMat = new THREE.MeshStandardMaterial({
      color: 0x262f3e,
      roughness: 0.62,
      metalness: 0.36,
      envMapIntensity: 1.05,
    });
    this.applyCityWindowFacadeShader(this.cityWindowsMat);

    this.cityRoofBeaconMat = new THREE.MeshStandardMaterial({
      color: 0xff3b24,
      emissive: new THREE.Color(0xff3b24),
      emissiveIntensity: 0.0,
      roughness: 0.25,
    });

    // Build Podium Walkout Portal, mirror-wet forecourt plaza & volumetric floodlight cones
    this.forecourtController = buildPortalAndForecourt({
      concreteMat: siteConcreteMat,
      brassMat: siteBrassMat,
      steelMat,
      pavementMap: pavement.map,
      pavementNormalMap: pavement.normalMap,
      pavementRoughnessMap: pavement.roughnessMap,
    });
    this.scene.add(this.forecourtController.group, this.forecourtController.floodConesGroup);

    // Multi-node Verlet catenary industrial cables with cursor-ray plucking physics
    this.cableSystem = new VerletCableSystem();
    this.scene.add(this.cableSystem.mesh);

    // Build ground, excavation, PCCP roadway, dusk streetlamps, site props, tropical foliage, traffic & city context
    this.buildSiteAndExcavation(soilGroundMat, pitConcreteMat, steelMat, safetyOrangeMat, roadMat);
    this.buildPccpRoadwayAndGrouting(roadMat, siteConcreteMat, steelMat, safetyOrangeMat);
    const lightPoolTex = this.createLightPoolTexture();
    this.extraTextures.push(lightPoolTex);
    this.roadLampsGroup = this.buildRoadwayLamps(steelMat, lightPoolTex);
    this.scene.add(this.roadLampsGroup);
    const siteProps = this.buildSiteProps(
      siteConcreteMat,
      steelMat,
      safetyOrangeMat,
      galvSteelMat,
      contactShadowTex,
      lightPoolTex,
    );
    this.fieldOfficeGlowMat = siteProps.officeGlowMat;
    this.barrierBeaconMat = siteProps.barrierBeaconMat;
    this.workTowersGroup = siteProps.workTowersGroup;
    this.safetyFenceGroup = this.buildSafetyPerimeter(safetyOrangeMat, steelMat);
    this.scene.add(this.safetyFenceGroup);
    this.buildTropicalFoliage();
    this.buildSurroundingCity(steelMat, galvSteelMat);

    const traffic = this.buildRoadwayTraffic();
    this.trafficGroup = traffic.group;
    this.headlightMesh = traffic.headlightMesh;
    this.taillightMesh = traffic.taillightMesh;
    this.headReflectMesh = traffic.headReflectMesh;
    this.tailReflectMesh = traffic.tailReflectMesh;
    this.headlightMat = traffic.headlightMat;
    this.taillightMat = traffic.taillightMat;
    this.headReflectMat = traffic.headReflectMat;
    this.tailReflectMat = traffic.tailReflectMat;
    this.scene.add(this.trafficGroup);

    // Shared clearcoated monocrystalline PV panel material for MSPV ground arrays & rooftop Solar PV
    const solarPbr = createSolarPanelPbrTextures();
    this.extraTextures.push(solarPbr.map, solarPbr.bumpMap, solarPbr.roughnessMap);
    const solarPanelMat = new THREE.MeshPhysicalMaterial({
      color: 0xffffff,
      map: solarPbr.map,
      bumpMap: solarPbr.bumpMap,
      bumpScale: 0.012,
      roughnessMap: solarPbr.roughnessMap,
      roughness: 0.16,
      metalness: 0.62,
      clearcoat: 1.0,
      clearcoatRoughness: 0.04,
      ior: 1.54,
      reflectivity: 0.98,
      envMapIntensity: 1.75,
    });
    const rooftopSolarMat = solarPanelMat.clone();
    applySolarCellOpticalShader(solarPanelMat, {
      uTime: this.solarOpticalUniforms.uTime,
    });
    applySolarCellOpticalShader(rooftopSolarMat, {
      uTime: this.solarOpticalUniforms.uTime,
      structuralUniforms: this.structuralUniforms,
    });
    this.buildGroundMspvArrays(solarPanelMat, galvSteelMat, siteConcreteMat, contactShadowTex);

    // Procedural tower root
    this.scene.add(this.proceduralRoot);
    this.proceduralRoot.add(this.towerGroup);

    // Grounded soft contact AO decal directly under tower footprint
    this.towerAoDecal = this.createAoDecal(contactShadowTex, TOWER_W + 7.5, TOWER_D + 7.0, 0.58);
    this.towerAoDecal.position.set(0, 0.04, 0);
    this.towerAoDecal.visible = false;
    this.scene.add(this.towerAoDecal);

    // Micro-beveled mat foundation rising inside excavation pit
    const matGeo = new RoundedBoxGeometry(PIT_WIDTH - 0.6, PIT_DEPTH, PIT_LENGTH - 0.6, 2, 0.14);
    this.matFoundation = new THREE.Mesh(matGeo, pitConcreteMat);
    this.matFoundation.position.y = -PIT_DEPTH * 0.5;
    this.matFoundation.receiveShadow = true;
    this.matFoundation.castShadow = true;
    this.towerGroup.add(this.matFoundation);

    // Central climbing shear core
    this.coreGroup = new THREE.Group();
    const coreGeo = new THREE.BoxGeometry(3.4, 1, 2.7);
    coreGeo.translate(0, 0.5, 0);
    this.coreMesh = new THREE.Mesh(coreGeo, coreConcreteMat);
    this.coreMesh.castShadow = true;
    this.coreMesh.receiveShadow = true;
    this.coreGroup.add(this.coreMesh);

    const ribGeo = new THREE.BoxGeometry(0.18, 1, 2.84);
    ribGeo.translate(0, 0.5, 0);
    for (const ox of [-0.95, 0, 0.95]) {
      const rib = new THREE.Mesh(ribGeo, towerSteelMat);
      rib.position.x = ox;
      this.coreGroup.add(rib);
    }
    this.towerGroup.add(this.coreGroup);

    // 28 Instanced micro-beveled composite floor slabs
    const slabGeo = new RoundedBoxGeometry(1, 1, 1, 2, 0.06);
    this.slabsMesh = new THREE.InstancedMesh(slabGeo, slabMat, TOTAL_FLOORS);
    this.slabsMesh.castShadow = true;
    this.slabsMesh.receiveShadow = true;
    for (let i = 0; i < TOTAL_FLOORS; i++) {
      const isPodium = i < 2;
      const isSetback = i >= TOTAL_FLOORS - 3;
      const sx = isPodium ? TOWER_W + 1.4 : isSetback ? TOWER_W - 1.3 : TOWER_W;
      const sz = isPodium ? TOWER_D + 1.2 : isSetback ? TOWER_D - 1.0 : TOWER_D;
      const sy = isPodium ? 0.34 : 0.24;
      this.slabMeta.push({ y: (i + 1) * FLOOR_HEIGHT, sx, sz, sy });
      this.tmpObj.position.set(0, 0, 0);
      this.tmpObj.scale.set(0, 0, 0);
      this.tmpObj.updateMatrix();
      this.slabsMesh.setMatrixAt(i, this.tmpObj.matrix);
    }
    this.slabsMesh.instanceMatrix.needsUpdate = true;
    this.towerGroup.add(this.slabsMesh);

    // Deeper projecting exterior slab-edge spandrel eyebrow bands for crisp architectural relief
    const spandrelMat = new THREE.MeshStandardMaterial({
      color: 0x222934,
      normalMap: brushedSteel.normalMap,
      normalScale: new THREE.Vector2(0.35, 0.35),
      roughnessMap: brushedSteel.roughnessMap,
      roughness: 0.42,
      metalness: 0.72,
    });
    applyAnisotropicMetalShader(spandrelMat, {
      spliceInterval: 1.24,
      brushScale: 32.0,
      scanUniforms: this.elevationScanUniforms,
      structuralUniforms: this.structuralUniforms,
    });
    const spandrelGeo = new RoundedBoxGeometry(1, 1, 1, 2, 0.04);
    this.spandrelsMesh = new THREE.InstancedMesh(spandrelGeo, spandrelMat, TOTAL_FLOORS);
    this.spandrelsMesh.castShadow = true;
    this.spandrelsMesh.receiveShadow = true;
    for (let i = 0; i < TOTAL_FLOORS; i++) {
      this.tmpObj.position.set(0, 0, 0);
      this.tmpObj.scale.set(0, 0, 0);
      this.tmpObj.updateMatrix();
      this.spandrelsMesh.setMatrixAt(i, this.tmpObj.matrix);
    }
    this.spandrelsMesh.instanceMatrix.needsUpdate = true;
    this.towerGroup.add(this.spandrelsMesh);

    // Instanced perimeter steel columns
    const colOffsets: [number, number][] = [];
    const hx = TOWER_W * 0.5 - 0.35;
    const hz = TOWER_D * 0.5 - 0.35;
    for (const x of [-hx, -hx * 0.5, 0, hx * 0.5, hx]) {
      colOffsets.push([x, hz], [x, -hz]);
    }
    for (const z of [-hz * 0.34, hz * 0.34]) {
      colOffsets.push([hx, z], [-hx, z]);
    }
    const colGeo = new THREE.BoxGeometry(0.28, FLOOR_HEIGHT, 0.28);
    this.columnsMesh = new THREE.InstancedMesh(colGeo, towerSteelMat, colOffsets.length * TOTAL_FLOORS);
    this.columnsMesh.castShadow = true;
    this.columnsMesh.receiveShadow = true;
    let colIdx = 0;
    for (let f = 0; f < TOTAL_FLOORS; f++) {
      const inset = f >= TOTAL_FLOORS - 3 ? 0.88 : 1.0;
      for (const [cx, cz] of colOffsets) {
        this.columnMeta.push({ x: cx * inset, z: cz * inset, floor: f });
        this.tmpObj.position.set(0, 0, 0);
        this.tmpObj.scale.set(0, 0, 0);
        this.tmpObj.updateMatrix();
        this.columnsMesh.setMatrixAt(colIdx++, this.tmpObj.matrix);
      }
    }
    this.columnsMesh.instanceMatrix.needsUpdate = true;
    this.towerGroup.add(this.columnsMesh);

    // Main shaft curtain wall (Floors 2-24; Floors 0-1 are recessed double-height lobby colonnade, Floors 25-27 are stepped setback)
    const facadeGeo = new THREE.BoxGeometry(TOWER_W + 0.14, 1, TOWER_D + 0.14);
    facadeGeo.translate(0, 0.5, 0);
    this.facadeMat = this.createInteriorParallaxFacadeMaterial();
    const roofCapMat = new THREE.MeshStandardMaterial({
      color: 0x1b212a,
      roughness: 0.72,
      metalness: 0.35,
    });
    applyAnisotropicMetalShader(roofCapMat, {
      structuralUniforms: this.structuralUniforms,
    });
    this.facadeMesh = new THREE.Mesh(facadeGeo, [
      this.facadeMat,
      this.facadeMat,
      roofCapMat,
      roofCapMat,
      this.facadeMat,
      this.facadeMat,
    ]);
    this.facadeMesh.position.y = 2 * FLOOR_HEIGHT;
    this.facadeMesh.castShadow = true;
    this.facadeMesh.receiveShadow = true;
    this.towerGroup.add(this.facadeMesh);

    // Instanced warm anodized vertical mullions & horizontal transoms (Main shaft Floors 2-24)
    const mullionBaseW = 0.09;
    const fhx = (TOWER_W + 0.22) * 0.5;
    const fhz = (TOWER_D + 0.22) * 0.5;
    for (let f = 2; f < TOTAL_FLOORS - 3; f++) {
      if (f === 12 || f === 24) continue; // Mechanical louver belt floors have dedicated 3D louver grilles
      for (let i = 0; i < 7; i++) {
        const x = lerp(-fhx, fhx, i / 6);
        this.mullionMeta.push({ x, z: fhz, rotY: 0, floor: f, isHorizontal: false, width: mullionBaseW });
        this.mullionMeta.push({ x, z: -fhz, rotY: 0, floor: f, isHorizontal: false, width: mullionBaseW });
      }
      for (let i = 1; i < 4; i++) {
        const z = lerp(-fhz, fhz, i / 4);
        this.mullionMeta.push({ x: fhx, z, rotY: Math.PI * 0.5, floor: f, isHorizontal: false, width: mullionBaseW });
        this.mullionMeta.push({ x: -fhx, z, rotY: Math.PI * 0.5, floor: f, isHorizontal: false, width: mullionBaseW });
      }
      this.mullionMeta.push({ x: 0, z: fhz, rotY: 0, floor: f, isHorizontal: true, width: TOWER_W + 0.24 });
      this.mullionMeta.push({ x: 0, z: -fhz, rotY: 0, floor: f, isHorizontal: true, width: TOWER_W + 0.24 });
      this.mullionMeta.push({ x: fhx, z: 0, rotY: Math.PI * 0.5, floor: f, isHorizontal: true, width: TOWER_D + 0.24 });
      this.mullionMeta.push({ x: -fhx, z: 0, rotY: Math.PI * 0.5, floor: f, isHorizontal: true, width: TOWER_D + 0.24 });
    }
    const mullionGeo = new THREE.BoxGeometry(1, 1, 1);
    this.mullionsMesh = new THREE.InstancedMesh(mullionGeo, brassMullionMat, this.mullionMeta.length);
    for (let i = 0; i < this.mullionMeta.length; i++) {
      this.tmpObj.scale.set(0, 0, 0);
      this.tmpObj.updateMatrix();
      this.mullionsMesh.setMatrixAt(i, this.tmpObj.matrix);
    }
    this.mullionsMesh.instanceMatrix.needsUpdate = true;
    this.towerGroup.add(this.mullionsMesh);

    // Tectonic Envelope: Double-height colonnade & glazed atrium lobby, stepped setback facade,
    // sky-terrace balustrades, 3D mechanical louver refuge floors, corner megacolumns, seismic diagrid & solar fins
    this.buildingEnvelope = buildTectonicEnvelope({
      towerW: TOWER_W,
      towerD: TOWER_D,
      floorHeight: FLOOR_HEIGHT,
      totalFloors: TOTAL_FLOORS,
      facadeMat: this.facadeMat,
      roofCapMat,
      concreteMat: coreConcreteMat,
      steelMat: towerSteelMat,
      brassMat: brassMullionMat,
      orangeMat: towerOrangeMat,
      structuralUniforms: this.structuralUniforms,
    });
    this.towerGroup.add(this.buildingEnvelope.group);

    // Active construction climbing jump-form & translucent safety-mesh collar hugging active pour floors
    const jumpForm = this.buildClimbingJumpForm(towerSteelMat, towerOrangeMat);
    this.jumpFormGroup = jumpForm.group;
    this.jumpFormGlowMat = jumpForm.glowMat;
    this.towerGroup.add(this.jumpFormGroup);

    // Crown parapet & mechanical penthouse beacon (modal-sway synced with spire tip)
    this.beaconMat = new THREE.MeshStandardMaterial({
      color: 0xff6b2b,
      emissive: new THREE.Color(0xff6b2b),
      emissiveIntensity: 0.0,
      roughness: 0.25,
      metalness: 0.2,
    });
    applyAnisotropicMetalShader(this.beaconMat, {
      structuralUniforms: this.structuralUniforms,
    });
    this.crownGroup = this.buildCrownAssembly(towerSteelMat, brassMullionMat, coreConcreteMat, this.beaconMat);
    this.crownGroup.position.y = TOWER_HEIGHT;
    this.towerGroup.add(this.crownGroup);

    // Rooftop Solar PV array around mechanical penthouse
    const rooftopGalvMat = galvSteelMat.clone();
    applyAnisotropicMetalShader(rooftopGalvMat, {
      structuralUniforms: this.structuralUniforms,
    });
    this.rooftopSolarGroup = this.buildRooftopSolarArray(rooftopSolarMat, rooftopGalvMat);
    this.rooftopSolarGroup.position.y = TOWER_HEIGHT + 0.14;
    this.towerGroup.add(this.rooftopSolarGroup);

    // Live Structural & Electro-Mechanical Building Physics:
    // Coupled 2-DOF Cantilever Modal Sway + Glazed Crown 38-Ton Tuned Mass Damper (TMD) Pendulum & Hydraulic Pistons,
    // S-curve Scenic Glass Exterior Elevator + Counterweight, Rooftop BMU Gondola Pendulum & Wind-Inertia HVAC Fans
    this.buildingPhysics = new BuildingPhysicsSystem({
      towerW: TOWER_W,
      towerD: TOWER_D,
      towerHeight: TOWER_HEIGHT,
      floorHeight: FLOOR_HEIGHT,
      steelMat,
      brassMat: siteBrassMat,
      orangeMat: safetyOrangeMat,
      galvMat: galvSteelMat,
      structuralUniforms: this.structuralUniforms,
      onFoundationWaveImpact: (wx, wz, strength) => {
        this.forecourtController.spawnRipple(wx, wz, this.elapsed, strength);
      },
    });
    this.towerGroup.add(this.buildingPhysics.group);

    // Warm plaza entrance glow bollards (Phase 4)
    this.plazaGlowGroup = this.buildPlazaLights();
    this.scene.add(this.plazaGlowGroup);

    // Twin articulated safety-orange tower cranes with diagonal cross-bracing & glowing cabs
    const craneA = this.buildTowerCrane(safetyOrangeMat, steelMat, pitConcreteMat, contactShadowTex, {
      x: -7.7,
      z: -4.8,
      baseAngle: 0.55,
      slewDir: 1,
      phaseOffset: 0.2,
      mastScaleBase: 1.0,
    });
    const craneB = this.buildTowerCrane(safetyOrangeMat, steelMat, pitConcreteMat, contactShadowTex, {
      x: 7.9,
      z: 5.0,
      baseAngle: -2.45,
      slewDir: -1,
      phaseOffset: 1.65,
      mastScaleBase: 0.86,
    });
    this.cranes.push(craneA, craneB);
    this.proceduralRoot.add(craneA.group, craneB.group);
    this.scene.add(craneA.aoDecal, craneB.aoDecal);

    // Dual CatmullRomCurve3 camera & look-at spline: 7-point Halden proximity descent (Crown -> Wet Forecourt & Portal)
    this.cameraCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-11.6, 37.6, 13.4),
      new THREE.Vector3(18.4, 31.4, 19.6),
      new THREE.Vector3(14.8, 21.2, 14.6),
      new THREE.Vector3(-16.6, 13.2, 16.8),
      new THREE.Vector3(-11.2, 5.4, 18.6),
      new THREE.Vector3(-4.6, 2.55, 16.4),
      new THREE.Vector3(-2.8, 2.15, 22.4),
    ]);

    this.targetCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0.4, 34.8, -0.4),
      new THREE.Vector3(0.0, 26.8, 0.0),
      new THREE.Vector3(0.0, 18.4, 0.4),
      new THREE.Vector3(0.6, 9.8, 1.0),
      new THREE.Vector3(0.4, 3.6, 4.2),
      new THREE.Vector3(0.0, 3.4, 4.6),
      new THREE.Vector3(0.0, 12.2, 1.5),
    ]);

    // Optional non-blocking GLB hook (skips fetch unless explicitly enabled)
    this.tryLoadOptionalGlb();

    // Observers & listeners
    this.resizeObserver = new ResizeObserver(() => this.handleResize());
    this.resizeObserver.observe(this.container);

    this.intersectionObserver = new IntersectionObserver(
      (entries) => {
        const entry = entries[0];
        this.isVisible = Boolean(entry?.isIntersecting);
        if (this.isVisible && this.isPageVisible) {
          this.renderFrame(0);
          if (!this.reducedMotion) this.startLoop();
        } else {
          this.stopLoop();
        }
      },
      { rootMargin: "200px" },
    );
    this.intersectionObserver.observe(this.container);

    this.handleVisibilityChange = () => {
      this.isPageVisible = document.visibilityState === "visible";
      if (this.isPageVisible && this.isVisible) {
        this.lastTime = performance.now();
        this.renderFrame(0);
        if (!this.reducedMotion) this.startLoop();
      } else {
        this.stopLoop();
      }
    };
    document.addEventListener("visibilitychange", this.handleVisibilityChange);

    this.handlePointerMove = (e: PointerEvent) => {
      if (this.reducedMotion) return;
      const rect = this.container.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      this.pointerX = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      this.pointerY = ((e.clientY - rect.top) / rect.height) * 2 - 1;
    };
    window.addEventListener("pointermove", this.handlePointerMove, { passive: true });

    this.handleContextLost = (e: Event) => {
      e.preventDefault();
      this.stopLoop();
      this.onContextLost?.();
    };
    this.canvas.addEventListener("webglcontextlost", this.handleContextLost, false);

    // Subscribe to spatial Vantage POV & Elevation Laser-Datum Highlight buses
    this.unsubActiveVantage = subscribeActiveVantage(() => {
      this.setActiveVantageStation(getActiveVantage());
    });
    this.unsubHighlightedTier = subscribeHighlightedTier(() => {
      this.setHighlightedTier(getHighlightedTier());
    });
    this.setActiveVantageStation(getActiveVantage());
    this.setHighlightedTier(getHighlightedTier());

    this.applySceneState(this.currentProgress);
    this.renderOnce(0);
    if (!this.readyFired) {
      this.readyFired = true;
      this.onReady?.();
    }
    if (!this.reducedMotion) {
      this.startLoop();
    }
  }

  /**
   * MeshPhysicalMaterial with GLSL 3D Interior Room Parallax traced in world space
   * so recessed illuminated office rooms stay locked to real floors while the facade climbs.
   */
  private createInteriorParallaxFacadeMaterial(): THREE.MeshPhysicalMaterial {
    const mat = new THREE.MeshPhysicalMaterial({
      color: 0x152336,
      roughness: 0.14,
      metalness: 0.72,
      clearcoat: 1.0,
      clearcoatRoughness: 0.05,
      ior: 1.52,
      reflectivity: 0.96,
      envMapIntensity: 1.65,
    });

    const uniforms = this.facadeParallaxUniforms;
    const scanUniforms = this.elevationScanUniforms;
    const structUniforms = this.structuralUniforms;
    mat.customProgramCacheKey = () => "8peaks-curtainwall-ipm-v5";
    mat.onBeforeCompile = (shader) => {
      shader.uniforms.uRoomGlow = uniforms.uRoomGlow;
      shader.uniforms.uIpmTime = uniforms.uTime;
      shader.uniforms.uIpmScanY = scanUniforms.uScanY;
      shader.uniforms.uIpmScanHalf = scanUniforms.uScanHalfHeight;
      shader.uniforms.uIpmScanStrength = scanUniforms.uScanStrength;
      shader.uniforms.uIpmScanTime = scanUniforms.uScanTime;
      shader.uniforms.uIpmModalDrift = structUniforms.uModalDrift;
      shader.uniforms.uIpmWaveOriginY = structUniforms.uWaveOriginY;
      shader.uniforms.uIpmWaveAge = structUniforms.uWaveAge;
      shader.uniforms.uIpmWaveAmp = structUniforms.uWaveAmp;

      shader.vertexShader = shader.vertexShader
        .replace(
          "#include <common>",
          `#include <common>
          uniform vec2 uIpmModalDrift;
          varying vec3 vIpmWorldPos;
          varying vec3 vIpmWorldNormal;`,
        )
        .replace(
          "#include <project_vertex>",
          `vec4 ipmModalWp = modelMatrix * vec4(transformed, 1.0);
          if (ipmModalWp.y > 0.05) {
            float ipmModeH = clamp(ipmModalWp.y / 35.0, 0.0, 1.25);
            ipmModalWp.xz += uIpmModalDrift * (ipmModeH * ipmModeH * (1.5 - 0.33 * ipmModeH));
          }
          vec4 mvPosition = viewMatrix * ipmModalWp;
          gl_Position = projectionMatrix * mvPosition;`,
        )
        .replace(
          "#include <worldpos_vertex>",
          `#include <worldpos_vertex>
          vec4 ipmWp = modelMatrix * vec4(transformed, 1.0);
          if (ipmWp.y > 0.05) {
            float ipmModeH2 = clamp(ipmWp.y / 35.0, 0.0, 1.25);
            ipmWp.xz += uIpmModalDrift * (ipmModeH2 * ipmModeH2 * (1.5 - 0.33 * ipmModeH2));
          }
          vIpmWorldPos = ipmWp.xyz;
          vIpmWorldNormal = normalize(mat3(modelMatrix) * objectNormal);`,
        );

      shader.fragmentShader = shader.fragmentShader
        .replace(
          "#include <common>",
          `#include <common>
          uniform float uRoomGlow;
          uniform float uIpmTime;
          uniform float uIpmScanY;
          uniform float uIpmScanHalf;
          uniform float uIpmScanStrength;
          uniform float uIpmScanTime;
          uniform float uIpmWaveOriginY;
          uniform float uIpmWaveAge;
          uniform float uIpmWaveAmp;
          varying vec3 vIpmWorldPos;
          varying vec3 vIpmWorldNormal;

          float ipmHash(vec2 p) {
            p = fract(p * vec2(127.1, 311.7));
            p += dot(p, p + 34.5);
            return fract(p.x * p.y);
          }`,
        )
        .replace(
          "#include <roughnessmap_fragment>",
          `#include <roughnessmap_fragment>
          vec3 ipmN = normalize(vIpmWorldNormal);
          float isZFace = step(0.5, abs(ipmN.z));
          float uWorld = mix(vIpmWorldPos.z, vIpmWorldPos.x, isZFace);
          float vWorld = vIpmWorldPos.y;
          float bayW = 1.7667;
          float flH = 1.24;
          vec2 roomUv = vec2(fract(uWorld / bayW), fract(vWorld / flH));
          vec2 roomCell = floor(vec2(uWorld / bayW + (isZFace * 11.3), vWorld / flH));
          float floorIdx = floor(vWorld / flH);
          // Crisp dark anodized spandrel, EPDM rubber gasket & mullion perimeter frame mask
          float windowMask = smoothstep(0.15, 0.19, roomUv.y) * (1.0 - smoothstep(0.91, 0.95, roomUv.y)) *
                             smoothstep(0.035, 0.065, roomUv.x) * (1.0 - smoothstep(0.935, 0.965, roomUv.x));
          // Gasket-edge condensation/dust micro-roughness halo framing every individual IGU pane
          float innerClear = smoothstep(0.22, 0.30, roomUv.y) * (1.0 - smoothstep(0.82, 0.90, roomUv.y)) *
                             smoothstep(0.09, 0.17, roomUv.x) * (1.0 - smoothstep(0.83, 0.91, roomUv.x));
          float paneGlassRough = mix(0.135, 0.032, innerClear);
          roughnessFactor = mix(0.46, paneGlassRough, windowMask);`,
        )
        .replace(
          "#include <normal_fragment_maps>",
          `#include <normal_fragment_maps>
          // True clamped-edge IGU thermal pillow oil-canning curvature & micro-tilt per window pane
          if (windowMask > 0.05) {
            vec2 normPane = clamp((roomUv - vec2(0.05, 0.17)) / vec2(0.90, 0.76), 0.0, 1.0);
            float pillowAmp = (ipmHash(roomCell + 2.1) - 0.44) * 0.038;
            float dPillowX = cos(normPane.x * 3.14159265) * sin(normPane.y * 3.14159265) * pillowAmp;
            float dPillowY = sin(normPane.x * 3.14159265) * cos(normPane.y * 3.14159265) * pillowAmp * 0.85;
            float tiltX = (ipmHash(roomCell + 8.7) - 0.5) * 0.022;
            float tiltY = (ipmHash(roomCell + 14.1) - 0.5) * 0.016;
            vec3 tanWorld = isZFace > 0.5 ? vec3(1.0, 0.0, 0.0) : vec3(0.0, 0.0, 1.0);
            vec3 oilWorld = (tanWorld * (dPillowX + tiltX) + vec3(0.0, 1.0, 0.0) * (dPillowY + tiltY)) * windowMask;
            normal = normalize(normal + mat3(viewMatrix) * oilWorld);
          }`,
        )
        .replace(
          "#include <emissivemap_fragment>",
          `#include <emissivemap_fragment>
          // Project view ray into local 3D room box (x: [0,1], y: [0,1], z: [0, depth])
          vec3 viewDir = normalize(vIpmWorldPos - cameraPosition);
          vec3 tanX = isZFace > 0.5 ? vec3(1.0, 0.0, 0.0) : vec3(0.0, 0.0, 1.0);
          vec3 tanZ = -ipmN;
          vec3 ray = vec3(
            dot(viewDir, tanX) / bayW,
            viewDir.y / flH,
            max(dot(viewDir, tanZ), 0.12)
          );

          float roomDepth = 0.96;
          float tBack = roomDepth / ray.z;
          float tFloor = (0.0 - roomUv.y) / min(ray.y, -0.001);
          float tCeil = (1.0 - roomUv.y) / max(ray.y, 0.001);
          float tSideX = (step(0.0, ray.x) - roomUv.x) / (abs(ray.x) > 0.001 ? ray.x : 0.001);

          float tHit = tBack;
          int hitPlane = 0; // 0=back, 1=ceil, 2=floor, 3=side
          if (ray.y > 0.001 && tCeil > 0.0 && tCeil < tHit) { tHit = tCeil; hitPlane = 1; }
          if (ray.y < -0.001 && tFloor > 0.0 && tFloor < tHit) { tHit = tFloor; hitPlane = 2; }
          if (abs(ray.x) > 0.001 && tSideX > 0.0 && tSideX < tHit) { tHit = tSideX; hitPlane = 3; }

          vec3 hitPos = clamp(vec3(roomUv, 0.0) + ray * tHit, vec3(0.0), vec3(1.0, 1.0, roomDepth));
          float occ = ipmHash(roomCell);
          float isMechFloor = max(step(abs(floorIdx - 12.0), 0.1), step(abs(floorIdx - 24.0), 0.1));
          float isLit = step(0.34, occ) * (1.0 - isMechFloor);
          float archSeed = ipmHash(roomCell + 19.7);

          // Varied architectural Kelvin palette: 2700K executive warm, 3800K neutral, 5200K studio
          float kelvinSeed = ipmHash(roomCell + 3.1);
          vec3 kelvinWarm = vec3(1.0, 0.68, 0.34);
          vec3 kelvinNeutral = vec3(1.0, 0.89, 0.73);
          vec3 kelvinCool = vec3(0.74, 0.88, 1.0);
          vec3 officeCol = kelvinSeed < 0.52
            ? mix(kelvinWarm, kelvinNeutral, kelvinSeed / 0.52)
            : mix(kelvinNeutral, kelvinCool, (kelvinSeed - 0.52) / 0.48);

          // 12-edge 3D room ambient occlusion & inverse-square ceiling irradiance falloff
          float depthNorm = clamp(hitPos.z / roomDepth, 0.0, 1.0);
          float aoX = smoothstep(0.0, 0.14, hitPos.x) * (1.0 - smoothstep(0.86, 1.0, hitPos.x));
          float aoY = smoothstep(0.0, 0.14, hitPos.y) * (1.0 - smoothstep(0.88, 1.0, hitPos.y));
          float aoZ = 1.0 - smoothstep(0.76, 1.0, depthNorm) * 0.36;
          float roomAo = (0.58 + 0.42 * aoX * (0.65 + 0.35 * aoY)) * aoZ;
          float ceilFalloff = 0.42 + 0.58 * pow(clamp(hitPos.y, 0.0, 1.0), 0.75);

          vec3 roomCol = vec3(0.02);
          if (hitPlane == 0) {
            // Back wall differentiated across 4 architectural interior archetypes
            float deskSil = mix(1.0, 0.38, 1.0 - smoothstep(0.24, 0.29, hitPos.y));
            if (archSeed < 0.28) {
              // Archetype A: Executive studio with central column & acoustic wall slats
              float colMask = 0.54 + 0.46 * smoothstep(0.04, 0.09, abs(hitPos.x - 0.5));
              float slats = 0.9 + 0.1 * sin(hitPos.x * 48.0);
              roomCol = officeCol * 0.58 * colMask * slats * deskSil * ceilFalloff * roomAo;
            } else if (archSeed < 0.54) {
              // Archetype B: Warm 2700K conference lounge with radial wall-wash & credenza
              float haloWash = exp(-pow((hitPos.x - 0.5) * 2.4, 2.0) - pow((hitPos.y - 0.68) * 2.2, 2.0));
              roomCol = mix(officeCol, kelvinWarm, 0.55) * (0.34 + haloWash * 0.85) * deskSil * roomAo;
            } else if (archSeed < 0.80) {
              // Archetype C: Engineering / BIM Dual-Monitor Workstation with screen bounce
              float monA = (1.0 - smoothstep(0.08, 0.12, abs(hitPos.x - 0.36))) *
                           smoothstep(0.30, 0.33, hitPos.y) * (1.0 - smoothstep(0.47, 0.50, hitPos.y));
              float monB = (1.0 - smoothstep(0.08, 0.12, abs(hitPos.x - 0.62))) *
                           smoothstep(0.30, 0.33, hitPos.y) * (1.0 - smoothstep(0.47, 0.50, hitPos.y));
              vec3 screenCol = mix(vec3(0.42, 0.82, 1.15), vec3(1.1, 0.78, 0.42), ipmHash(roomCell + 5.9));
              roomCol = officeCol * 0.44 * deskSil * ceilFalloff * roomAo + screenCol * (monA + monB) * 1.15;
            } else {
              // Archetype D: Split glass-partition corridor with illuminated doorway portal
              float doorPortal = (1.0 - smoothstep(0.14, 0.17, abs(hitPos.x - 0.52))) *
                                 (1.0 - smoothstep(0.76, 0.80, hitPos.y));
              roomCol = officeCol * (0.28 + doorPortal * 0.82) * roomAo;
            }
          } else if (hitPlane == 1) {
            // Ceiling plane with archetype-matched luminaires
            if (archSeed >= 0.28 && archSeed < 0.54) {
              // Circular suspended halo ring pendant
              float rRing = length(vec2(hitPos.x - 0.5, (hitPos.z - roomDepth * 0.45) / roomDepth));
              float halo = 1.0 - smoothstep(0.03, 0.09, abs(rRing - 0.22));
              roomCol = mix(officeCol, kelvinWarm, 0.5) * (0.22 + halo * 1.65) * roomAo;
            } else {
              // Dual recessed architectural linear LED troffer slots
              float stripA = (1.0 - smoothstep(0.035, 0.13, abs(hitPos.x - 0.30))) * (1.0 - smoothstep(0.12, 0.76, depthNorm));
              float stripB = (1.0 - smoothstep(0.035, 0.13, abs(hitPos.x - 0.70))) * (1.0 - smoothstep(0.12, 0.76, depthNorm));
              roomCol = officeCol * (0.22 + clamp(stripA + stripB, 0.0, 1.3) * 1.55) * roomAo;
            }
          } else if (hitPlane == 2) {
            // Polished concrete/carpet floor slab catching warm overhead luminaire pool
            float pool = exp(-pow((hitPos.x - 0.5) * 2.1, 2.0) - pow((depthNorm - 0.42) * 1.9, 2.0));
            roomCol = officeCol * (0.14 + pool * 0.28) * roomAo;
          } else {
            // Side partition wall with vertical ceiling-wash gradient & framing mullion shadow
            roomCol = officeCol * 0.36 * ceilFalloff * roomAo;
          }

          // Mechanical refuge floors (12 & 24) get deep plenum shadow + faint blue-steel louver glow
          float mechSlats = isMechFloor * (0.5 + 0.5 * sin(roomUv.y * 34.0)) * 0.05;
          vec3 mechCol = vec3(0.30, 0.44, 0.64) * mechSlats;

          // Varied-height interior architectural venetian / roller blinds
          float blindRand = ipmHash(roomCell + 7.7);
          float blindDrop = 0.36 + ipmHash(roomCell + 13.4) * 0.36;
          float blind = step(0.70, blindRand) * smoothstep(blindDrop, blindDrop + 0.04, roomUv.y);
          float blindSlats = 0.22 + 0.12 * sin(roomUv.y * 44.0);
          float litMult = mix(1.0, blindSlats, blind);

          // Double-glazed IGU Low-E thin-film spectral interference (emerald-teal -> champagne-gold -> subtle violet)
          float viewCos = clamp(abs(dot(ipmN, viewDir)), 0.0, 1.0);
          float fres = pow(1.0 - viewCos, 3.0);
          float lowEFres = pow(1.0 - viewCos, 4.2);
          vec3 tfTeal = vec3(0.18, 0.48, 0.56);
          vec3 tfGold = vec3(0.96, 0.74, 0.44);
          vec3 tfViolet = vec3(0.46, 0.34, 0.62);
          vec3 thinFilm = fres < 0.55
            ? mix(tfTeal, tfGold, fres / 0.55)
            : mix(tfGold, tfViolet, (fres - 0.55) / 0.45);
          // Secondary inner-pane double-reflection ghost highlight
          float ghostPane = pow(1.0 - viewCos, 6.0) * 0.16;
          vec3 skySheen = (thinFilm * lowEFres * 0.30 + vec3(0.78, 0.88, 1.0) * ghostPane) * windowMask;

          totalEmissiveRadiance += (roomCol * isLit * litMult + mechCol) * windowMask * uRoomGlow * (1.0 - fres * 0.72) + skySheen;
          if (uIpmScanStrength > 0.005) {
            float ipmScanDist = abs(vIpmWorldPos.y - uIpmScanY);
            float ipmScanBand = 1.0 - smoothstep(uIpmScanHalf * 0.55, uIpmScanHalf, ipmScanDist);
            float ipmScanLine = 1.0 - smoothstep(0.0, 0.09, ipmScanDist);
            float ipmScanPulse = 0.82 + 0.18 * sin(uIpmScanTime * 3.2 + (vIpmWorldPos.x + vIpmWorldPos.z) * 0.45);
            totalEmissiveRadiance += vec3(1.15, 0.48, 0.18) * (ipmScanBand * (0.14 + fres * 0.42) + ipmScanLine * 0.92) * ipmScanPulse * uIpmScanStrength;
          }
          if (uIpmWaveAmp > 0.005 && uIpmWaveAge >= 0.0 && uIpmWaveAge < 2.6) {
            float ipmWaveFront = abs(vIpmWorldPos.y - uIpmWaveOriginY) - uIpmWaveAge * 28.0;
            float ipmWaveEnv = exp(-abs(ipmWaveFront) * 1.05) * exp(-uIpmWaveAge * 1.3) * uIpmWaveAmp;
            float frameMask = 1.0 - innerClear * 0.72;
            totalEmissiveRadiance += vec3(1.32, 0.58, 0.20) * ipmWaveEnv * (frameMask * 0.75 + fres * 0.65);
          }`,
        );
    };

    return mat;
  }

  /**
   * Injects world-space architectural window grids with varied warm/cool Kelvin lighting
   * and glossy-vs-matte roughness breakup into surrounding mid-rise urban buildings.
   */
  private applyCityWindowFacadeShader(mat: THREE.MeshStandardMaterial): void {
    const uniforms = this.cityFacadeUniforms;
    mat.customProgramCacheKey = () => "8peaks-city-windows-v1";
    mat.onBeforeCompile = (shader) => {
      shader.uniforms.uCityDusk = uniforms.uDuskGlow;
      shader.vertexShader = shader.vertexShader
        .replace(
          "#include <common>",
          `#include <common>
          varying vec3 vCityWorldPos;
          varying vec3 vCityWorldNormal;`,
        )
        .replace(
          "#include <worldpos_vertex>",
          `#include <worldpos_vertex>
          vec4 cwPos = modelMatrix * vec4(transformed, 1.0);
          #ifdef USE_INSTANCING
            cwPos = modelMatrix * instanceMatrix * vec4(transformed, 1.0);
          #endif
          vCityWorldPos = cwPos.xyz;
          vec3 cNorm = objectNormal;
          #ifdef USE_INSTANCING
            cNorm = mat3(instanceMatrix) * cNorm;
          #endif
          vCityWorldNormal = normalize(mat3(modelMatrix) * cNorm);`,
        );

      shader.fragmentShader = shader.fragmentShader
        .replace(
          "#include <common>",
          `#include <common>
          uniform float uCityDusk;
          varying vec3 vCityWorldPos;
          varying vec3 vCityWorldNormal;

          float cityHash(vec2 p) {
            p = fract(p * vec2(123.34, 456.21));
            p += dot(p, p + 45.32);
            return fract(p.x * p.y);
          }`,
        )
        .replace(
          "#include <roughnessmap_fragment>",
          `#include <roughnessmap_fragment>
          vec3 cN = normalize(vCityWorldNormal);
          float cIsZ = step(0.5, abs(cN.z));
          float cSideMask = 1.0 - smoothstep(0.55, 0.75, abs(cN.y));
          float cU = mix(vCityWorldPos.z, vCityWorldPos.x, cIsZ);
          float cV = vCityWorldPos.y;
          vec2 cGridUv = vec2(fract(cU / 2.2), fract(cV / 1.45));
          float cWinMask = smoothstep(0.14, 0.20, cGridUv.x) * (1.0 - smoothstep(0.80, 0.86, cGridUv.x)) *
                           smoothstep(0.18, 0.24, cGridUv.y) * (1.0 - smoothstep(0.76, 0.82, cGridUv.y)) *
                           cSideMask * smoothstep(1.1, 2.0, cV);
          // Glass window bays reflect dusk sky crisply while concrete spandrels stay matte
          roughnessFactor = mix(0.84, 0.16, cWinMask);`,
        )
        .replace(
          "#include <emissivemap_fragment>",
          `#include <emissivemap_fragment>
          vec2 cCell = floor(vec2(cU / 2.2 + cIsZ * 17.0, cV / 1.45));
          float cOcc = cityHash(cCell + floor(vCityWorldPos.xz * 0.08));
          float cLit = step(0.58, cOcc) * cWinMask;
          float cTemp = cityHash(cCell + 9.4);
          vec3 cWinCol = mix(vec3(1.0, 0.72, 0.38), vec3(0.76, 0.88, 1.0), smoothstep(0.55, 0.92, cTemp));
          float cIntensity = mix(0.06, 0.82, uCityDusk) * (0.65 + 0.35 * cityHash(cCell + 2.1));
          totalEmissiveRadiance += cWinCol * cLit * cIntensity;`,
        );
    };
  }

  /**
   * Injects lightweight GPU vertex wind sway for instanced tropical tree canopies & shrubs.
   * Strictly static when uWindTime is 0 (prefers-reduced-motion).
   */
  private applyFoliageWindShader(mat: THREE.MeshStandardMaterial): void {
    const uniforms = this.foliageWindUniforms;
    mat.customProgramCacheKey = () => "8peaks-tropical-wind-v3";
    mat.onBeforeCompile = (shader) => {
      shader.uniforms.uWindTime = uniforms.uWindTime;
      shader.uniforms.uGust = uniforms.uGust;
      shader.uniforms.uCursorGroundPos = uniforms.uCursorGroundPos;
      shader.uniforms.uCursorImpulse = uniforms.uCursorImpulse;
      shader.vertexShader = shader.vertexShader
        .replace(
          "#include <common>",
          `#include <common>
          uniform float uWindTime;
          uniform float uGust;
          uniform vec3 uCursorGroundPos;
          uniform float uCursorImpulse;`,
        )
        .replace(
          "#include <begin_vertex>",
          `#include <begin_vertex>
          vec3 instOffset = vec3(0.0);
          #ifdef USE_INSTANCING
            instOffset = vec3(instanceMatrix[3][0], instanceMatrix[3][1], instanceMatrix[3][2]);
          #endif
          // Height-weighted (cantilever) bending: amplitude grows ~quadratically with height,
          // gust-modulated, plus a stiffer high-frequency leaf flutter layer.
          float hgt = clamp(transformed.y + 0.8, 0.0, 6.0);
          float swayAmp = clamp(hgt * hgt * 0.012 + hgt * 0.03, 0.0, 0.2) * (1.0 + uGust * 1.8);
          float phase = instOffset.x * 0.35 + instOffset.z * 0.27;
          float travel = uWindTime * (1.2 + uGust * 0.9) - (instOffset.x * 0.8 + instOffset.z * 0.35) * 0.18;
          transformed.x += sin(travel + phase + transformed.y * 1.4) * swayAmp;
          transformed.z += cos(travel * 0.78 + phase * 1.3) * swayAmp * 0.75;
          // Interactive cursor aerodynamic rustle on hovered tree canopies
          if (uCursorImpulse > 0.01) {
            float cDist = distance(instOffset.xz, uCursorGroundPos.xz);
            float cPush = (1.0 - smoothstep(0.0, 5.5, cDist)) * uCursorImpulse * clamp(hgt * 0.25, 0.0, 1.0);
            vec2 away = normalize(instOffset.xz - uCursorGroundPos.xz + vec2(0.001));
            transformed.xz += away * cPush * 0.28;
          }
          float flutter = sin(uWindTime * 7.3 + phase * 3.1 + transformed.x * 5.0 + transformed.z * 4.0) * 0.012 * (0.4 + uGust);
          transformed.x += flutter * step(0.6, hgt);
          transformed.y += flutter * 0.6 * step(0.6, hgt);`,
        );
    };
  }

  private createSafetyMeshTexture(): THREE.CanvasTexture {
    const size = 128;
    const canvas = document.createElement("canvas");
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext("2d")!;
    ctx.clearRect(0, 0, size, size);

    // Translucent dark safety-netting base with woven orange/slate reinforcement grid
    ctx.fillStyle = "rgba(38, 44, 54, 0.42)";
    ctx.fillRect(0, 0, size, size);

    ctx.strokeStyle = "rgba(255, 118, 48, 0.62)";
    ctx.lineWidth = 2;
    for (let i = 0; i < size; i += 16) {
      ctx.beginPath();
      ctx.moveTo(i, 0);
      ctx.lineTo(i, size);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(0, i);
      ctx.lineTo(size, i);
      ctx.stroke();
    }

    // Fine intermediate mesh threads
    ctx.strokeStyle = "rgba(210, 218, 228, 0.28)";
    ctx.lineWidth = 1;
    for (let i = 8; i < size; i += 16) {
      ctx.beginPath();
      ctx.moveTo(i, 0);
      ctx.lineTo(i, size);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(0, i);
      ctx.lineTo(size, i);
      ctx.stroke();
    }

    // Horizontal safety-orange catch-deck warning band along top & bottom edges
    ctx.fillStyle = "rgba(255, 107, 43, 0.82)";
    ctx.fillRect(0, 0, size, 8);
    ctx.fillRect(0, size - 8, size, 8);

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(5, 2);
    tex.needsUpdate = true;
    return tex;
  }

  private createTrafficGlowTexture(): THREE.CanvasTexture {
    const w = 128;
    const h = 32;
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext("2d")!;
    const grad = ctx.createRadialGradient(w * 0.5, h * 0.5, 2, w * 0.5, h * 0.5, w * 0.5);
    grad.addColorStop(0.0, "rgba(255, 255, 255, 1.0)");
    grad.addColorStop(0.35, "rgba(255, 255, 255, 0.55)");
    grad.addColorStop(0.75, "rgba(255, 255, 255, 0.14)");
    grad.addColorStop(1.0, "rgba(255, 255, 255, 0.0)");
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.needsUpdate = true;
    return tex;
  }

  private buildClimbingJumpForm(
    steelMat: THREE.MeshStandardMaterial,
    orangeMat: THREE.MeshStandardMaterial,
  ): { group: THREE.Group; glowMat: THREE.MeshBasicMaterial } {
    const group = new THREE.Group();
    const meshTex = this.createSafetyMeshTexture();
    this.extraTextures.push(meshTex);

    const netMat = new THREE.MeshStandardMaterial({
      map: meshTex,
      transparent: true,
      opacity: 0.78,
      roughness: 0.72,
      metalness: 0.12,
      side: THREE.DoubleSide,
      depthWrite: false,
    });

    const collarW = TOWER_W + 1.05;
    const collarD = TOWER_D + 1.05;
    const collarH = FLOOR_HEIGHT * 2.65;

    // Translucent 4-sided climbing safety-mesh screen wrapping top 3 active pouring floors
    const panelN = new THREE.Mesh(new THREE.PlaneGeometry(collarW, collarH), netMat);
    panelN.position.set(0, 0, -collarD * 0.5);
    const panelS = panelN.clone();
    panelS.position.z = collarD * 0.5;
    const panelW = new THREE.Mesh(new THREE.PlaneGeometry(collarD, collarH), netMat);
    panelW.rotation.y = Math.PI * 0.5;
    panelW.position.set(-collarW * 0.5, 0, 0);
    const panelE = panelW.clone();
    panelE.position.x = collarW * 0.5;
    group.add(panelN, panelS, panelW, panelE);

    // Hydraulic outrigger vertical mast rails & perimeter catch-deck platforms
    const railGeo = new THREE.BoxGeometry(0.16, collarH + 0.55, 0.22);
    for (const rx of [-collarW * 0.36, 0, collarW * 0.36]) {
      for (const rz of [-collarD * 0.5, collarD * 0.5]) {
        const rail = new THREE.Mesh(railGeo, orangeMat);
        rail.position.set(rx, 0.15, rz);
        group.add(rail);
      }
    }
    for (const rz of [-collarD * 0.25, collarD * 0.25]) {
      for (const rx of [-collarW * 0.5, collarW * 0.5]) {
        const rail = new THREE.Mesh(railGeo, orangeMat);
        rail.rotation.y = Math.PI * 0.5;
        rail.position.set(rx, 0.15, rz);
        group.add(rail);
      }
    }

    // Perimeter working catch-deck ledges
    const deckX = new THREE.BoxGeometry(collarW + 0.32, 0.12, 0.58);
    const deckZ = new THREE.BoxGeometry(0.58, 0.12, collarD + 0.32);
    for (const dy of [-collarH * 0.48, collarH * 0.48]) {
      const dn = new THREE.Mesh(deckX, steelMat);
      dn.position.set(0, dy, -collarD * 0.5);
      const ds = dn.clone();
      ds.position.z = collarD * 0.5;
      const dw = new THREE.Mesh(deckZ, steelMat);
      dw.position.set(-collarW * 0.5, dy, 0);
      const de = dw.clone();
      de.position.x = collarW * 0.5;
      group.add(dn, ds, dw, de);
    }

    // Warm active-deck work light strip glowing beneath top catch-deck at dusk
    const glowMat = new THREE.MeshBasicMaterial({
      color: 0xffd28e,
      transparent: true,
      opacity: 0.0,
    });
    const stripN = new THREE.Mesh(new THREE.BoxGeometry(collarW - 0.8, 0.1, 0.08), glowMat);
    stripN.position.set(0, collarH * 0.28, -collarD * 0.5 + 0.18);
    const stripS = stripN.clone();
    stripS.position.z = collarD * 0.5 - 0.18;
    group.add(stripN, stripS);

    group.visible = false;
    return { group, glowMat };
  }

  /**
   * Instanced Philippine tropical multi-canopy trees & perimeter foliage clusters
   * with organic perturbed icosahedron crowns, bark trunks, natural tint scatter, and wind sway.
   */
  private buildTropicalFoliage(): void {
    let seed = 6719;
    const rand = () => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };

    // Perturb an icosahedron deterministically for organic leafy canopy lobes (never blocky cones)
    const canopyGeo = new THREE.IcosahedronGeometry(1.0, 2);
    const posAttr = canopyGeo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < posAttr.count; i++) {
      const vx = posAttr.getX(i);
      const vy = posAttr.getY(i);
      const vz = posAttr.getZ(i);
      const bump =
        1.0 +
        0.16 * Math.sin(vx * 4.2 + vy * 3.1) * Math.cos(vz * 3.7) +
        0.10 * Math.sin(vz * 6.3 - vx * 5.1);
      posAttr.setXYZ(i, vx * bump, vy * bump * 0.74, vz * bump);
    }
    canopyGeo.computeVertexNormals();

    const trunkGeo = new THREE.CylinderGeometry(0.11, 0.23, 1.0, 7);
    trunkGeo.translate(0, 0.5, 0);

    const barkMat = new THREE.MeshStandardMaterial({
      color: 0x3b2f26,
      roughness: 0.94,
      metalness: 0.02,
    });

    const foliageMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.82,
      metalness: 0.04,
      envMapIntensity: 0.72,
    });
    this.applyFoliageWindShader(foliageMat);

    // Curated tree placements along PCCP roadway verge, outer site perimeter & urban buffer
    // while keeping the central camera-to-tower hero framing corridor completely clear
    const treeSpecs: { x: number; z: number; h: number; r: number }[] = [
      // PCCP South Roadway tropical boulevard avenue (west & east flanks)
      { x: -21.5, z: 14.8, h: 3.4, r: 2.3 },
      { x: -16.4, z: 14.9, h: 3.1, r: 2.0 },
      { x: -11.2, z: 15.1, h: 2.7, r: 1.75 },
      { x: 11.4, z: 15.0, h: 2.9, r: 1.85 },
      { x: 16.8, z: 14.8, h: 3.5, r: 2.25 },
      { x: 22.2, z: 14.7, h: 3.2, r: 2.1 },
      { x: 27.6, z: 14.5, h: 3.6, r: 2.35 },
      { x: -27.4, z: 14.4, h: 3.7, r: 2.4 },
      // West & Northwest site buffer & yard perimeter
      { x: -22.8, z: 6.4, h: 3.9, r: 2.5 },
      { x: -23.6, z: -0.4, h: 4.2, r: 2.7 },
      { x: -22.2, z: -7.8, h: 3.8, r: 2.4 },
      { x: -18.5, z: -13.6, h: 4.1, r: 2.65 },
      { x: -11.8, z: -14.8, h: 3.6, r: 2.3 },
      { x: -4.2, z: -15.4, h: 3.3, r: 2.15 },
      // North & East perimeter tropical rain-tree clusters
      { x: 4.8, z: -15.2, h: 3.7, r: 2.4 },
      { x: 12.4, z: -14.4, h: 4.0, r: 2.55 },
      { x: 19.6, z: -12.6, h: 3.8, r: 2.45 },
      { x: 24.4, z: -6.8, h: 4.3, r: 2.75 },
      { x: 25.2, z: 0.6, h: 3.9, r: 2.45 },
      { x: 24.6, z: 7.4, h: 3.5, r: 2.2 },
      // Outer mid-distance urban parkette clusters softening horizon ground edges
      { x: -32.0, z: -16.0, h: 4.6, r: 3.0 },
      { x: -33.5, z: 4.0, h: 4.4, r: 2.85 },
      { x: 32.5, z: -14.0, h: 4.5, r: 2.9 },
      { x: 33.0, z: 4.5, h: 4.2, r: 2.7 },
      { x: -29.0, z: 21.0, h: 3.8, r: 2.4 },
      { x: 29.5, z: 20.5, h: 3.9, r: 2.5 },
    ];

    const trunkMatrices: THREE.Matrix4[] = [];
    const canopyItems: { mat: THREE.Matrix4; color: THREE.Color }[] = [];
    const palette = [
      new THREE.Color("#1f3a24"),
      new THREE.Color("#29482a"),
      new THREE.Color("#33542f"),
      new THREE.Color("#254229"),
      new THREE.Color("#3d5e34"),
    ];

    for (const t of treeSpecs) {
      // Main slightly leaning trunk
      this.tmpObj.position.set(t.x, 0, t.z);
      this.tmpObj.rotation.set((rand() - 0.5) * 0.08, rand() * Math.PI * 2, (rand() - 0.5) * 0.08);
      this.tmpObj.scale.set(0.85 + rand() * 0.35, t.h, 0.85 + rand() * 0.35);
      this.tmpObj.updateMatrix();
      trunkMatrices.push(this.tmpObj.matrix.clone());

      // Forked secondary branch limb for mature silhouette
      this.tmpObj.position.set(t.x, t.h * 0.55, t.z);
      this.tmpObj.rotation.set(0.42 + rand() * 0.25, rand() * Math.PI * 2, 0.28);
      this.tmpObj.scale.set(0.48, t.h * 0.45, 0.48);
      this.tmpObj.updateMatrix();
      trunkMatrices.push(this.tmpObj.matrix.clone());

      // 5 overlapping organic multi-canopy lobes per tropical tree
      for (let lobe = 0; lobe < 5; lobe++) {
        const ang = (lobe / 5) * Math.PI * 2 + rand() * 0.7;
        const dist = lobe === 0 ? 0.15 : t.r * (0.34 + rand() * 0.32);
        const ly = t.h + (lobe === 0 ? 0.65 : (rand() - 0.28) * 0.95);
        const sx = t.r * (lobe === 0 ? 0.74 : 0.46 + rand() * 0.28);
        const sy = sx * (0.68 + rand() * 0.26);
        const sz = sx * (0.86 + rand() * 0.28);

        this.tmpObj.position.set(t.x + Math.cos(ang) * dist, ly, t.z + Math.sin(ang) * dist);
        this.tmpObj.rotation.set((rand() - 0.5) * 0.3, rand() * Math.PI * 2, (rand() - 0.5) * 0.3);
        this.tmpObj.scale.set(sx, sy, sz);
        this.tmpObj.updateMatrix();

        const baseCol = palette[Math.floor(rand() * palette.length)].clone();
        // Upper crown lobes catch slightly brighter olive warmth
        baseCol.offsetHSL((rand() - 0.5) * 0.02, (rand() - 0.5) * 0.05, lobe === 0 ? 0.04 : (rand() - 0.5) * 0.04);
        canopyItems.push({ mat: this.tmpObj.matrix.clone(), color: baseCol });
      }
    }

    // Perimeter low tropical shrub & ornamental bush clusters lining road shoulder & yard curbs
    const shrubCoords: [number, number][] = [
      [-19.2, 14.3], [-14.0, 14.4], [-8.8, 14.5], [8.8, 14.5], [14.2, 14.4], [19.6, 14.3],
      [-18.8, 8.2], [-17.4, 8.6], [19.8, 8.3], [21.6, 7.9],
      [-12.6, -9.2], [-7.4, -10.8], [7.6, -10.6], [13.2, -9.4],
      [-20.4, -3.5], [22.4, -2.5], [-25.0, 11.0], [25.0, 11.2],
    ];
    for (const [sx, sz] of shrubCoords) {
      const count = 2 + Math.floor(rand() * 2);
      for (let k = 0; k < count; k++) {
        const rad = 0.65 + rand() * 0.65;
        this.tmpObj.position.set(sx + (rand() - 0.5) * 1.4, rad * 0.42, sz + (rand() - 0.5) * 1.1);
        this.tmpObj.rotation.set(0, rand() * Math.PI * 2, 0);
        this.tmpObj.scale.set(rad * 1.25, rad * 0.72, rad * 1.15);
        this.tmpObj.updateMatrix();
        const col = palette[Math.floor(rand() * palette.length)].clone();
        col.offsetHSL(0.01, 0.03, -0.02 + rand() * 0.04);
        canopyItems.push({ mat: this.tmpObj.matrix.clone(), color: col });
      }
    }

    const trunksMesh = new THREE.InstancedMesh(trunkGeo, barkMat, trunkMatrices.length);
    trunksMesh.castShadow = true;
    trunksMesh.receiveShadow = true;
    for (let i = 0; i < trunkMatrices.length; i++) {
      trunksMesh.setMatrixAt(i, trunkMatrices[i]);
    }
    trunksMesh.instanceMatrix.needsUpdate = true;

    const canopyMesh = new THREE.InstancedMesh(canopyGeo, foliageMat, canopyItems.length);
    canopyMesh.castShadow = true;
    canopyMesh.receiveShadow = true;
    for (let i = 0; i < canopyItems.length; i++) {
      canopyMesh.setMatrixAt(i, canopyItems[i].mat);
      canopyMesh.setColorAt(i, canopyItems[i].color);
    }
    canopyMesh.instanceMatrix.needsUpdate = true;
    if (canopyMesh.instanceColor) canopyMesh.instanceColor.needsUpdate = true;

    this.scene.add(trunksMesh, canopyMesh);
  }

  /**
   * Instanced moving warm-white headlight & crimson taillight vehicle streaks
   * + matched wet-pavement reflection smears gliding along the PCCP roadway at golden hour & dusk.
   */
  private buildRoadwayTraffic(): {
    group: THREE.Group;
    headlightMesh: THREE.InstancedMesh;
    taillightMesh: THREE.InstancedMesh;
    headReflectMesh: THREE.InstancedMesh;
    tailReflectMesh: THREE.InstancedMesh;
    headlightMat: THREE.MeshBasicMaterial;
    taillightMat: THREE.MeshBasicMaterial;
    headReflectMat: THREE.MeshBasicMaterial;
    tailReflectMat: THREE.MeshBasicMaterial;
  } {
    const group = new THREE.Group();
    const streakTex = this.createTrafficGlowTexture();
    this.extraTextures.push(streakTex);

    // 8 vehicles split across eastbound (z=10.65) and westbound (z=12.15) lanes
    const specs: TrafficVehicleMeta[] = [
      { laneZ: 10.65, dir: 1, speed: 6.8, phase: 0.04, length: 2.3 },
      { laneZ: 10.65, dir: 1, speed: 8.2, phase: 0.31, length: 2.8 },
      { laneZ: 10.65, dir: 1, speed: 6.2, phase: 0.58, length: 2.1 },
      { laneZ: 10.65, dir: 1, speed: 7.4, phase: 0.82, length: 2.5 },
      { laneZ: 12.15, dir: -1, speed: 7.5, phase: 0.14, length: 2.6 },
      { laneZ: 12.15, dir: -1, speed: 6.4, phase: 0.43, length: 2.2 },
      { laneZ: 12.15, dir: -1, speed: 8.4, phase: 0.69, length: 2.9 },
      { laneZ: 12.15, dir: -1, speed: 6.9, phase: 0.91, length: 2.3 },
    ];
    this.trafficVehicles.push(...specs);

    // 2 lamps per vehicle (left + right beam) = specs.length * 2 instances
    const count = specs.length * 2;
    const lampGeo = new THREE.BoxGeometry(1.0, 0.11, 0.14);
    const reflectGeo = new THREE.PlaneGeometry(1.0, 0.42);
    reflectGeo.rotateX(-Math.PI * 0.5);

    // HDR-boosted colors trigger crisp selective bloom under AgX without washing out scene
    const headlightMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(1.45, 1.32, 1.05),
      transparent: true,
      opacity: 0.0,
      toneMapped: false,
    });
    const taillightMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(1.65, 0.22, 0.16),
      transparent: true,
      opacity: 0.0,
      toneMapped: false,
    });
    const headReflectMat = new THREE.MeshBasicMaterial({
      map: streakTex,
      color: new THREE.Color("#ffe5b8"),
      transparent: true,
      opacity: 0.0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -3,
    });
    const tailReflectMat = new THREE.MeshBasicMaterial({
      map: streakTex,
      color: new THREE.Color("#ff3a28"),
      transparent: true,
      opacity: 0.0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -3,
    });

    const headlightMesh = new THREE.InstancedMesh(lampGeo, headlightMat, count);
    const taillightMesh = new THREE.InstancedMesh(lampGeo, taillightMat, count);
    const headReflectMesh = new THREE.InstancedMesh(reflectGeo, headReflectMat, count);
    const tailReflectMesh = new THREE.InstancedMesh(reflectGeo, tailReflectMat, count);

    group.add(headlightMesh, taillightMesh, headReflectMesh, tailReflectMesh);
    group.visible = false;

    return {
      group,
      headlightMesh,
      taillightMesh,
      headReflectMesh,
      tailReflectMesh,
      headlightMat,
      taillightMat,
      headReflectMat,
      tailReflectMat,
    };
  }

  private buildVolumetricGodRays(): { group: THREE.Group; mat: THREE.ShaderMaterial } {
    const group = new THREE.Group();
    const mat = new THREE.ShaderMaterial({
      vertexShader: GODRAY_VERT,
      fragmentShader: GODRAY_FRAG,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      uniforms: {
        uOpacity: { value: 0.0 },
        uTime: { value: 0.0 },
        uColor: { value: new THREE.Color("#ffb56b") },
      },
    });

    const planeGeo = new THREE.PlaneGeometry(14, 52);
    for (let i = 0; i < 3; i++) {
      const ray = new THREE.Mesh(planeGeo, mat);
      ray.position.set(-4 + i * 5.2, 20, -2 + i * 2.1);
      ray.rotation.set(0.18, 0.55 + i * 0.38, -0.58);
      group.add(ray);
    }

    group.visible = false;
    return { group, mat };
  }

  private createAoDecal(tex: THREE.CanvasTexture, w: number, d: number, opacity: number): THREE.Mesh {
    const mat = new THREE.MeshBasicMaterial({
      map: tex,
      transparent: true,
      opacity,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, d), mat);
    mesh.rotation.x = -Math.PI * 0.5;
    return mesh;
  }

  private buildAtmosphericDust(): { points: THREE.Points; mat: THREE.ShaderMaterial } {
    const count = 210;
    const positions = new Float32Array(count * 3);
    const phases = new Float32Array(count);

    let seed = 8801;
    const rand = () => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };

    for (let i = 0; i < count; i++) {
      positions[i * 3] = (rand() - 0.5) * 56;
      positions[i * 3 + 1] = 1 + rand() * 36;
      positions[i * 3 + 2] = (rand() - 0.5) * 42;
      phases[i] = rand();
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    geo.setAttribute("aPhase", new THREE.BufferAttribute(phases, 1));

    const mat = new THREE.ShaderMaterial({
      vertexShader: DUST_VERT,
      fragmentShader: DUST_FRAG,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: {
        uTime: { value: 0 },
        uGust: { value: 0 },
        uWindVec: { value: new THREE.Vector2(0.82, 0.38) },
        uCursorGroundPos: { value: new THREE.Vector3(0, -100, 0) },
        uCursorImpulse: { value: 0 },
        uColor: { value: new THREE.Color("#ffd09c") },
        uOpacity: { value: 0.4 },
      },
    });

    return { points: new THREE.Points(geo, mat), mat };
  }

  /** Two wind-advected, domain-warped ground-mist layers (physically drifting low fog banks). */
  private buildGroundMist(): { group: THREE.Group; mat: THREE.ShaderMaterial } {
    const group = new THREE.Group();
    const mat = new THREE.ShaderMaterial({
      vertexShader: MIST_VERT,
      fragmentShader: MIST_FRAG,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      uniforms: {
        uTime: { value: 0 },
        uWind: { value: new THREE.Vector2(0.012, 0.005) },
        uStrength: { value: 0.22 },
        uScale: { value: 0.045 },
        uDuskGlow: { value: 0.0 },
        uColor: { value: new THREE.Color("#9fb2cc") },
      },
    });
    const geo = new THREE.PlaneGeometry(150, 150, 1, 1);
    for (const y of [0.55, 1.7]) {
      const plane = new THREE.Mesh(geo, mat);
      plane.rotation.x = -Math.PI * 0.5;
      plane.position.y = y;
      plane.renderOrder = 4;
      group.add(plane);
    }
    return { group, mat };
  }

  private buildSiteAndExcavation(
    soilMat: THREE.MeshStandardMaterial,
    concreteMat: THREE.MeshStandardMaterial,
    steelMat: THREE.MeshStandardMaterial,
    orangeMat: THREE.MeshStandardMaterial,
    curbMat: THREE.MeshPhysicalMaterial,
  ): void {
    const outer = 120;
    const hw = PIT_WIDTH * 0.5;
    const hd = PIT_LENGTH * 0.5;

    const northSlab = new THREE.Mesh(new THREE.BoxGeometry(outer * 2, 0.6, outer - hd), soilMat);
    northSlab.position.set(0, -0.3, -(hd + (outer - hd) * 0.5));
    northSlab.receiveShadow = true;

    const southSlab = new THREE.Mesh(new THREE.BoxGeometry(outer * 2, 0.6, outer - hd), soilMat);
    southSlab.position.set(0, -0.3, hd + (outer - hd) * 0.5);
    southSlab.receiveShadow = true;

    const westSlab = new THREE.Mesh(new THREE.BoxGeometry(outer - hw, 0.6, PIT_LENGTH), soilMat);
    westSlab.position.set(-(hw + (outer - hw) * 0.5), -0.3, 0);
    westSlab.receiveShadow = true;

    const eastSlab = new THREE.Mesh(new THREE.BoxGeometry(outer - hw, 0.6, PIT_LENGTH), soilMat);
    eastSlab.position.set(hw + (outer - hw) * 0.5, -0.3, 0);
    eastSlab.receiveShadow = true;

    this.scene.add(northSlab, southSlab, westSlab, eastSlab);

    // Beveled site concrete apron curbing
    const apronW = PIT_WIDTH + 4.4;
    const curbThickness = 2.2;
    const curbN = new THREE.Mesh(new RoundedBoxGeometry(apronW, 0.14, curbThickness, 2, 0.04), curbMat);
    curbN.position.set(0, 0.07, -(hd + curbThickness * 0.5));
    curbN.receiveShadow = true;
    const curbS = curbN.clone();
    curbS.position.z = hd + curbThickness * 0.5;
    const curbW = new THREE.Mesh(new RoundedBoxGeometry(curbThickness, 0.14, PIT_LENGTH, 2, 0.04), curbMat);
    curbW.position.set(-(hw + curbThickness * 0.5), 0.07, 0);
    curbW.receiveShadow = true;
    const curbE = curbW.clone();
    curbE.position.x = hw + curbThickness * 0.5;
    this.scene.add(curbN, curbS, curbW, curbE);

    const pitFloor = new THREE.Mesh(new THREE.BoxGeometry(PIT_WIDTH + 0.4, 0.5, PIT_LENGTH + 0.4), soilMat);
    pitFloor.position.y = -PIT_DEPTH - 0.25;
    pitFloor.receiveShadow = true;
    this.scene.add(pitFloor);

    const wallThick = 0.55;
    const wallN = new THREE.Mesh(new THREE.BoxGeometry(PIT_WIDTH + wallThick * 2, PIT_DEPTH, wallThick), concreteMat);
    wallN.position.set(0, -PIT_DEPTH * 0.5, -(hd + wallThick * 0.5));
    wallN.receiveShadow = true;
    const wallS = wallN.clone();
    wallS.position.z = hd + wallThick * 0.5;
    const wallW = new THREE.Mesh(new THREE.BoxGeometry(wallThick, PIT_DEPTH, PIT_LENGTH), concreteMat);
    wallW.position.set(-(hw + wallThick * 0.5), -PIT_DEPTH * 0.5, 0);
    wallW.receiveShadow = true;
    const wallE = wallW.clone();
    wallE.position.x = hw + wallThick * 0.5;
    this.scene.add(wallN, wallS, wallW, wallE);

    const waleXGeo = new THREE.BoxGeometry(PIT_WIDTH - 0.2, 0.28, 0.3);
    const waleZGeo = new THREE.BoxGeometry(0.3, 0.28, PIT_LENGTH - 0.2);
    for (const wy of [-1.4, -3.2]) {
      const wn = new THREE.Mesh(waleXGeo, steelMat);
      wn.position.set(0, wy, -hd + 0.16);
      const ws = wn.clone();
      ws.position.z = hd - 0.16;
      const ww = new THREE.Mesh(waleZGeo, steelMat);
      ww.position.set(-hw + 0.16, wy, 0);
      const we = ww.clone();
      we.position.x = hw - 0.16;
      this.scene.add(wn, ws, ww, we);
    }

    const strutGeo = new THREE.BoxGeometry(4.6, 0.22, 0.22);
    for (const [cx, cz, ry] of [
      [-hw + 1.4, -hd + 1.4, Math.PI * 0.25],
      [hw - 1.4, -hd + 1.4, -Math.PI * 0.25],
      [-hw + 1.4, hd - 1.4, -Math.PI * 0.25],
      [hw - 1.4, hd - 1.4, Math.PI * 0.25],
    ]) {
      const strut = new THREE.Mesh(strutGeo, steelMat);
      strut.position.set(cx, -1.4, cz);
      strut.rotation.y = ry;
      strut.castShadow = true;
      this.scene.add(strut);
    }

    const caissons = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.42, 0.42, 1.5, 10), concreteMat, 20);
    caissons.castShadow = true;
    caissons.receiveShadow = true;
    let cIdx = 0;
    for (let ix = 0; ix < 5; ix++) {
      for (let iz = 0; iz < 4; iz++) {
        this.tmpObj.position.set(lerp(-6.2, 6.2, ix / 4), -PIT_DEPTH + 0.75, lerp(-4.5, 4.5, iz / 3));
        this.tmpObj.rotation.set(0, 0, 0);
        this.tmpObj.scale.set(1, 1, 1);
        this.tmpObj.updateMatrix();
        caissons.setMatrixAt(cIdx++, this.tmpObj.matrix);
      }
    }
    caissons.instanceMatrix.needsUpdate = true;
    this.scene.add(caissons);

    const rebarCaps = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.24, 0.24, 0.65, 8), orangeMat, 6);
    [
      [-6.2, -4.5],
      [6.2, -4.5],
      [-6.2, 4.5],
      [6.2, 4.5],
      [0, -1.5],
      [0, 1.5],
    ].forEach(([px, pz], idx) => {
      this.tmpObj.position.set(px, -PIT_DEPTH + 1.65, pz);
      this.tmpObj.scale.set(1, 1, 1);
      this.tmpObj.updateMatrix();
      rebarCaps.setMatrixAt(idx, this.tmpObj.matrix);
    });
    rebarCaps.instanceMatrix.needsUpdate = true;
    this.scene.add(rebarCaps);
  }

  private buildSiteProps(
    concreteMat: THREE.MeshStandardMaterial,
    steelMat: THREE.MeshStandardMaterial,
    orangeMat: THREE.MeshStandardMaterial,
    galvMat: THREE.MeshStandardMaterial,
    contactShadowTex: THREE.CanvasTexture,
    lightPoolTex: THREE.CanvasTexture,
  ): {
    officeGlowMat: THREE.MeshBasicMaterial;
    barrierBeaconMat: THREE.MeshStandardMaterial;
    workTowersGroup: THREE.Group;
  } {
    // 1. Expanded perimeter concrete jersey barriers with safety-orange reflective caps & corner amber beacons
    const barrierPos: [number, number, number][] = [
      [-17.2, 9.2, 0],
      [-14.5, 9.2, 0],
      [-11.8, 9.2, 0],
      [-9.1, 9.2, 0],
      [-6.4, 9.2, 0],
      [6.4, 9.2, 0],
      [9.1, 9.2, 0],
      [11.8, 9.2, 0],
      [14.5, 9.2, 0],
      [17.2, 9.2, 0],
      [-19.2, 6.2, Math.PI * 0.5],
      [19.2, 6.2, Math.PI * 0.5],
    ];
    const barrierGeo = new RoundedBoxGeometry(2.4, 0.86, 0.56, 2, 0.08);
    const barriers = new THREE.InstancedMesh(barrierGeo, concreteMat, barrierPos.length);
    barriers.castShadow = true;
    barriers.receiveShadow = true;

    const capGeo = new THREE.BoxGeometry(2.26, 0.11, 0.42);
    const barrierCaps = new THREE.InstancedMesh(capGeo, orangeMat, barrierPos.length);
    barrierPos.forEach(([bx, bz, ry], i) => {
      this.tmpObj.position.set(bx, 0.43, bz);
      this.tmpObj.rotation.set(0, ry, 0);
      this.tmpObj.scale.set(1, 1, 1);
      this.tmpObj.updateMatrix();
      barriers.setMatrixAt(i, this.tmpObj.matrix);

      this.tmpObj.position.set(bx, 0.90, bz);
      this.tmpObj.updateMatrix();
      barrierCaps.setMatrixAt(i, this.tmpObj.matrix);
    });
    barriers.instanceMatrix.needsUpdate = true;
    barrierCaps.instanceMatrix.needsUpdate = true;
    this.scene.add(barriers, barrierCaps);

    // Flashing amber safety beacons on entrance & corner jersey barriers
    const barrierBeaconMat = new THREE.MeshStandardMaterial({
      color: 0xff9a28,
      emissive: new THREE.Color(0xff8c1a),
      emissiveIntensity: 0.4,
      roughness: 0.22,
      metalness: 0.15,
    });
    const beaconCoords: [number, number][] = [
      [-6.4, 9.2],
      [6.4, 9.2],
      [-17.2, 9.2],
      [17.2, 9.2],
      [-19.2, 6.2],
      [19.2, 6.2],
    ];
    const beaconMesh = new THREE.InstancedMesh(
      new THREE.CylinderGeometry(0.11, 0.13, 0.22, 8),
      barrierBeaconMat,
      beaconCoords.length,
    );
    beaconCoords.forEach(([bx, bz], i) => {
      this.tmpObj.position.set(bx, 1.06, bz);
      this.tmpObj.rotation.set(0, 0, 0);
      this.tmpObj.scale.set(1, 1, 1);
      this.tmpObj.updateMatrix();
      beaconMesh.setMatrixAt(i, this.tmpObj.matrix);
    });
    beaconMesh.instanceMatrix.needsUpdate = true;
    this.scene.add(beaconMesh);

    // 2. Material Laydown Zone — Rebar bundles, precast concrete drainage pipe pyramid & formwork pallets
    const dunnageMat = new THREE.MeshStandardMaterial({ color: 0x624930, roughness: 0.92 });
    const plywoodMat = new THREE.MeshStandardMaterial({ color: 0x9b794f, roughness: 0.86, metalness: 0.04 });
    const pipeHollowMat = new THREE.MeshStandardMaterial({ color: 0x181c22, roughness: 0.96 });

    // 2a. Stacked steel rebar bundles on timber dunnage
    const rebarGroup = new THREE.Group();
    rebarGroup.position.set(11.6, 0, 7.2);
    for (const dx of [-1.4, 0, 1.4]) {
      const sleeper = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.16, 1.8), dunnageMat);
      sleeper.position.set(dx, 0.08, 0);
      rebarGroup.add(sleeper);
    }
    const barGeo = new THREE.CylinderGeometry(0.055, 0.055, 4.6, 6);
    barGeo.rotateZ(Math.PI * 0.5);
    const barInst = new THREE.InstancedMesh(barGeo, steelMat, 12);
    barInst.castShadow = true;
    for (let r = 0; r < 12; r++) {
      const tier = Math.floor(r / 4);
      const col = r % 4;
      this.tmpObj.position.set(0, 0.22 + tier * 0.11, -0.52 + col * 0.34);
      this.tmpObj.rotation.set(0, 0, 0);
      this.tmpObj.scale.set(1, 1, 1);
      this.tmpObj.updateMatrix();
      barInst.setMatrixAt(r, this.tmpObj.matrix);
    }
    barInst.instanceMatrix.needsUpdate = true;
    rebarGroup.add(barInst);
    this.scene.add(rebarGroup);

    // 2b. Precast concrete drainage pipe pyramid stack (3-2-1) on east laydown yard
    const pipeStackGroup = new THREE.Group();
    pipeStackGroup.position.set(11.4, 0, -8.8);
    pipeStackGroup.rotation.y = 0.22;
    const pipeOuterGeo = new THREE.CylinderGeometry(0.46, 0.46, 2.8, 12);
    pipeOuterGeo.rotateZ(Math.PI * 0.5);
    const pipeCoreGeo = new THREE.CylinderGeometry(0.34, 0.34, 2.84, 10);
    pipeCoreGeo.rotateZ(Math.PI * 0.5);
    const pipeCoords: [number, number][] = [
      [0.46, -0.98],
      [0.46, 0.0],
      [0.46, 0.98],
      [1.26, -0.49],
      [1.26, 0.49],
      [2.05, 0.0],
    ];
    const pipesOuter = new THREE.InstancedMesh(pipeOuterGeo, concreteMat, pipeCoords.length);
    const pipesCore = new THREE.InstancedMesh(pipeCoreGeo, pipeHollowMat, pipeCoords.length);
    pipesOuter.castShadow = true;
    pipesOuter.receiveShadow = true;
    pipeCoords.forEach(([py, pz], idx) => {
      this.tmpObj.position.set(0, py, pz);
      this.tmpObj.rotation.set(0, 0, 0);
      this.tmpObj.scale.set(1, 1, 1);
      this.tmpObj.updateMatrix();
      pipesOuter.setMatrixAt(idx, this.tmpObj.matrix);
      pipesCore.setMatrixAt(idx, this.tmpObj.matrix);
    });
    pipesOuter.instanceMatrix.needsUpdate = true;
    pipesCore.instanceMatrix.needsUpdate = true;
    const pipeAo = this.createAoDecal(contactShadowTex, 4.2, 4.0, 0.42);
    pipeAo.position.set(0, 0.02, 0);
    pipeStackGroup.add(pipesOuter, pipesCore, pipeAo);
    this.scene.add(pipeStackGroup);

    // 2c. Stacked formwork plywood shuttering & timber pallets on west-north staging pad
    const palletGroup = new THREE.Group();
    palletGroup.position.set(-13.8, 0, -8.2);
    palletGroup.rotation.y = -0.14;
    const palletSpecs: [number, number, number, number][] = [
      [-1.5, 0.0, 0.0, 1.0],
      [1.4, 0.0, 0.3, 0.72],
      [-0.2, 0.0, -2.1, 0.85],
    ];
    const palletBaseGeo = new THREE.BoxGeometry(2.2, 0.16, 1.45);
    const plywoodGeo = new RoundedBoxGeometry(2.1, 0.78, 1.38, 2, 0.03);
    const strapGeo = new THREE.BoxGeometry(0.08, 0.82, 1.42);
    const pBases = new THREE.InstancedMesh(palletBaseGeo, dunnageMat, palletSpecs.length);
    const pStacks = new THREE.InstancedMesh(plywoodGeo, plywoodMat, palletSpecs.length);
    const pStraps = new THREE.InstancedMesh(strapGeo, orangeMat, palletSpecs.length * 2);
    pStacks.castShadow = true;
    pStacks.receiveShadow = true;
    palletSpecs.forEach(([px, py, pz, hScale], idx) => {
      this.tmpObj.position.set(px, py + 0.08, pz);
      this.tmpObj.rotation.set(0, 0, 0);
      this.tmpObj.scale.set(1, 1, 1);
      this.tmpObj.updateMatrix();
      pBases.setMatrixAt(idx, this.tmpObj.matrix);

      this.tmpObj.position.set(px, py + 0.16 + 0.39 * hScale, pz);
      this.tmpObj.scale.set(1, hScale, 1);
      this.tmpObj.updateMatrix();
      pStacks.setMatrixAt(idx, this.tmpObj.matrix);

      for (let s = 0; s < 2; s++) {
        this.tmpObj.position.set(px + (s === 0 ? -0.58 : 0.58), py + 0.16 + 0.39 * hScale, pz);
        this.tmpObj.scale.set(1, hScale, 1);
        this.tmpObj.updateMatrix();
        pStraps.setMatrixAt(idx * 2 + s, this.tmpObj.matrix);
      }
    });
    pBases.instanceMatrix.needsUpdate = true;
    pStacks.instanceMatrix.needsUpdate = true;
    pStraps.instanceMatrix.needsUpdate = true;
    palletGroup.add(pBases, pStacks, pStraps);
    this.scene.add(palletGroup);

    // 3. Two portable telescopic site work-lamp light towers casting warm ground pools during construction
    const workTowersGroup = new THREE.Group();
    const lampHeadMat = new THREE.MeshBasicMaterial({
      color: 0xffe4b3,
      transparent: true,
      opacity: 0.9,
    });
    const workPoolMat = new THREE.MeshBasicMaterial({
      map: lightPoolTex,
      transparent: true,
      opacity: 0.38,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
    });
    const towerCoords: [number, number, number][] = [
      [-13.4, -5.6, 0.72],
      [12.2, 6.2, -2.35],
    ];
    for (const [tx, tz, yaw] of towerCoords) {
      const unit = new THREE.Group();
      unit.position.set(tx, 0, tz);
      unit.rotation.y = yaw;

      const genBody = new THREE.Mesh(new RoundedBoxGeometry(1.45, 0.92, 0.95, 2, 0.06), orangeMat);
      genBody.position.y = 0.62;
      genBody.castShadow = true;
      unit.add(genBody);

      const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.085, 5.2, 8), galvMat);
      mast.position.y = 3.1;
      mast.castShadow = true;
      unit.add(mast);

      const crossbar = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.08, 0.1), steelMat);
      crossbar.position.y = 5.65;
      unit.add(crossbar);

      for (const lx of [-0.36, 0.36]) {
        const lamp = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.24, 0.14), lampHeadMat);
        lamp.position.set(lx, 5.72, 0.1);
        lamp.rotation.x = 0.42;
        unit.add(lamp);
      }

      const pool = new THREE.Mesh(new THREE.PlaneGeometry(11.0, 11.0), workPoolMat);
      pool.rotation.x = -Math.PI * 0.5;
      pool.position.set(0, 0.05, 2.2);
      unit.add(pool);

      workTowersGroup.add(unit);
    }
    workTowersGroup.userData.lampHeadMat = lampHeadMat;
    workTowersGroup.userData.workPoolMat = workPoolMat;
    this.scene.add(workTowersGroup);

    // 4. Lit 8Peaks field-office container on west apron (with rooftop AC unit & entry awning)
    const officeGroup = new THREE.Group();
    officeGroup.position.set(-14.6, 0, 6.2);
    officeGroup.rotation.y = 0.08;

    const shell = new THREE.Mesh(new RoundedBoxGeometry(4.8, 2.35, 2.2, 2, 0.06), galvMat);
    shell.position.y = 1.18;
    shell.castShadow = true;
    shell.receiveShadow = true;
    officeGroup.add(shell);

    const stripe = new THREE.Mesh(new THREE.BoxGeometry(4.86, 0.26, 2.26), orangeMat);
    stripe.position.y = 2.08;
    officeGroup.add(stripe);

    // Rooftop split-type AC condenser unit
    const acUnit = new THREE.Mesh(new RoundedBoxGeometry(0.85, 0.52, 0.58, 2, 0.03), steelMat);
    acUnit.position.set(1.55, 2.6, -0.35);
    officeGroup.add(acUnit);

    const officeGlowMat = new THREE.MeshBasicMaterial({
      color: 0xffd79e,
      transparent: true,
      opacity: 0.2,
    });
    for (const wx of [-1.25, 0.45]) {
      const win = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.72, 0.08), officeGlowMat);
      win.position.set(wx, 1.32, 1.12);
      officeGroup.add(win);
    }
    const officeAo = this.createAoDecal(contactShadowTex, 6.2, 3.6, 0.46);
    officeAo.position.set(0, 0.02, 0);
    officeGroup.add(officeAo);
    this.scene.add(officeGroup);

    return { officeGlowMat, barrierBeaconMat, workTowersGroup };
  }

  private buildSafetyPerimeter(
    orangeMat: THREE.MeshStandardMaterial,
    steelMat: THREE.MeshStandardMaterial,
  ): THREE.Group {
    const group = new THREE.Group();
    const hw = PIT_WIDTH * 0.5 + 0.25;
    const hd = PIT_LENGTH * 0.5 + 0.25;
    const railH = 0.92;

    const railX = new THREE.BoxGeometry(PIT_WIDTH + 0.6, 0.1, 0.08);
    const railZ = new THREE.BoxGeometry(0.08, 0.1, PIT_LENGTH + 0.6);

    const n = new THREE.Mesh(railX, orangeMat);
    n.position.set(0, railH, -hd);
    const s = n.clone();
    s.position.z = hd;
    const w = new THREE.Mesh(railZ, orangeMat);
    w.position.set(-hw, railH, 0);
    const e = w.clone();
    e.position.x = hw;
    group.add(n, s, w, e);

    const postGeo = new THREE.BoxGeometry(0.12, railH + 0.1, 0.12);
    for (const [px, pz] of [
      [-hw, -hd], [0, -hd], [hw, -hd],
      [-hw, hd], [0, hd], [hw, hd],
      [-hw, 0], [hw, 0],
    ]) {
      const p = new THREE.Mesh(postGeo, steelMat);
      p.position.set(px, railH * 0.5, pz);
      group.add(p);
    }
    return group;
  }

  private buildSurroundingCity(
    steelMat: THREE.MeshStandardMaterial,
    galvMat: THREE.MeshStandardMaterial,
  ): void {
    const blockGeo = new THREE.BoxGeometry(1, 1, 1);
    blockGeo.translate(0, 0.5, 0);

    let seed = 4208;
    const rand = () => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };

    const blocks: { x: number; z: number; sx: number; sy: number; sz: number }[] = [];
    for (let gx = -5; gx <= 5; gx++) {
      for (let gz = -5; gz <= 5; gz++) {
        if (Math.abs(gx) <= 1 && Math.abs(gz) <= 1) continue;
        // Clear full south/SW/SE foreground camera-to-tower corridor for unobstructed dusk & solar framing
        if (gz >= 2 && gx >= -2 && gx <= 2) continue;

        const dist = Math.hypot(gx, gz);
        if (dist > 5.6) continue;

        const x = gx * 14.5 + (rand() - 0.5) * 2.2;
        const z = gz * 13.8 + (rand() - 0.5) * 2.2;
        const sx = 6.5 + rand() * 5.2;
        const sz = 6.5 + rand() * 5.2;
        const tallFactor = dist < 2.9 ? 0.55 : dist < 4.2 ? 0.85 : 1.0;
        const rawHeight = (4.5 + rand() * 21.0) * tallFactor;
        const sy = z > 14 ? Math.min(rawHeight, 8.0) : rawHeight;
        blocks.push({ x, z, sx, sy, sz });
      }
    }

    // 1. Main articulated mid-rise building bodies with world-space varied window facade shader
    const cityMesh = new THREE.InstancedMesh(blockGeo, this.cityWindowsMat, blocks.length);
    cityMesh.receiveShadow = true;
    cityMesh.castShadow = true;

    // 2. Architectural roof parapet collars & rooftop mechanical/HVAC bulkheads
    const parapetMesh = new THREE.InstancedMesh(blockGeo, steelMat, blocks.length);
    const hvacMesh = new THREE.InstancedMesh(blockGeo, galvMat, blocks.length * 2);
    const beaconPositions: [number, number, number][] = [];

    blocks.forEach((b, i) => {
      this.tmpObj.position.set(b.x, 0, b.z);
      this.tmpObj.rotation.set(0, 0, 0);
      this.tmpObj.scale.set(b.sx, b.sy, b.sz);
      this.tmpObj.updateMatrix();
      cityMesh.setMatrixAt(i, this.tmpObj.matrix);

      // Stepped architectural roof parapet cap
      this.tmpObj.position.set(b.x, b.sy, b.z);
      this.tmpObj.scale.set(b.sx + 0.24, 0.45, b.sz + 0.24);
      this.tmpObj.updateMatrix();
      parapetMesh.setMatrixAt(i, this.tmpObj.matrix);

      // Rooftop elevator bulkhead
      const bhW = b.sx * (0.28 + rand() * 0.16);
      const bhD = b.sz * (0.28 + rand() * 0.16);
      const bhH = 1.1 + rand() * 1.3;
      this.tmpObj.position.set(
        b.x + (rand() - 0.5) * (b.sx - bhW) * 0.45,
        b.sy + 0.42,
        b.z + (rand() - 0.5) * (b.sz - bhD) * 0.45,
      );
      this.tmpObj.scale.set(bhW, bhH, bhD);
      this.tmpObj.updateMatrix();
      hvacMesh.setMatrixAt(i * 2, this.tmpObj.matrix);

      // Secondary rooftop chiller / AC unit bank
      const acW = b.sx * 0.22;
      const acD = b.sz * 0.18;
      this.tmpObj.position.set(
        b.x + (rand() - 0.5) * b.sx * 0.4,
        b.sy + 0.42,
        b.z + (rand() - 0.5) * b.sz * 0.4,
      );
      this.tmpObj.scale.set(acW, 0.72, acD);
      this.tmpObj.updateMatrix();
      hvacMesh.setMatrixAt(i * 2 + 1, this.tmpObj.matrix);

      if (b.sy > 14.5) {
        beaconPositions.push([b.x, b.sy + bhH + 0.7, b.z]);
      }
    });

    cityMesh.instanceMatrix.needsUpdate = true;
    parapetMesh.instanceMatrix.needsUpdate = true;
    hvacMesh.instanceMatrix.needsUpdate = true;
    this.scene.add(cityMesh, parapetMesh, hvacMesh);

    if (beaconPositions.length > 0) {
      const roofBeacons = new THREE.InstancedMesh(
        new THREE.SphereGeometry(0.18, 6, 6),
        this.cityRoofBeaconMat,
        beaconPositions.length,
      );
      beaconPositions.forEach(([bx, by, bz], idx) => {
        this.tmpObj.position.set(bx, by, bz);
        this.tmpObj.rotation.set(0, 0, 0);
        this.tmpObj.scale.set(1, 1, 1);
        this.tmpObj.updateMatrix();
        roofBeacons.setMatrixAt(idx, this.tmpObj.matrix);
      });
      roofBeacons.instanceMatrix.needsUpdate = true;
      this.scene.add(roofBeacons);
    }
  }

  private buildCrownAssembly(
    steelMat: THREE.MeshStandardMaterial,
    brassMat: THREE.MeshStandardMaterial,
    concreteMat: THREE.MeshStandardMaterial,
    beaconMat: THREE.MeshStandardMaterial,
  ): THREE.Group {
    const group = new THREE.Group();

    const pentW = 6.8;
    const pentH = 2.4;
    const pentD = 4.9;
    const pent = new THREE.Mesh(new RoundedBoxGeometry(pentW, pentH, pentD, 2, 0.1), concreteMat);
    pent.position.y = pentH * 0.5;
    pent.castShadow = true;
    group.add(pent);

    // Architectural mechanical louver fins wrapping all 4 faces of penthouse
    const louverRows = 5;
    const louverXGeo = new THREE.BoxGeometry(pentW + 0.34, 0.08, 0.22);
    const louverZGeo = new THREE.BoxGeometry(0.22, 0.08, pentD + 0.34);
    const louversX = new THREE.InstancedMesh(louverXGeo, brassMat, louverRows * 2);
    const louversZ = new THREE.InstancedMesh(louverZGeo, brassMat, louverRows * 2);
    let lxIdx = 0;
    let lzIdx = 0;
    for (let r = 0; r < louverRows; r++) {
      const ly = 0.55 + r * 0.38;
      for (const sz of [-pentD * 0.5 - 0.04, pentD * 0.5 + 0.04]) {
        this.tmpObj.position.set(0, ly, sz);
        this.tmpObj.rotation.set(sz > 0 ? 0.22 : -0.22, 0, 0);
        this.tmpObj.scale.set(1, 1, 1);
        this.tmpObj.updateMatrix();
        louversX.setMatrixAt(lxIdx++, this.tmpObj.matrix);
      }
      for (const sx of [-pentW * 0.5 - 0.04, pentW * 0.5 + 0.04]) {
        this.tmpObj.position.set(sx, ly, 0);
        this.tmpObj.rotation.set(0, 0, sx > 0 ? -0.22 : 0.22);
        this.tmpObj.scale.set(1, 1, 1);
        this.tmpObj.updateMatrix();
        louversZ.setMatrixAt(lzIdx++, this.tmpObj.matrix);
      }
    }
    louversX.instanceMatrix.needsUpdate = true;
    louversZ.instanceMatrix.needsUpdate = true;
    group.add(louversX, louversZ);

    // Rooftop HVAC chiller housings perched atop mechanical penthouse
    for (const cx of [-1.6, 1.6]) {
      const chiller = new THREE.Mesh(new RoundedBoxGeometry(1.5, 0.72, 1.2, 2, 0.05), steelMat);
      chiller.position.set(cx, pentH + 0.36, -0.6);
      chiller.castShadow = true;
      group.add(chiller);
    }

    const cw = TOWER_W - 1.15;
    const cd = TOWER_D - 0.85;
    const parapetH = 1.85;
    const railThick = 0.24;
    const pN = new THREE.Mesh(new RoundedBoxGeometry(cw, parapetH, railThick, 2, 0.04), steelMat);
    pN.position.set(0, parapetH * 0.5, -cd * 0.5);
    const pS = pN.clone();
    pS.position.z = cd * 0.5;
    const pW = new THREE.Mesh(new RoundedBoxGeometry(railThick, parapetH, cd, 2, 0.04), steelMat);
    pW.position.set(-cw * 0.5, parapetH * 0.5, 0);
    const pE = pW.clone();
    pE.position.x = cw * 0.5;
    group.add(pN, pS, pW, pE);

    const trimH = 0.18;
    const tN = new THREE.Mesh(new THREE.BoxGeometry(cw + 0.18, trimH, railThick + 0.14), brassMat);
    tN.position.set(0, parapetH + 0.07, -cd * 0.5);
    const tS = tN.clone();
    tS.position.z = cd * 0.5;
    const tW = new THREE.Mesh(new THREE.BoxGeometry(railThick + 0.14, trimH, cd + 0.18), brassMat);
    tW.position.set(-cw * 0.5, parapetH + 0.07, 0);
    const tE = tW.clone();
    tE.position.x = cw * 0.5;
    group.add(tN, tS, tW, tE);

    const spire = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.15, 4.4, 8), steelMat);
    spire.position.set(0, 7.2, 0);
    group.add(spire);

    const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.26, 12, 10), beaconMat);
    beacon.position.set(0, 9.52, 0);
    group.add(beacon);

    // Subtle secondary corner parapet obstruction lights
    for (const [bx, bz] of [[-cw * 0.48, cd * 0.48], [cw * 0.48, -cd * 0.48]]) {
      const cornerBeacon = new THREE.Mesh(new THREE.SphereGeometry(0.14, 8, 8), beaconMat);
      cornerBeacon.position.set(bx, parapetH + 0.24, bz);
      group.add(cornerBeacon);
    }

    return group;
  }

  private buildPccpRoadwayAndGrouting(
    roadMat: THREE.MeshPhysicalMaterial,
    concreteMat: THREE.MeshStandardMaterial,
    steelMat: THREE.MeshStandardMaterial,
    orangeMat: THREE.MeshStandardMaterial,
  ): void {
    const jointMat = new THREE.MeshStandardMaterial({ color: 0x22272f, roughness: 0.96 });

    const roadW = 84;
    const roadD = 4.8;
    const roadZ = 11.4;
    const pccpRoad = new THREE.Mesh(new RoundedBoxGeometry(roadW, 0.16, roadD, 2, 0.03), roadMat);
    pccpRoad.position.set(0, 0.08, roadZ);
    pccpRoad.receiveShadow = true;
    this.scene.add(pccpRoad);

    // Sky-reflecting wet-pavement wheel-track sheen strips with analytical rippled streetlamp reflections
    const wetSheenMat = new THREE.MeshPhysicalMaterial({
      color: 0x1a212b,
      roughness: 0.055,
      metalness: 0.28,
      clearcoat: 1.0,
      clearcoatRoughness: 0.04,
      envMapIntensity: 2.2,
      transparent: true,
      opacity: 0.42,
      polygonOffset: true,
      polygonOffsetFactor: -1,
    });
    const wrUniforms = this.wetRoadUniforms;
    wetSheenMat.customProgramCacheKey = () => "8peaks-wet-road-v1";
    wetSheenMat.onBeforeCompile = (shader) => {
      shader.uniforms.uWrTime = wrUniforms.uWrTime;
      shader.uniforms.uWrGust = wrUniforms.uWrGust;
      shader.uniforms.uWrDuskGlow = wrUniforms.uWrDuskGlow;
      shader.vertexShader = shader.vertexShader
        .replace(
          "#include <common>",
          `#include <common>
          varying vec3 vWrWorldPos;`,
        )
        .replace(
          "#include <worldpos_vertex>",
          `#include <worldpos_vertex>
          vWrWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;`,
        );
      shader.fragmentShader = shader.fragmentShader
        .replace(
          "#include <common>",
          `#include <common>
          uniform float uWrTime;
          uniform float uWrGust;
          uniform float uWrDuskGlow;
          varying vec3 vWrWorldPos;`,
        )
        .replace(
          "#include <emissivemap_fragment>",
          `#include <emissivemap_fragment>
          vec3 wrView = normalize(cameraPosition - vWrWorldPos);
          float wrFres = pow(1.0 - max(wrView.y, 0.0), 3.2);
          float wrRipple = 0.0;
          if (uWrTime > 0.0) {
            float gBoost = 0.8 + uWrGust * 0.9;
            wrRipple = sin(vWrWorldPos.z * 9.5 + sin(vWrWorldPos.x * 2.4 + uWrTime * 1.8) * 1.2 + uWrTime * 2.2) * 0.14 * gBoost;
          }
          // Shimmering vertical light columns stretched along wet road from 6 streetlamps + central plaza
          float wrCols = 0.0;
          const float wrLampX[6] = float[6](-16.0, -9.6, -3.2, 3.2, 9.6, 16.0);
          for (int i = 0; i < 6; i++) {
            float dx = vWrWorldPos.x - wrLampX[i] + wrRipple;
            wrCols += exp(-(dx * dx) * 0.85) * (0.65 + 0.35 * sin(vWrWorldPos.z * 14.0 + float(i) * 1.7 + uWrTime * 2.6));
          }
          float plazaCol = exp(-(vWrWorldPos.x + wrRipple * 1.2) * (vWrWorldPos.x + wrRipple * 1.2) * 0.065) * 0.72;
          vec3 wrReflect = vec3(1.18, 0.76, 0.36) * clamp(wrCols + plazaCol, 0.0, 2.2) * (0.35 + wrFres * 1.65) * uWrDuskGlow;
          totalEmissiveRadiance += wrReflect;`,
        );
    };
    for (const laneOffset of [-0.75, 0.75]) {
      const wetStrip = new THREE.Mesh(new THREE.PlaneGeometry(roadW - 4, 1.15), wetSheenMat);
      wetStrip.rotation.x = -Math.PI * 0.5;
      wetStrip.position.set(0, 0.168, roadZ + laneOffset);
      wetStrip.receiveShadow = true;
      this.scene.add(wetStrip);
    }

    // Dashed centerline road marking
    const lineMat = new THREE.MeshStandardMaterial({ color: 0xd8b45c, roughness: 0.72, metalness: 0.06 });
    const dashCount = 16;
    const dashes = new THREE.InstancedMesh(new THREE.BoxGeometry(2.2, 0.015, 0.11), lineMat, dashCount);
    for (let i = 0; i < dashCount; i++) {
      this.tmpObj.position.set(lerp(-36, 36, i / (dashCount - 1)), 0.17, roadZ);
      this.tmpObj.rotation.set(0, 0, 0);
      this.tmpObj.scale.set(1, 1, 1);
      this.tmpObj.updateMatrix();
      dashes.setMatrixAt(i, this.tmpObj.matrix);
    }
    dashes.instanceMatrix.needsUpdate = true;
    this.scene.add(dashes);

    const joints = new THREE.InstancedMesh(new THREE.BoxGeometry(0.1, 0.02, roadD - 0.1), jointMat, 19);
    for (let i = 0; i < 19; i++) {
      this.tmpObj.position.set(lerp(-38, 38, i / 18), 0.17, roadZ);
      this.tmpObj.rotation.set(0, 0, 0);
      this.tmpObj.scale.set(1, 1, 1);
      this.tmpObj.updateMatrix();
      joints.setMatrixAt(i, this.tmpObj.matrix);
    }
    joints.instanceMatrix.needsUpdate = true;
    this.scene.add(joints);

    const gutterCurb = new THREE.Mesh(new RoundedBoxGeometry(roadW, 0.24, 0.55, 2, 0.05), concreteMat);
    gutterCurb.position.set(0, 0.12, roadZ - roadD * 0.5 - 0.28);
    gutterCurb.receiveShadow = true;
    gutterCurb.castShadow = true;
    this.scene.add(gutterCurb);

    const gutterChannel = new THREE.Mesh(new THREE.BoxGeometry(roadW, 0.06, 0.42), jointMat);
    gutterChannel.position.set(0, 0.03, roadZ - roadD * 0.5 - 0.72);
    this.scene.add(gutterChannel);

    const stripe = new THREE.Mesh(new THREE.BoxGeometry(10.5, 0.02, 0.16), orangeMat);
    stripe.position.set(0, 0.17, roadZ - roadD * 0.5 + 0.22);
    this.scene.add(stripe);

    const padCoords: [number, number][] = [];
    for (let ix = 0; ix < 3; ix++) {
      for (let iz = 0; iz < 3; iz++) padCoords.push([12.6 + ix * 3.4, -3.6 + iz * 4.2]);
    }
    for (let ix = 0; ix < 2; ix++) {
      for (let iz = 0; iz < 2; iz++) padCoords.push([-16.8 + ix * 3.8, -1.8 + iz * 4.4]);
    }

    const grouts = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.32, 0.42, 0.46, 10), concreteMat, padCoords.length);
    const collars = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.18, 0.18, 0.16, 8), steelMat, padCoords.length);
    grouts.receiveShadow = true;
    grouts.castShadow = true;

    padCoords.forEach(([px, pz], idx) => {
      this.tmpObj.position.set(px, 0.22, pz);
      this.tmpObj.rotation.set(0, 0, 0);
      this.tmpObj.scale.set(1, 1, 1);
      this.tmpObj.updateMatrix();
      grouts.setMatrixAt(idx, this.tmpObj.matrix);

      this.tmpObj.position.set(px, 0.5, pz);
      this.tmpObj.updateMatrix();
      collars.setMatrixAt(idx, this.tmpObj.matrix);
    });
    grouts.instanceMatrix.needsUpdate = true;
    collars.instanceMatrix.needsUpdate = true;
    this.scene.add(grouts, collars);
  }

  private createLightPoolTexture(): THREE.CanvasTexture {
    const size = 128;
    const canvas = document.createElement("canvas");
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext("2d")!;
    const half = size * 0.5;
    const grad = ctx.createRadialGradient(half, half, 0, half, half, half);
    grad.addColorStop(0.0, "rgba(255, 224, 176, 0.92)");
    grad.addColorStop(0.35, "rgba(255, 186, 102, 0.45)");
    grad.addColorStop(0.7, "rgba(255, 152, 68, 0.12)");
    grad.addColorStop(1.0, "rgba(255, 152, 68, 0.0)");
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.needsUpdate = true;
    return tex;
  }

  private buildRoadwayLamps(
    steelMat: THREE.MeshStandardMaterial,
    lightPoolTex: THREE.CanvasTexture,
  ): THREE.Group {
    const group = new THREE.Group();
    const bulbMat = new THREE.MeshBasicMaterial({
      color: 0xffd196,
      transparent: true,
      opacity: 0.0,
    });
    const poolMat = new THREE.MeshBasicMaterial({
      map: lightPoolTex,
      transparent: true,
      opacity: 0.0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
    });

    const poleGeo = new THREE.CylinderGeometry(0.06, 0.09, 4.2, 8);
    const armGeo = new THREE.BoxGeometry(0.1, 0.08, 0.9);
    const headGeo = new THREE.BoxGeometry(0.45, 0.08, 0.22);
    const poolGeo = new THREE.PlaneGeometry(7.2, 5.2);

    for (const x of [-16, -9.6, -3.2, 3.2, 9.6, 16]) {
      const pole = new THREE.Mesh(poleGeo, steelMat);
      pole.position.set(x, 2.1, 8.92);
      pole.castShadow = true;

      const arm = new THREE.Mesh(armGeo, steelMat);
      arm.position.set(x, 4.18, 9.35);

      const head = new THREE.Mesh(headGeo, bulbMat);
      head.position.set(x, 4.12, 9.75);

      const pool = new THREE.Mesh(poolGeo, poolMat);
      pool.rotation.x = -Math.PI * 0.5;
      pool.position.set(x, 0.19, 10.6);

      group.add(pole, arm, head, pool);
    }

    group.userData.bulbMat = bulbMat;
    group.userData.poolMat = poolMat;
    return group;
  }

  private buildGroundMspvArrays(
    solarPanelMat: THREE.MeshPhysicalMaterial,
    galvMat: THREE.MeshStandardMaterial,
    concreteMat: THREE.MeshStandardMaterial,
    contactShadowTex: THREE.CanvasTexture,
  ): void {
    const buildMspvRow = (cx: number, cz: number, width: number) => {
      const row = new THREE.Group();
      row.position.set(cx, 0, cz);

      for (const px of [-width * 0.36, 0, width * 0.36]) {
        const footing = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.28, 0.32, 8), concreteMat);
        footing.position.set(px, 0.16, 0);
        row.add(footing);

        const frontPost = new THREE.Mesh(new THREE.BoxGeometry(0.11, 1.35, 0.11), galvMat);
        frontPost.position.set(px, 0.68, 0.55);
        frontPost.castShadow = true;
        row.add(frontPost);

        const rearPost = new THREE.Mesh(new THREE.BoxGeometry(0.11, 2.05, 0.11), galvMat);
        rearPost.position.set(px, 1.02, -0.55);
        rearPost.castShadow = true;
        row.add(rearPost);

        const brace = new THREE.Mesh(new THREE.BoxGeometry(0.06, 1.28, 0.06), galvMat);
        brace.position.set(px, 1.05, 0);
        brace.rotation.x = 0.85;
        row.add(brace);
      }

      const tiltGroup = new THREE.Group();
      tiltGroup.position.set(0, 1.68, 0);
      tiltGroup.rotation.x = 0.38;

      const railGeo = new THREE.BoxGeometry(width + 0.3, 0.08, 0.1);
      const railFront = new THREE.Mesh(railGeo, galvMat);
      railFront.position.set(0, -0.05, 0.65);
      const railRear = new THREE.Mesh(railGeo, galvMat);
      railRear.position.set(0, -0.05, -0.65);
      tiltGroup.add(railFront, railRear);

      const panelMesh = new THREE.Mesh(new THREE.BoxGeometry(width, 0.06, 2.35), solarPanelMat);
      panelMesh.castShadow = true;
      panelMesh.receiveShadow = true;
      tiltGroup.add(panelMesh);

      row.add(tiltGroup);
      row.visible = false;
      this.scene.add(row);
      this.mspvRowGroups.push(row);

      const ao = this.createAoDecal(contactShadowTex, width + 1.8, 4.1, 0.42);
      ao.position.set(cx, 0.03, cz);
      ao.visible = false;
      this.scene.add(ao);
      this.mspvAoDecals.push(ao);
    };

    buildMspvRow(16.0, -3.6, 8.2);
    buildMspvRow(16.0, 0.6, 8.2);
    buildMspvRow(16.0, 4.8, 8.2);
    buildMspvRow(-14.9, -1.8, 6.2);
    buildMspvRow(-14.9, 2.6, 6.2);
  }

  private buildRooftopSolarArray(
    solarPanelMat: THREE.MeshPhysicalMaterial,
    galvMat: THREE.MeshStandardMaterial,
  ): THREE.Group {
    const group = new THREE.Group();
    for (const rz of [-2.95, 2.95]) {
      const rack = new THREE.Group();
      rack.position.set(0, 0, rz);

      const rail = new THREE.Mesh(new THREE.BoxGeometry(7.2, 0.1, 0.16), galvMat);
      rail.position.y = 0.25;
      rack.add(rail);

      const panel = new THREE.Mesh(new THREE.BoxGeometry(7.0, 0.06, 1.35), solarPanelMat);
      panel.position.y = 0.56;
      panel.rotation.x = 0.28;
      panel.castShadow = true;
      panel.receiveShadow = true;
      rack.add(panel);

      group.add(rack);
    }
    group.visible = false;
    return group;
  }

  private buildPlazaLights(): THREE.Group {
    const group = new THREE.Group();
    const glowMat = new THREE.MeshBasicMaterial({
      color: 0xe8c988,
      transparent: true,
      opacity: 0.0,
    });
    const postMat = new THREE.MeshStandardMaterial({
      color: 0x1c2026,
      roughness: 0.6,
      metalness: 0.6,
    });

    for (const [x, z] of [
      [-5.2, 6.2],
      [-2.2, 6.2],
      [2.2, 6.2],
      [5.2, 6.2],
      [-7.2, 2.8],
      [7.2, -2.8],
    ]) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.16, 1.15, 0.16), postMat);
      post.position.set(x, 0.575, z);
      const cap = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.14, 0.2), glowMat);
      cap.position.set(x, 1.18, z);
      group.add(post, cap);
    }

    group.userData.glowMat = glowMat;
    return group;
  }

  private buildTowerCrane(
    orangeMat: THREE.MeshStandardMaterial,
    steelMat: THREE.MeshStandardMaterial,
    concreteMat: THREE.MeshStandardMaterial,
    contactShadowTex: THREE.CanvasTexture,
    cfg: {
      x: number;
      z: number;
      baseAngle: number;
      slewDir: number;
      phaseOffset: number;
      mastScaleBase: number;
    },
  ): CraneRig {
    const group = new THREE.Group();
    group.position.set(cfg.x, -0.1, cfg.z);

    const plinth = new THREE.Mesh(new RoundedBoxGeometry(1.9, 1.2, 1.9, 2, 0.08), concreteMat);
    plinth.position.y = -0.3;
    plinth.receiveShadow = true;
    plinth.castShadow = true;
    group.add(plinth);

    // Lattice mast with instanced diagonal cross-bracing struts
    const mastGroup = new THREE.Group();
    const chordGeo = new THREE.BoxGeometry(0.14, 1.0, 0.14);
    chordGeo.translate(0, 0.5, 0);
    for (const [cx, cz] of [
      [-0.42, -0.42],
      [0.42, -0.42],
      [-0.42, 0.42],
      [0.42, 0.42],
    ]) {
      const chord = new THREE.Mesh(chordGeo, orangeMat);
      chord.position.set(cx, 0, cz);
      chord.castShadow = true;
      mastGroup.add(chord);
    }

    const ringGeo = new THREE.BoxGeometry(0.98, 0.06, 0.98);
    for (const ry of [0.25, 0.5, 0.75, 0.98]) {
      const ring = new THREE.Mesh(ringGeo, steelMat);
      ring.position.y = ry;
      mastGroup.add(ring);
    }

    // 16 instanced diagonal lattice braces (4 bays × 4 sides) inside the mast unit
    const diagLen = Math.hypot(0.84, 0.25);
    const diagGeo = new THREE.BoxGeometry(0.045, diagLen, 0.045);
    const diagMesh = new THREE.InstancedMesh(diagGeo, orangeMat, 16);
    const diagAngle = Math.atan2(0.84, 0.25);
    let dIdx = 0;
    for (let bay = 0; bay < 4; bay++) {
      const by = bay * 0.25 + 0.125;
      const sign = bay % 2 === 0 ? 1 : -1;
      // Front/back faces
      for (const fz of [-0.42, 0.42]) {
        this.tmpObj.position.set(0, by, fz);
        this.tmpObj.rotation.set(0, 0, sign * diagAngle);
        this.tmpObj.scale.set(1, 1, 1);
        this.tmpObj.updateMatrix();
        diagMesh.setMatrixAt(dIdx++, this.tmpObj.matrix);
      }
      // Left/right faces
      for (const fx of [-0.42, 0.42]) {
        this.tmpObj.position.set(fx, by, 0);
        this.tmpObj.rotation.set(sign * diagAngle, 0, 0);
        this.tmpObj.scale.set(1, 1, 1);
        this.tmpObj.updateMatrix();
        diagMesh.setMatrixAt(dIdx++, this.tmpObj.matrix);
      }
    }
    diagMesh.instanceMatrix.needsUpdate = true;
    mastGroup.add(diagMesh);
    group.add(mastGroup);

    const slewGroup = new THREE.Group();
    const cab = new THREE.Mesh(new RoundedBoxGeometry(1.18, 1.38, 1.18, 2, 0.06), orangeMat);
    cab.position.set(0.35, 0.65, 0.7);
    cab.castShadow = true;
    slewGroup.add(cab);

    // Glazed operator cab window with warm interior dusk glow
    const cabGlowMat = new THREE.MeshBasicMaterial({
      color: 0xffd292,
      transparent: true,
      opacity: 0.22,
    });
    const glassStrip = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.6, 0.1), cabGlowMat);
    glassStrip.position.set(0.35, 0.8, 1.28);
    slewGroup.add(glassStrip);

    const jibLower = new THREE.Mesh(new THREE.BoxGeometry(13.5, 0.24, 0.82), orangeMat);
    jibLower.position.set(6.15, 1.15, 0);
    jibLower.castShadow = true;
    slewGroup.add(jibLower);

    const jibUpper = new THREE.Mesh(new THREE.BoxGeometry(12.3, 0.16, 0.24), orangeMat);
    jibUpper.position.set(5.85, 1.9, 0);
    jibUpper.castShadow = true;
    slewGroup.add(jibUpper);

    const cjib = new THREE.Mesh(new THREE.BoxGeometry(5.4, 0.26, 0.95), orangeMat);
    cjib.position.set(-2.7, 1.15, 0);
    cjib.castShadow = true;
    slewGroup.add(cjib);

    const counterweight = new THREE.Mesh(new RoundedBoxGeometry(1.85, 1.08, 1.2, 2, 0.06), concreteMat);
    counterweight.position.set(-4.45, 1.28, 0);
    counterweight.castShadow = true;
    slewGroup.add(counterweight);

    const apexH = 3.2;
    const apex = new THREE.Mesh(new THREE.ConeGeometry(0.65, apexH, 4), orangeMat);
    apex.rotation.y = Math.PI * 0.25;
    apex.position.set(0, 1.2 + apexH * 0.5, 0);
    apex.castShadow = true;
    slewGroup.add(apex);

    const upAxis = new THREE.Vector3(0, 1, 0);
    const makeStay = (from: THREE.Vector3, to: THREE.Vector3) => {
      const dir = new THREE.Vector3().subVectors(to, from);
      const len = dir.length();
      const mesh = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, len, 6), steelMat);
      mesh.position.copy(from).addScaledVector(dir, 0.5);
      mesh.quaternion.setFromUnitVectors(upAxis, dir.normalize());
      return mesh;
    };
    const apexPoint = new THREE.Vector3(0, 1.2 + apexH - 0.15, 0);
    slewGroup.add(makeStay(apexPoint, new THREE.Vector3(9.2, 1.85, 0)));
    slewGroup.add(makeStay(apexPoint, new THREE.Vector3(-4.4, 1.28, 0)));

    const beaconMat = new THREE.MeshStandardMaterial({
      color: 0xff4f24,
      emissive: new THREE.Color(0xff4f24),
      emissiveIntensity: 1.8,
      roughness: 0.25,
    });
    const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.16, 8, 8), beaconMat);
    beacon.position.set(0, 1.2 + apexH + 0.15, 0);
    slewGroup.add(beacon);

    const trolleyGroup = new THREE.Group();
    trolleyGroup.position.set(7.6, 0.96, 0);
    trolleyGroup.add(new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.26, 0.72), steelMat));

    const cableGeo = new THREE.CylinderGeometry(0.03, 0.03, 1, 6);
    cableGeo.translate(0, -0.5, 0);
    const hookCable = new THREE.Mesh(cableGeo, steelMat);
    hookCable.scale.y = 5.0;
    trolleyGroup.add(hookCable);

    // Suspended articulated steel I-beam load
    const hookBlock = new THREE.Group();
    hookBlock.add(new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.42, 0.3), orangeMat));
    const iBeam = new THREE.Group();
    iBeam.position.y = -0.68;
    const flangeTop = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.06, 0.32), steelMat);
    flangeTop.position.y = 0.13;
    const web = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.24, 0.07), steelMat);
    const flangeBot = flangeTop.clone();
    flangeBot.position.y = -0.13;
    iBeam.add(flangeTop, web, flangeBot);
    hookBlock.add(iBeam);
    hookBlock.position.y = -5.0;
    trolleyGroup.add(hookBlock);

    slewGroup.add(trolleyGroup);
    group.add(slewGroup);

    const aoDecal = this.createAoDecal(contactShadowTex, 4.4, 4.4, 0.48);
    aoDecal.position.set(cfg.x, 0.03, cfg.z);
    aoDecal.visible = false;

    return {
      group,
      mastGroup,
      slewGroup,
      trolleyGroup,
      hookCable,
      hookBlock,
      beaconMat,
      cabGlowMat,
      aoDecal,
      baseAngle: cfg.baseAngle,
      slewDir: cfg.slewDir,
      phaseOffset: cfg.phaseOffset,
      mastScaleBase: cfg.mastScaleBase,
      swingX: 0,
      swingVX: 0,
      swingZ: 0,
      swingVZ: 0,
      prevTrolleyX: 0,
      prevTrolleyVx: 0,
      prevSlew: 0,
      prevSlewRate: 0,
      physicsPrimed: false,
    };
  }

  private async tryLoadOptionalGlb(): Promise<void> {
    const loaded = await loadOptionalGlb("/models/8peaks-tower.glb", {
      dracoDecoderPath: "/draco/",
    });
    if (!loaded || this.disposed) {
      if (loaded) disposeObject3D(loaded);
      return;
    }

    const box = new THREE.Box3().setFromObject(loaded);
    const size = box.getSize(new THREE.Vector3());
    const maxDim = Math.max(size.x, size.y, size.z, 0.001);
    loaded.scale.setScalar(TOWER_HEIGHT / maxDim);

    const scaledBox = new THREE.Box3().setFromObject(loaded);
    const center = scaledBox.getCenter(new THREE.Vector3());
    loaded.position.set(-center.x, -scaledBox.min.y, -center.z);
    loaded.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        obj.castShadow = true;
        obj.receiveShadow = true;
      }
    });

    this.glbGroup = loaded;
    this.scene.add(loaded);
    this.proceduralRoot.visible = false;
    this.applySceneState(this.currentProgress);
    this.renderOnce(0);
  }

  public setTargetProgress(progress: number): void {
    this.targetProgress = clamp01(progress);
    if (this.reducedMotion) {
      this.currentProgress = this.targetProgress;
      this.applySceneState(this.currentProgress);
      this.renderOnce(0);
    }
  }

  public setActiveVantageStation(id: VantageId | null): void {
    const station = id ? (VANTAGE_STATIONS.find((s) => s.id === id) ?? null) : null;
    this.gimbalRig.setVantage(station, this.reducedMotion);
    if (this.reducedMotion) {
      this.applySceneState(this.currentProgress);
      this.renderOnce(0);
    } else if (this.isVisible && this.isPageVisible) {
      this.startLoop();
    }
  }

  public setHighlightedTier(id: TierId | null): void {
    if (!id) {
      this.targetScanStrength = 0.0;
    } else {
      const band = TIER_ELEVATION_BANDS[id];
      this.targetScanY = band.yCenter;
      this.targetScanHalf = band.halfHeight;
      this.targetScanStrength = 1.0;
    }
    if (this.reducedMotion) {
      this.elevationScanUniforms.uScanY.value = this.targetScanY;
      this.elevationScanUniforms.uScanHalfHeight.value = this.targetScanHalf;
      this.elevationScanUniforms.uScanStrength.value = this.targetScanStrength;
      this.renderOnce(0);
    } else if (this.isVisible && this.isPageVisible) {
      this.startLoop();
    }
  }

  public onLookDragDelta(
    dxPx: number,
    dyPx: number,
    viewportW: number,
    viewportH: number,
  ): void {
    this.gimbalRig.onLookDragDelta(dxPx, dyPx, viewportW, viewportH);
    if (this.reducedMotion) {
      this.applySceneState(this.currentProgress);
      this.renderOnce(0);
    }
  }

  public onLookDragEnd(): void {
    this.gimbalRig.onLookDragEnd();
  }

  public triggerClickImpulse(normX: number, normY: number): void {
    if (this.reducedMotion || this.disposed) return;
    this.rayNdc.set(normX * 2 - 1, -(normY * 2 - 1));
    this.raycaster.setFromCamera(this.rayNdc, this.camera);

    // Direct 3D building structural load-impulse & Tuned Mass Damper (TMD) excitation
    const hitTower = this.buildingPhysics.tryTriggerBuildingHit(this.raycaster.ray);
    if (hitTower) {
      // Sympathetic inertia jostle on crane hook loads from structural hoist coupling
      for (const crane of this.cranes) {
        crane.swingVX += (Math.random() - 0.5) * 0.18;
        crane.swingVZ += (Math.random() - 0.5) * 0.18;
      }
      this.cableSystem.pluckNearRay(
        this.raycaster.ray.origin,
        this.raycaster.ray.direction,
        1.1,
      );
      return;
    }

    if (this.raycaster.ray.intersectPlane(this.groundPlane, this.cursorGroundHit)) {
      this.forecourtController.spawnRipple(
        this.cursorGroundHit.x,
        this.cursorGroundHit.z,
        this.elapsed,
        1.0,
      );
      this.cursorGroundPos.copy(this.cursorGroundHit);
      this.cursorImpulse = 1.0;
    }
    this.cableSystem.pluckNearRay(this.raycaster.ray.origin, this.raycaster.ray.direction, 1.4);
  }

  public setReducedMotion(reduced: boolean): void {
    if (this.reducedMotion === reduced) return;
    this.reducedMotion = reduced;
    this.dustPoints.visible = !reduced;
    this.lensflare.visible = !reduced;
    if (reduced) {
      this.stopLoop();
      this.godRayGroup.visible = false;
      this.pointerX = 0;
      this.pointerY = 0;
      this.smoothPointerX = 0;
      this.smoothPointerY = 0;
      this.currentProgress = this.targetProgress;
      this.applySceneState(this.currentProgress);
      this.renderOnce(0);
    } else if (this.isVisible && this.isPageVisible) {
      this.lastTime = performance.now();
      this.startLoop();
    }
  }

  private handleResize(): void {
    if (this.disposed) return;
    const width = Math.max(1, this.container.clientWidth);
    const height = Math.max(1, this.container.clientHeight);
    const isMobile = window.innerWidth < 768;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, isMobile ? 1.5 : 2));
    this.renderer.setSize(width, height, false);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.pipeline.setSize(width, height);
    this.renderOnce(0);
  }

  private startLoop(): void {
    if (this.rafId !== null || this.disposed || this.reducedMotion) return;
    this.lastTime = performance.now();
    const tick = (now: number) => {
      if (this.disposed || !this.isVisible || !this.isPageVisible || this.reducedMotion) {
        this.rafId = null;
        return;
      }
      const dt = Math.min((now - this.lastTime) / 1000, 0.05);
      this.lastTime = now;
      this.renderFrame(dt);
      this.rafId = requestAnimationFrame(tick);
    };
    this.rafId = requestAnimationFrame(tick);
  }

  private stopLoop(): void {
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
  }

  private renderOnce(dt: number): void {
    if (this.disposed) return;
    this.pipeline.render(dt);
  }

  private renderFrame(dt: number): void {
    this.elapsed += dt;
    if (this.getProgress) {
      this.targetProgress = clamp01(this.getProgress());
    }
    this.frameDt = dt;

    // Critically-damped (slightly underdamped) spring: gives the camera real mass & inertia,
    // with a whisper of overshoot when scrolling stops (heavy drone/crane-cam feel).
    const stiffness = 62;
    const damping = 2 * Math.sqrt(stiffness) * 0.9;
    const steps = Math.max(1, Math.ceil(dt / 0.008));
    const h = dt / steps;
    for (let s = 0; s < steps; s++) {
      const acc = stiffness * (this.targetProgress - this.currentProgress) - damping * this.progressVel;
      this.progressVel += acc * h;
      this.currentProgress += this.progressVel * h;
    }
    if (this.currentProgress < 0) {
      this.currentProgress = 0;
      this.progressVel = 0;
    } else if (this.currentProgress > 1) {
      this.currentProgress = 1;
      this.progressVel = 0;
    }
    if (
      Math.abs(this.targetProgress - this.currentProgress) < 0.00005 &&
      Math.abs(this.progressVel) < 0.0005
    ) {
      this.currentProgress = this.targetProgress;
      this.progressVel = 0;
    }

    const pDamp = 1 - Math.exp(-5 * dt);
    this.smoothPointerX += (this.pointerX - this.smoothPointerX) * pDamp;
    this.smoothPointerY += (this.pointerY - this.smoothPointerY) * pDamp;

    this.applySceneState(this.currentProgress);
    this.renderOnce(dt);
  }

  private applySceneState(p: number): void {
    const telemetry = computeTimelapseTelemetry(p);
    const key = `${telemetry.phase}|${telemetry.day}|${telemetry.elevationLabel}`;
    if (key !== this.lastTelemetryKey) {
      this.lastTelemetryKey = key;
      this.onTelemetry?.(telemetry);
    }

    // 2. Atmospheric sky dome, fog, sun, volumetric god-rays & Studio + Film multi-layer lighting
    // Evolve from golden-hour rooftop twilight (p = 0.00) down to deep blue-hour street dusk (p = 1.00)
    const toMorning = 1 - smoothstep(0.0, 0.28, p);
    const toGolden = 1 - smoothstep(0.18, 0.62, p);
    const toDusk = smoothstep(0.32, 0.88, p);
    const duskGlow = smoothstep(0.18, 0.78, p);
    const activeTime = this.reducedMotion ? 0 : this.elapsed;

    // Controlled selective HDR bloom (paired with luminanceThreshold >= 1.04 in postprocessing.ts)
    this.pipeline.setBloomIntensity(lerp(0.28, 0.52, Math.max(toGolden, duskGlow)));
    this.pipeline.setChromaticOffset?.(lerp(0.00042, 0.00058, toDusk));

    // Dynamic IBL environment balance shifting seamlessly golden-hour -> blue-hour
    this.scene.environmentIntensity = lerp(1.18, 0.86, toDusk);

    // Smoothly interpolate elevation laser-datum scan band
    const scanDamp = this.frameDt > 0 ? 1 - Math.exp(-8.5 * this.frameDt) : 1;
    this.elevationScanUniforms.uScanY.value +=
      (this.targetScanY - this.elevationScanUniforms.uScanY.value) * scanDamp;
    this.elevationScanUniforms.uScanHalfHeight.value +=
      (this.targetScanHalf - this.elevationScanUniforms.uScanHalfHeight.value) * scanDamp;
    this.elevationScanUniforms.uScanStrength.value +=
      (this.targetScanStrength - this.elevationScanUniforms.uScanStrength.value) * scanDamp;
    this.elevationScanUniforms.uScanTime.value = activeTime;

    // Procedural wind gust field (two incommensurate oscillators => irregular, natural gusting).
    // Drives foliage, dust, ground mist and crane hook loads. Strictly 0 when reducedMotion.
    const gustRaw = this.reducedMotion
      ? 0
      : 0.5 + 0.5 * (Math.sin(this.elapsed * 0.31) * 0.6 + Math.sin(this.elapsed * 0.83 + 1.3) * 0.4);
    this.windGust += (gustRaw * gustRaw - this.windGust) * (this.frameDt > 0 ? 1 - Math.exp(-1.6 * this.frameDt) : 1);

    // Update 3D cursor raycast onto wet ground plane (y=0.16) for ripples, dust parting & foliage rustle
    if (!this.reducedMotion && this.frameDt > 0) {
      this.pointerVelX = (this.pointerX - this.prevPointerNormX) / this.frameDt;
      this.pointerVelY = (this.pointerY - this.prevPointerNormY) / this.frameDt;
      this.prevPointerNormX = this.pointerX;
      this.prevPointerNormY = this.pointerY;

      this.rayNdc.set(this.pointerX, -this.pointerY);
      this.raycaster.setFromCamera(this.rayNdc, this.camera);
      if (this.raycaster.ray.intersectPlane(this.groundPlane, this.cursorGroundHit)) {
        if (this.cursorGroundValid) {
          const groundSpeed =
            this.cursorGroundHit.distanceTo(this.prevCursorGroundPos) /
            Math.max(0.008, this.frameDt);
          if (
            groundSpeed > 6.5 &&
            this.elapsed - this.lastWakeRippleTime > 0.11 &&
            this.cursorGroundHit.z >= 2.2 &&
            this.cursorGroundHit.z <= 14.0 &&
            Math.abs(this.cursorGroundHit.x) < 38
          ) {
            this.forecourtController.spawnRipple(
              this.cursorGroundHit.x,
              this.cursorGroundHit.z,
              this.elapsed,
              0.42,
            );
            this.lastWakeRippleTime = this.elapsed;
          }
          if (groundSpeed > 2.5) {
            this.cursorImpulse = Math.min(1, this.cursorImpulse + groundSpeed * 0.015);
          }
        }
        this.prevCursorGroundPos.copy(this.cursorGroundHit);
        this.cursorGroundPos.copy(this.cursorGroundHit);
        this.cursorGroundValid = true;
      }
      this.cursorImpulse *= Math.exp(-3.4 * this.frameDt);
      if (this.cursorImpulse < 0.005) this.cursorImpulse = 0;

      // Update Verlet catenary cables with wind, scroll airwake & cursor ray plucking
      this.cableSystem.update(
        this.frameDt,
        this.windGust,
        this.progressVel,
        this.raycaster.ray.origin,
        this.raycaster.ray.direction,
        this.pointerVelX,
        this.pointerVelY,
        false,
      );
    }

    this.foliageWindUniforms.uWindTime.value = activeTime;
    this.foliageWindUniforms.uGust.value = this.windGust;
    this.foliageWindUniforms.uCursorGroundPos.value.copy(this.cursorGroundPos);
    this.foliageWindUniforms.uCursorImpulse.value = this.cursorImpulse;
    this.dustMat.uniforms.uGust.value = this.windGust;
    this.dustMat.uniforms.uCursorGroundPos.value.copy(this.cursorGroundPos);
    this.dustMat.uniforms.uCursorImpulse.value = this.cursorImpulse;
    this.mistMat.uniforms.uTime.value = activeTime;
    this.mistMat.uniforms.uDuskGlow.value = duskGlow;
    this.mistMat.uniforms.uStrength.value = lerp(0.2, 0.34, toDusk) * (1 - smoothstep(0.0, 0.14, p) * 0.35);
    this.wetRoadUniforms.uWrTime.value = activeTime;
    this.wetRoadUniforms.uWrGust.value = this.windGust;
    this.wetRoadUniforms.uWrDuskGlow.value = duskGlow;
    if (this.roadAwUniforms) {
      this.roadAwUniforms.uAwTime.value = activeTime;
      this.roadAwUniforms.uAwGust.value = this.windGust;
    }

    this.tmpColor.copy(this.dawnHorizon).lerp(this.morningHorizon, toMorning);
    this.tmpColor.lerp(this.goldenHorizon, toGolden);
    this.tmpColor.lerp(this.duskHorizon, toDusk);
    this.bgColor.copy(this.tmpColor);
    this.fog.color.copy(this.tmpColor);
    this.fog.density = lerp(0.0096, 0.0068, toMorning * 0.55) + toDusk * 0.0032;

    const sunAz = lerp(-0.5, 1.85, p);
    const sunEl = 16 + Math.sin(clamp01(p * 1.15) * Math.PI) * 26 - toDusk * 14;
    this.sunLight.position.set(
      Math.cos(sunAz) * 38,
      Math.max(9, sunEl),
      Math.sin(sunAz) * 32 + 12,
    );
    this.tmpSunDir.copy(this.sunLight.position).normalize();

    this.skyMat.uniforms.uSunDir.value.copy(this.tmpSunDir);
    this.skyMat.uniforms.uTime.value = activeTime;
    this.skyMat.uniforms.uMorning.value = toMorning;
    this.skyMat.uniforms.uGolden.value = toGolden;
    this.skyMat.uniforms.uDusk.value = toDusk;
    this.skyMat.uniforms.uHorizonColor.value.copy(this.tmpColor);

    this.lensflare.visible = !this.reducedMotion && toDusk < 0.78;

    const rayOpacity = this.reducedMotion ? 0 : toGolden * (1 - toDusk * 0.92) * 0.22;
    this.godRayGroup.visible = rayOpacity > 0.005;
    this.godRayMat.uniforms.uOpacity.value = rayOpacity;
    this.godRayMat.uniforms.uTime.value = activeTime;

    this.dustMat.uniforms.uTime.value = activeTime;
    this.dustMat.uniforms.uColor.value.set(toDusk > 0.5 ? "#9db6e6" : toGolden > 0.4 ? "#ffbf7d" : "#dce6f2");
    this.dustMat.uniforms.uOpacity.value = lerp(0.28, 0.48, toGolden) * (1 - toDusk * 0.4);

    this.tmpColor2.copy(this.dawnSunColor).lerp(this.morningSunColor, toMorning);
    this.tmpColor2.lerp(this.goldenSunColor, toGolden);
    this.tmpColor2.lerp(this.duskSunColor, toDusk);
    this.sunLight.color.copy(this.tmpColor2);
    this.sunLight.intensity = lerp(2.25, 2.9, toMorning) - toDusk * 1.72;

    this.tmpColor2.copy(this.dawnHemiSky).lerp(this.goldenHemiSky, toGolden * (1 - toDusk));
    this.tmpColor2.lerp(this.duskHemiSky, toDusk);
    this.hemiLight.color.copy(this.tmpColor2);
    this.hemiLight.intensity = lerp(0.84, 0.46, toDusk);

    this.rimLight.intensity = lerp(0.85, 1.42, Math.max(toGolden * 0.45, toDusk));
    this.rimLight.color.setHex(toDusk > 0.5 ? 0x6f96de : 0x9ab8e0);

    // Architectural grazing warm SpotLights sculpting concrete relief & brass mullions
    const grazePresence = smoothstep(0.08, 0.58, p);
    this.facadeUplightLeft.intensity = lerp(18, 72, grazePresence);
    this.facadeUplightRight.intensity = lerp(16, 64, grazePresence);
    this.podiumAccentSpot.intensity = lerp(8, 44, duskGlow);

    // Site construction work-lamp light towers illuminate lower site as we descend into dusk
    const workTowerActive = smoothstep(0.22, 0.72, p) * 0.92;
    this.workTowerLightA.intensity = 18 * workTowerActive;
    this.workTowerLightB.intensity = 18 * workTowerActive;
    this.workTowersGroup.visible = workTowerActive > 0.02;
    const wtHeadMat = this.workTowersGroup.userData.lampHeadMat as THREE.MeshBasicMaterial | undefined;
    const wtPoolMat = this.workTowersGroup.userData.workPoolMat as THREE.MeshBasicMaterial | undefined;
    if (wtHeadMat) wtHeadMat.opacity = workTowerActive;
    if (wtPoolMat) wtPoolMat.opacity = workTowerActive * 0.42;

    // Update Podium Walkout Portal LED chase, mirror-wet forecourt shader & 3D volumetric floodlight cones
    this.forecourtController.update(
      activeTime,
      this.windGust,
      duskGlow,
      workTowerActive,
      this.reducedMotion,
    );

    // Update Tectonic Building Envelope lighting, Solar PV optics & Coupled Structural/TMD/Elevator/BMU Physics
    this.solarOpticalUniforms.uTime.value = activeTime;
    this.buildingEnvelope.update(duskGlow, toGolden);
    this.buildingPhysics.update(
      this.frameDt,
      this.elapsed,
      this.windGust,
      this.progressVel,
      duskGlow,
      this.reducedMotion,
    );

    this.pitLight.intensity = 0;

    this.plazaLight.intensity = 24 * duskGlow;
    this.roadLampLeft.intensity = 20 * duskGlow;
    this.roadLampRight.intensity = 22 * duskGlow;
    this.fieldOfficeGlowMat.opacity = lerp(0.22, 0.96, duskGlow);

    // Perimeter jersey barrier amber safety beacons
    const amberPulse = this.reducedMotion ? 1.0 : 0.45 + 0.55 * (0.5 + 0.5 * Math.sin(this.elapsed * 4.2));
    this.barrierBeaconMat.emissiveIntensity = lerp(0.35, 2.4, Math.max(toGolden * 0.65, duskGlow)) * amberPulse;

    const plazaGlowMat = this.plazaGlowGroup.userData.glowMat as THREE.MeshBasicMaterial | undefined;
    if (plazaGlowMat) plazaGlowMat.opacity = duskGlow * 0.95;
    this.plazaGlowGroup.visible = duskGlow > 0.01;

    const bulbMat = this.roadLampsGroup.userData.bulbMat as THREE.MeshBasicMaterial | undefined;
    const poolMat = this.roadLampsGroup.userData.poolMat as THREE.MeshBasicMaterial | undefined;
    if (bulbMat) bulbMat.opacity = duskGlow;
    if (poolMat) poolMat.opacity = duskGlow * 0.58;

    this.cityFacadeUniforms.uDuskGlow.value = duskGlow;
    this.cityRoofBeaconMat.emissiveIntensity = duskGlow * 2.6 * amberPulse;

    // 2b. Dusk urban life: instanced moving headlight & taillight vehicle streaks + wet-road reflections
    const trafficAlpha = smoothstep(0.28, 0.64, p);
    this.trafficGroup.visible = trafficAlpha > 0.01;
    if (trafficAlpha > 0.01) {
      this.headlightMat.opacity = trafficAlpha * 0.95;
      this.taillightMat.opacity = trafficAlpha * 0.95;
      this.headReflectMat.opacity = trafficAlpha * 0.46;
      this.tailReflectMat.opacity = trafficAlpha * 0.44;

      const span = 78;
      const halfSpan = span * 0.5;
      let instIdx = 0;
      for (let v = 0; v < this.trafficVehicles.length; v++) {
        const veh = this.trafficVehicles[v];
        const rawTravel = (veh.phase * span + activeTime * veh.speed) % span;
        const x = veh.dir > 0 ? -halfSpan + rawTravel : halfSpan - rawTravel;
        // Soft edge fade near road ends so vehicles enter & exit naturally
        const edgeFade = smoothstep(0, 6, halfSpan - Math.abs(x));
        const streakLen = veh.length * (this.reducedMotion ? 0.45 : 1.0) * edgeFade;

        for (const wheelOffset of [-0.36, 0.36]) {
          const z = veh.laneZ + wheelOffset;
          const headX = x + veh.dir * 1.1;
          const tailX = x - veh.dir * 1.1;

          // Warm-white headlight streak
          this.tmpObj.position.set(headX, 0.56, z);
          this.tmpObj.rotation.set(0, 0, 0);
          this.tmpObj.scale.set(Math.max(0.001, streakLen * 0.85), 1, 1);
          this.tmpObj.updateMatrix();
          this.headlightMesh.setMatrixAt(instIdx, this.tmpObj.matrix);

          // Matched wet-road headlight reflection smear
          this.tmpObj.position.set(headX + veh.dir * 0.9, 0.176, z);
          this.tmpObj.scale.set(Math.max(0.001, streakLen * 2.1), 1, 1);
          this.tmpObj.updateMatrix();
          this.headReflectMesh.setMatrixAt(instIdx, this.tmpObj.matrix);

          // Crimson taillight streak
          this.tmpObj.position.set(tailX, 0.58, z);
          this.tmpObj.scale.set(Math.max(0.001, streakLen), 1, 1);
          this.tmpObj.updateMatrix();
          this.taillightMesh.setMatrixAt(instIdx, this.tmpObj.matrix);

          // Matched wet-road crimson reflection smear
          this.tmpObj.position.set(tailX - veh.dir * 0.65, 0.176, z);
          this.tmpObj.scale.set(Math.max(0.001, streakLen * 1.85), 1, 1);
          this.tmpObj.updateMatrix();
          this.tailReflectMesh.setMatrixAt(instIdx, this.tmpObj.matrix);

          instIdx++;
        }
      }
      this.headlightMesh.instanceMatrix.needsUpdate = true;
      this.taillightMesh.instanceMatrix.needsUpdate = true;
      this.headReflectMesh.instanceMatrix.needsUpdate = true;
      this.tailReflectMesh.instanceMatrix.needsUpdate = true;
    }

    // 3. 6-DOF Cinema Camera Gimbal Rig: dual-spline pose <-> 1st-person Vantage POV + banking + auto-exposure
    const fovBell = Math.sin(clamp01(p) * Math.PI);
    const splineFov = lerp(38.0, 39.0, p) + fovBell * 4.5;

    this.cameraCurve.getPointAt(p, this.tmpVec);
    this.targetCurve.getPointAt(p, this.tmpTarget);
    this.cameraCurve.getTangentAt(Math.max(0, p - 0.015), this.tmpTanPrev);
    this.cameraCurve.getTangentAt(Math.min(1, p + 0.015), this.tmpTanNext);

    const gimbal = this.gimbalRig.computePose(
      this.frameDt,
      this.tmpVec,
      this.tmpTarget,
      this.tmpTanPrev,
      this.tmpTanNext,
      splineFov,
      this.progressVel,
      this.smoothPointerX,
      this.smoothPointerY,
      this.elapsed,
      this.reducedMotion,
    );

    if (Math.abs(gimbal.fov - this.camera.fov) > 0.002) {
      this.camera.fov = gimbal.fov;
      this.camera.updateProjectionMatrix();
    }

    this.camera.position.copy(gimbal.position);
    this.camera.lookAt(gimbal.target);
    if (Math.abs(gimbal.rollAngle) > 1e-5) {
      this.camera.rotateZ(gimbal.rollAngle);
    }
    this.camera.updateMatrixWorld();

    // Feed linear HDR iris auto-exposure & peripheral velocity motion optics to cinema pipeline
    this.pipeline.setExposureGain?.(gimbal.exposureGain);
    this.pipeline.setMotionOptics?.(gimbal.motionOptics);

    // Project 3D Vantage Hotspot Pins & publish zero-rerender HUD telemetry
    const hudFrame = this.pinProjector.projectAll(
      this.camera,
      Math.max(1, this.container.clientWidth),
      Math.max(1, this.container.clientHeight),
      this.gimbalRig,
    );
    publishVantageHudFrame(hudFrame);

    if (this.glbGroup) {
      const rise = smoothstep(0.2, 0.85, p);
      this.glbGroup.scale.setScalar(Math.max(0.01, rise));
      this.glbGroup.visible = rise > 0.01;
      return;
    }

    // 4–9. Keep full 28-storey building standing & complete across 0% -> 100% descent
    if (!this.staticBuildingInitialized) {
      this.matFoundation.visible = true;
      this.matFoundation.scale.set(1, 1, 1);
      this.matFoundation.position.y = -PIT_DEPTH * 0.5;
      this.towerAoDecal.visible = true;
      this.safetyFenceGroup.visible = true;

      this.coreGroup.visible = true;
      this.coreGroup.scale.set(1, TOWER_HEIGHT + 1.4, 1);

      for (let i = 0; i < TOTAL_FLOORS; i++) {
        const meta = this.slabMeta[i];
        this.tmpObj.position.set(0, meta.y - meta.sy * 0.5, 0);
        this.tmpObj.rotation.set(0, 0, 0);
        this.tmpObj.scale.set(meta.sx, meta.sy, meta.sz);
        this.tmpObj.updateMatrix();
        this.slabsMesh.setMatrixAt(i, this.tmpObj.matrix);
      }
      this.slabsMesh.instanceMatrix.needsUpdate = true;

      for (let i = 0; i < this.columnMeta.length; i++) {
        const meta = this.columnMeta[i];
        this.tmpObj.position.set(meta.x, meta.floor * FLOOR_HEIGHT + FLOOR_HEIGHT * 0.5, meta.z);
        this.tmpObj.rotation.set(0, 0, 0);
        this.tmpObj.scale.set(1, 1, 1);
        this.tmpObj.updateMatrix();
        this.columnsMesh.setMatrixAt(i, this.tmpObj.matrix);
      }
      this.columnsMesh.instanceMatrix.needsUpdate = true;

      this.facadeMesh.visible = true;
      // Spans main shaft Floors 2..24 (y = 2.48m up to Floor 25 setback at y = 31.00m)
      this.facadeMesh.position.y = 2 * FLOOR_HEIGHT;
      this.facadeMesh.scale.set(1, (TOTAL_FLOORS - 5) * FLOOR_HEIGHT, 1);

      for (let i = 0; i < TOTAL_FLOORS; i++) {
        const meta = this.slabMeta[i];
        const overhang = i < 2 ? 0.55 : 0.42;
        this.tmpObj.position.set(0, meta.y - 0.08, 0);
        this.tmpObj.rotation.set(0, 0, 0);
        this.tmpObj.scale.set(meta.sx + overhang, 0.16, meta.sz + overhang);
        this.tmpObj.updateMatrix();
        this.spandrelsMesh.setMatrixAt(i, this.tmpObj.matrix);
      }
      this.spandrelsMesh.instanceMatrix.needsUpdate = true;

      for (let i = 0; i < this.mullionMeta.length; i++) {
        const meta = this.mullionMeta[i];
        if (meta.isHorizontal) {
          this.tmpObj.position.set(meta.x, (meta.floor + 1) * FLOOR_HEIGHT, meta.z);
          this.tmpObj.rotation.set(0, meta.rotY, 0);
          this.tmpObj.scale.set(meta.width, 0.1, 0.14);
        } else {
          this.tmpObj.position.set(meta.x, meta.floor * FLOOR_HEIGHT + FLOOR_HEIGHT * 0.5, meta.z);
          this.tmpObj.rotation.set(0, meta.rotY, 0);
          this.tmpObj.scale.set(meta.width, FLOOR_HEIGHT, 0.16);
        }
        this.tmpObj.updateMatrix();
        this.mullionsMesh.setMatrixAt(i, this.tmpObj.matrix);
      }
      this.mullionsMesh.instanceMatrix.needsUpdate = true;

      this.jumpFormGroup.visible = false;

      this.crownGroup.visible = true;
      this.crownGroup.scale.set(1, 1, 1);

      this.rooftopSolarGroup.visible = true;
      this.rooftopSolarGroup.scale.set(1, 1, 1);

      for (let i = 0; i < this.mspvRowGroups.length; i++) {
        const row = this.mspvRowGroups[i];
        const ao = this.mspvAoDecals[i];
        row.visible = true;
        row.scale.set(1, 1, 1);
        ao.visible = true;
        ao.scale.set(1, 1, 1);
      }

      this.staticBuildingInitialized = true;
    }

    // Dynamic illuminated 3D interior parallax rooms & glass reflections across descent
    this.facadeParallaxUniforms.uRoomGlow.value = lerp(0.85, 1.75, duskGlow);
    this.facadeParallaxUniforms.uTime.value = activeTime;
    this.facadeMat.envMapIntensity = lerp(1.75, 1.18, duskGlow);

    const beaconPulse = this.reducedMotion ? 1.0 : 0.65 + 0.35 * (0.5 + 0.5 * Math.sin(this.elapsed * 3.1));
    this.beaconMat.emissiveIntensity = lerp(1.4, 3.2, duskGlow) * beaconPulse;
    this.crownLight.intensity = lerp(5, 14, duskGlow) * beaconPulse;

    // 10. Twin full-height safety-orange cranes gently slewing (scroll-velocity coupled!)
    const slewDamp = this.frameDt > 0 ? 1 - Math.exp(-5.0 * this.frameDt) : 1;
    this.scrollSlewOffset += (this.progressVel * 0.42 - this.scrollSlewOffset) * slewDamp;

    for (const crane of this.cranes) {
      crane.group.visible = true;
      crane.aoDecal.visible = true;
      const targetMastH = TOWER_HEIGHT + 4.2 * crane.mastScaleBase;
      crane.mastGroup.scale.set(1, targetMastH, 1);
      crane.slewGroup.position.y = targetMastH;

      const idleSlew = this.reducedMotion
        ? 0
        : Math.sin(this.elapsed * 0.38 + crane.phaseOffset) * 0.24 * crane.slewDir;
      crane.slewGroup.rotation.y =
        crane.baseAngle + (p * Math.PI * 0.55 + this.scrollSlewOffset) * crane.slewDir + idleSlew;

      crane.trolleyGroup.position.x = this.reducedMotion
        ? 7.2
        : 6.2 + Math.sin(this.elapsed * 0.55 + crane.phaseOffset) * 2.3;

      const dropLen = this.reducedMotion
        ? 4.6
        : 4.2 + Math.cos(this.elapsed * 0.7 + crane.phaseOffset) * 1.4;
      crane.hookCable.scale.y = dropLen;

      // --- Pendulum rigid-body physics for the suspended hook & I-beam load ---
      // Driven by real trolley acceleration (along jib), slew angular acceleration (out of plane,
      // coupled to scroll velocity) and wind gusts. Semi-implicit Euler, sub-stepped, damped.
      const dtP = this.frameDt;
      if (this.reducedMotion || dtP < 1e-4) {
        crane.swingX = crane.swingVX = crane.swingZ = crane.swingVZ = 0;
        crane.physicsPrimed = false;
        crane.hookCable.rotation.set(0, 0, 0);
        crane.hookBlock.rotation.set(0, 0, 0);
        crane.hookBlock.position.set(0, -dropLen, 0);
      } else {
        const tx = crane.trolleyGroup.position.x;
        const slew = crane.slewGroup.rotation.y;
        if (!crane.physicsPrimed) {
          crane.prevTrolleyX = tx;
          crane.prevTrolleyVx = 0;
          crane.prevSlew = slew;
          crane.prevSlewRate = 0;
          crane.physicsPrimed = true;
        }
        const vx = (tx - crane.prevTrolleyX) / dtP;
        const axRaw = (vx - crane.prevTrolleyVx) / dtP;
        const w = (slew - crane.prevSlew) / dtP;
        const alphaRaw = (w - crane.prevSlewRate) / dtP;
        crane.prevTrolleyX = tx;
        crane.prevTrolleyVx = vx;
        crane.prevSlew = slew;
        crane.prevSlewRate = w;

        const ax = Math.max(-14, Math.min(14, axRaw));
        const az = Math.max(-14, Math.min(14, -alphaRaw * tx));
        const L = Math.max(1.5, dropLen);
        const g = 9.81;
        const damp = 0.55 + 0.35 / L;
        const gust = this.windGust * (0.9 + 0.5 * Math.sin(this.elapsed * 1.3 + crane.phaseOffset));
        const windX = gust * 0.9;
        const windZ = gust * 0.55 * Math.sin(this.elapsed * 0.7 + crane.phaseOffset * 2.0);

        const sub = Math.min(6, Math.max(1, Math.ceil(dtP / 0.006)));
        const hh = Math.min(dtP, 0.05) / sub;
        for (let s = 0; s < sub; s++) {
          const aX = -(g / L) * Math.sin(crane.swingX) - damp * crane.swingVX - (ax / L) * Math.cos(crane.swingX) + windX / L;
          const aZ = -(g / L) * Math.sin(crane.swingZ) - damp * crane.swingVZ - (az / L) * Math.cos(crane.swingZ) + windZ / L;
          crane.swingVX += aX * hh;
          crane.swingVZ += aZ * hh;
          crane.swingX += crane.swingVX * hh;
          crane.swingZ += crane.swingVZ * hh;
        }
        crane.swingX = Math.max(-0.5, Math.min(0.5, crane.swingX));
        crane.swingZ = Math.max(-0.5, Math.min(0.5, crane.swingZ));

        this.physDir.set(Math.sin(crane.swingX), -Math.cos(crane.swingX) * Math.cos(crane.swingZ), Math.sin(crane.swingZ)).normalize();
        this.physQuat.setFromUnitVectors(this.physDown, this.physDir);
        crane.hookCable.quaternion.copy(this.physQuat);
        crane.hookBlock.quaternion.copy(this.physQuat);
        crane.hookBlock.position.copy(this.physDir).multiplyScalar(L);
      }

      crane.cabGlowMat.opacity = lerp(0.35, 0.92, Math.max(toGolden * 0.4, duskGlow));
      crane.beaconMat.emissiveIntensity = this.reducedMotion
        ? 1.8
        : 1.0 + 1.2 * (0.5 + 0.5 * Math.sin(this.elapsed * 3.4 + crane.phaseOffset));
    }
  }

  public dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.stopLoop();
    this.resizeObserver.disconnect();
    this.intersectionObserver.disconnect();
    document.removeEventListener("visibilitychange", this.handleVisibilityChange);
    window.removeEventListener("pointermove", this.handlePointerMove);
    this.canvas.removeEventListener("webglcontextlost", this.handleContextLost);

    this.unsubActiveVantage?.();
    this.unsubActiveVantage = null;
    this.unsubHighlightedTier?.();
    this.unsubHighlightedTier = null;

    this.forecourtController.dispose();
    this.buildingEnvelope.dispose();
    this.buildingPhysics.dispose();
    this.cableSystem.dispose();
    this.lensflare.dispose();
    this.pipeline.dispose();
    disposeObject3D(this.scene);
    for (const tex of this.extraTextures) {
      tex.dispose();
    }
    this.envMap.dispose();
    this.renderer.dispose();
  }
}
