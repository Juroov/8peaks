"use client";

import React, { useEffect, useRef, useState, useSyncExternalStore } from "react";
import * as THREE from "three";
import { disposeObject3D, supportsWebGL } from "@/lib/three/dispose";
import { createConcreteTextures } from "@/lib/three/materials";

export interface ConcreteKnockEvent {
  id: number;
  u: number;
  v: number;
}

export interface ConcreteWallCanvasProps {
  lightTargetRef: React.MutableRefObject<{
    x: number;
    y: number;
    active: boolean;
  }>;
  knockEvent: ConcreteKnockEvent | null;
  reducedMotion: boolean;
  className?: string;
}

const VERTEX_SHADER = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = vec4(position.xy, 0.0, 1.0);
  }
`;

const FRAGMENT_SHADER = /* glsl */ `
  precision highp float;

  varying vec2 vUv;

  uniform vec2 uResolution;
  uniform vec2 uLightPos;
  uniform float uLightActive;
  uniform vec2 uKnockOrigin;
  uniform float uKnockAge;
  uniform float uKnockStrength;
  uniform float uReducedMotion;
  uniform sampler2D uAlbedoMap;
  uniform sampler2D uBumpMap;
  uniform sampler2D uRoughnessMap;

  const float PI = 3.14159265359;

  float hash21(vec2 p) {
    p = fract(p * vec2(123.34, 456.21));
    p += dot(p, p + 45.32);
    return fract(p.x * p.y);
  }

  float noise2(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    float a = hash21(i);
    float b = hash21(i + vec2(1.0, 0.0));
    float c = hash21(i + vec2(0.0, 1.0));
    float d = hash21(i + vec2(1.0, 1.0));
    return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
  }

  float fbm3(vec2 p) {
    float v = 0.0;
    float amp = 0.5;
    mat2 rot = mat2(0.80, -0.60, 0.60, 0.80);
    for (int i = 0; i < 3; i++) {
      v += amp * noise2(p);
      p = rot * p * 2.04 + vec2(13.7, 7.3);
      amp *= 0.5;
    }
    return v;
  }

  float fbm4(vec2 p) {
    float v = 0.0;
    float amp = 0.5;
    mat2 rot = mat2(0.80, -0.60, 0.60, 0.80);
    for (int i = 0; i < 4; i++) {
      v += amp * noise2(p);
      p = rot * p * 2.02 + vec2(19.3, 5.7);
      amp *= 0.5;
    }
    return v;
  }

  // Analytical geometric relief used both for normals and 6-step shadow marching
  float boardHeightCore(
    vec2 uv,
    float aspect,
    out float seamAo,
    out float holeMask,
    out float plugMask,
    out float jointMask,
    out float plankTint,
    out float grainVal
  ) {
    vec2 p = vec2(uv.x * aspect, uv.y);

    // 7 horizontal board-formed formwork planks
    float plankRows = 7.0;
    float rowY = p.y * plankRows;
    float rowId = floor(rowY);
    float fy = fract(rowY);

    // Staggered vertical formwork pour seams
    float stagger = mod(rowId, 2.0) * 0.43;
    float colX = (p.x + stagger) * 1.12;
    float colId = floor(colX);
    float fx = fract(colX);

    float idSeed = hash21(vec2(rowId * 1.73, colId * 3.17));
    plankTint = idSeed;

    // Slight proud/recessed lip offset between adjacent cast boards
    float panelOffset = (idSeed - 0.5) * 0.16;
    // Slight cross-plank cupping from wet concrete pressure on timber boards
    float plankBow = sin(fy * PI) * 0.032;

    // Crisp horizontal & vertical chamfered formwork joints (recessed fin seams)
    float hDist = min(fy, 1.0 - fy);
    float vDist = min(fx, 1.0 - fx);
    float hJoint = smoothstep(0.0, 0.044, hDist);
    float vJoint = smoothstep(0.0, 0.019, vDist);
    float jointProfile = hJoint * mix(0.58, 1.0, vJoint);
    jointMask = 1.0 - jointProfile;

    // Multi-octave FBM timber-grain transfer impressed from Douglas fir planks
    vec2 grainCoord = vec2(p.x * 2.1 + idSeed * 19.0, rowY * 4.8 + idSeed * 3.0);
    float warp = fbm3(grainCoord);
    float cathedral = sin((fy * 12.5 + warp * 2.8 + idSeed * 6.28) * 2.0) * 0.5 + 0.5;
    float fineFibers = fbm3(vec2(p.x * 16.0 + idSeed * 7.0, rowY * 32.0));
    grainVal = mix(cathedral, fineFibers, 0.38);
    float timberGrain = (grainVal - 0.5) * 0.072;

    // Subtle knot whorl impression on select boards
    vec2 knotPos = vec2(fract(idSeed * 7.3) * 0.72 + 0.14, fract(idSeed * 13.1) * 0.5 + 0.25);
    vec2 knotD = vec2((fx - knotPos.x) * 1.1, (fy - knotPos.y) * 2.6);
    float knotR = length(knotD);
    float knot = exp(-knotR * knotR * 46.0) * step(0.45, idSeed);
    timberGrain -= knot * 0.038;

    // Recessed conical formwork tie-rod dimples on architectural grid
    vec2 tieUv = vec2(fract((p.x + 0.16) * 2.0) - 0.5, fract(p.y * 3.5) - 0.5);
    tieUv.x /= 2.0;
    tieUv.y /= 3.5;
    float tieDist = length(tieUv);
    float coneOuter = 0.025;
    float coneInner = 0.0095;
    float coneDip = 1.0 - smoothstep(coneInner, coneOuter, tieDist);
    float coneRim = smoothstep(coneOuter + 0.007, coneOuter, tieDist) * smoothstep(coneInner, coneOuter, tieDist);
    holeMask = coneDip;
    plugMask = 1.0 - smoothstep(0.0038, 0.0062, tieDist);

    // Fine aggregate pinholes / bugholes distributed naturally across lower plank zones
    float pitNoise = noise2(p * 68.0 + vec2(4.2, 9.7));
    float pitCluster = noise2(p * 11.0);
    float bugholes = smoothstep(0.84, 0.96, pitNoise * (0.72 + 0.45 * pitCluster)) * (1.0 - holeMask);

    // Expanding acoustic micro-ripple on knock
    float ripple = 0.0;
    if (uKnockStrength > 0.001 && uKnockAge < 2.2 && uReducedMotion < 0.5) {
      vec2 kd = (uv - uKnockOrigin) * vec2(aspect, 1.0);
      float dist = length(kd);
      float radius = uKnockAge * 0.85;
      float band = exp(-pow((dist - radius) * 18.0, 2.0));
      float wave = sin((dist - radius) * 92.0);
      float fade = exp(-uKnockAge * 2.1);
      ripple = band * wave * 0.075 * fade * uKnockStrength;
    }

    seamAo = mix(0.36, 1.0, jointProfile) * mix(1.0, 0.24, coneDip) * (1.0 - bugholes * 0.28);

    return clamp(
      0.55 + panelOffset + plankBow + timberGrain
        - jointMask * 0.36
        - coneDip * 0.48
        + coneRim * 0.025
        - bugholes * 0.065
        + ripple,
      0.0,
      1.0
    );
  }

  // Fast height evaluation for shadow ray-marching (no texture taps in loop)
  float boardHeightShadow(vec2 uv, float aspect) {
    vec2 p = vec2(uv.x * aspect, uv.y);
    float plankRows = 7.0;
    float rowY = p.y * plankRows;
    float rowId = floor(rowY);
    float fy = fract(rowY);

    float stagger = mod(rowId, 2.0) * 0.43;
    float colX = (p.x + stagger) * 1.12;
    float colId = floor(colX);
    float fx = fract(colX);

    float idSeed = hash21(vec2(rowId * 1.73, colId * 3.17));
    float panelOffset = (idSeed - 0.5) * 0.16;
    float plankBow = sin(fy * PI) * 0.032;

    float hJoint = smoothstep(0.0, 0.044, min(fy, 1.0 - fy));
    float vJoint = smoothstep(0.0, 0.019, min(fx, 1.0 - fx));
    float jointMask = 1.0 - (hJoint * mix(0.58, 1.0, vJoint));

    vec2 tieUv = vec2(fract((p.x + 0.16) * 2.0) - 0.5, fract(p.y * 3.5) - 0.5);
    tieUv.x /= 2.0;
    tieUv.y /= 3.5;
    float coneDip = 1.0 - smoothstep(0.0095, 0.025, length(tieUv));

    return clamp(0.55 + panelOffset + plankBow - jointMask * 0.36 - coneDip * 0.48, 0.0, 1.0);
  }

  // Full surface height combining procedural geometry and offscreen canvas bump map
  float boardHeightFull(vec2 uv, float aspect, vec2 texUv) {
    float sAo, hM, pM, jM, pT, gV;
    float core = boardHeightCore(uv, aspect, sAo, hM, pM, jM, pT, gV);
    float texBump = texture2D(uBumpMap, texUv).r;
    return core + (texBump - 0.5) * 0.13;
  }

  // 6-step heightfield shadow ray-march toward the raking site work lamp
  float heightfieldShadow(vec2 uv, float aspect, float baseH, vec3 lightPos) {
    vec2 fragXY = vec2(uv.x * aspect, uv.y);
    vec2 toLightXY = lightPos.xy - fragXY;
    float xyLen = length(toLightXY);
    if (xyLen < 0.001) return 1.0;

    vec2 dirXY = toLightXY / xyLen;
    float slopeZ = lightPos.z / max(xyLen, 0.08);
    // Physical relief depth scale in aspect-corrected world units
    float heightScale = 0.055;
    float startZ = baseH * heightScale;
    float maxDist = min(xyLen, 0.11);

    float shadow = 1.0;
    for (int i = 1; i <= 6; i++) {
      float t = float(i) / 6.0;
      float marchDist = maxDist * (t * t * 0.72 + t * 0.28);
      vec2 sampleXY = fragXY + dirXY * marchDist;
      vec2 sampleUv = vec2(sampleXY.x / aspect, sampleXY.y);
      float sampleH = boardHeightShadow(sampleUv, aspect) * heightScale;
      float rayZ = startZ + marchDist * slopeZ;
      float occ = sampleH - rayZ;
      // Soft penumbra proportional to step distance
      float penumbra = 0.0022 + marchDist * 0.16;
      float stepVis = 1.0 - smoothstep(0.0, penumbra, occ);
      shadow = min(shadow, stepVis);
    }

    return mix(0.28, 1.0, shadow);
  }

  // Cook-Torrance GGX PBR functions
  float D_GGX(float NdotH, float roughness) {
    float a = roughness * roughness;
    float a2 = a * a;
    float denom = NdotH * NdotH * (a2 - 1.0) + 1.0;
    return a2 / max(PI * denom * denom, 0.0001);
  }

  float G_SchlickGGX(float NdotX, float roughness) {
    float r = roughness + 1.0;
    float k = (r * r) / 8.0;
    return NdotX / max(NdotX * (1.0 - k) + k, 0.0001);
  }

  float G_Smith(float NdotV, float NdotL, float roughness) {
    return G_SchlickGGX(NdotV, roughness) * G_SchlickGGX(NdotL, roughness);
  }

  vec3 F_Schlick(float cosTheta, vec3 F0) {
    return F0 + (1.0 - F0) * pow(clamp(1.0 - cosTheta, 0.0, 1.0), 5.0);
  }

  // ACES Filmic tone mapping for photographic highlight roll-off
  vec3 acesFilm(vec3 x) {
    const float a = 2.51;
    const float b = 0.03;
    const float c = 2.43;
    const float d = 0.59;
    const float e = 0.14;
    return clamp((x * (a * x + b)) / (x * (c * x + d) + e), 0.0, 1.0);
  }

  void main() {
    vec2 uv = vUv;
    float aspect = uResolution.x / max(uResolution.y, 1.0);
    vec2 texUv = uv * vec2(1.75 * aspect, 1.75);

    float seamAo, holeMask, plugMask, jointMask, plankTint, grainVal;
    float hCore = boardHeightCore(uv, aspect, seamAo, holeMask, plugMask, jointMask, plankTint, grainVal);
    float texBump = texture2D(uBumpMap, texUv).r;
    float hC = hCore + (texBump - 0.5) * 0.13;

    // Aspect-compensated central differences for sharp tangent-space normals
    vec2 eps = vec2(1.35 / max(uResolution.x, 1.0), 1.35 / max(uResolution.y, 1.0));
    float hR = boardHeightFull(uv + vec2(eps.x, 0.0), aspect, (uv + vec2(eps.x, 0.0)) * vec2(1.75 * aspect, 1.75));
    float hL = boardHeightFull(uv - vec2(eps.x, 0.0), aspect, (uv - vec2(eps.x, 0.0)) * vec2(1.75 * aspect, 1.75));
    float hU = boardHeightFull(uv + vec2(0.0, eps.y), aspect, (uv + vec2(0.0, eps.y)) * vec2(1.75 * aspect, 1.75));
    float hD = boardHeightFull(uv - vec2(0.0, eps.y), aspect, (uv - vec2(0.0, eps.y)) * vec2(1.75 * aspect, 1.75));

    float normalStrength = 3.1;
    vec3 N = normalize(vec3(
      (hL - hR) * normalStrength,
      (hD - hU) * normalStrength,
      1.0
    ));

    // Concrete base albedo with curing moisture mottling & subtle efflorescence
    vec3 texAlbedo = texture2D(uAlbedoMap, texUv).rgb;
    float texRough = texture2D(uRoughnessMap, texUv).r;
    float moistureMottle = fbm4(vec2(uv.x * aspect * 2.3, uv.y * 2.3) + vec2(3.1, 7.4));
    float efflorescence = smoothstep(0.66, 0.90, fbm3(vec2(uv.x * aspect * 4.2, uv.y * 3.8))) * (0.35 + jointMask * 0.65);

    vec3 coolCast = vec3(0.11, 0.118, 0.13);
    vec3 warmCast = vec3(0.175, 0.168, 0.158);
    vec3 baseColor = mix(coolCast, warmCast, plankTint) * (0.68 + texAlbedo * 0.52);
    // Darker damp curing bands & subtle pale mineral efflorescence
    baseColor *= mix(0.80, 1.14, moistureMottle);
    baseColor += vec3(0.055, 0.053, 0.050) * efflorescence * (1.0 - holeMask);
    // Subtle timber resin staining inside darker grain rings
    baseColor *= mix(0.90, 1.07, grainVal);
    // Deep recessed joints & tie-rod cones
    baseColor = mix(baseColor, vec3(0.045, 0.048, 0.054), jointMask * 0.55);
    baseColor = mix(baseColor, vec3(0.032, 0.034, 0.040), holeMask * 0.85);
    // Slight brushed dark steel plug at center of each tie-rod hole
    baseColor = mix(baseColor, vec3(0.18, 0.19, 0.21), plugMask * 0.72);

    // Spatially varying PBR roughness (oiled plank faces smoother, joints/cones rougher)
    float roughness = clamp(
      mix(0.50, 0.78, texRough)
        + jointMask * 0.20
        + holeMask * 0.18
        + (1.0 - moistureMottle) * 0.08
        - plugMask * 0.34,
      0.24,
      0.97
    );
    float metalness = plugMask * 0.78;
    vec3 F0 = mix(vec3(0.04), baseColor, metalness);

    // Raking tungsten site work lamp
    vec3 fragPos = vec3(uv.x * aspect, uv.y, 0.0);
    vec3 lightPos = vec3(uLightPos.x * aspect, uLightPos.y, 0.175);
    vec3 toLight = lightPos - fragPos;
    float lightDist = length(toLight);
    vec3 L = normalize(toLight);
    vec3 V = normalize(vec3(0.5 * aspect, 0.5, 1.05) - fragPos);
    vec3 H = normalize(L + V);

    float NdotL = max(dot(N, L), 0.0);
    float NdotV = max(dot(N, V), 0.001);
    float NdotH = max(dot(N, H), 0.0);
    float HdotV = max(dot(H, V), 0.0);

    // 6-step heightfield directional self-shadowing
    float microShadow = heightfieldShadow(uv, aspect, hCore, lightPos);

    // Cook-Torrance GGX BRDF
    float D = D_GGX(NdotH, roughness);
    float G = G_Smith(NdotV, NdotL, roughness);
    vec3 F = F_Schlick(HdotV, F0);
    vec3 specular = (D * G * F) / max(4.0 * NdotV * NdotL, 0.001);
    vec3 kD = (vec3(1.0) - F) * (1.0 - metalness);
    vec3 diffuse = kD * baseColor / PI;

    // Warm tungsten inverse-square falloff (color shifts warmer toward rim)
    float radiusFalloff = 1.0 / (0.14 + lightDist * lightDist * mix(4.2, 2.75, uLightActive));
    vec3 lampCore = vec3(1.0, 0.94, 0.84);
    vec3 lampEdge = vec3(1.0, 0.72, 0.44);
    vec3 lampColor = mix(lampCore, lampEdge, smoothstep(0.05, 0.85, lightDist));
    float lampPower = mix(2.35, 3.65, uLightActive);
    vec3 radiance = lampColor * radiusFalloff * lampPower;

    vec3 directLight = (diffuse + specular) * radiance * NdotL * microShadow;

    // Cool architectural skylight hemisphere bounce on unlit areas
    float hemiMix = N.y * 0.5 + 0.5;
    vec3 skyBounce = vec3(0.46, 0.56, 0.72);
    vec3 groundBounce = vec3(0.20, 0.19, 0.17);
    vec3 hemiColor = mix(groundBounce, skyBounce, hemiMix);
    float cavityAo = mix(0.76, 1.08, clamp(hC, 0.0, 1.0));
    vec3 ambient = baseColor * hemiColor * 0.95 * seamAo * cavityAo;

    // Subtle volumetric dust-beam halo around the raking work lamp
    float beamHalo = exp(-lightDist * lightDist * 4.8) * mix(0.075, 0.135, uLightActive);
    vec3 volumetricDust = mix(vec3(1.0, 0.86, 0.66), vec3(1.0, 0.74, 0.48), smoothstep(0.0, 0.5, lightDist)) * beamHalo;

    vec3 color = directLight + ambient + volumetricDust;

    // Expanding safety-orange acoustic impulse ring on knock
    if (uKnockStrength > 0.001) {
      vec2 kd = (uv - uKnockOrigin) * vec2(aspect, 1.0);
      float dist = length(kd);

      if (uReducedMotion > 0.5) {
        if (uKnockAge < 0.9) {
          float staticRing = smoothstep(0.014, 0.0, abs(dist - 0.11));
          float innerGlow = exp(-dist * 10.0) * 0.45;
          float fade = 1.0 - (uKnockAge / 0.9);
          color += vec3(1.4, 0.48, 0.16) * (staticRing * 0.95 + innerGlow) * fade;
        }
      } else if (uKnockAge < 1.9) {
        float r1 = uKnockAge * 0.82;
        float r2 = max(0.0, uKnockAge - 0.09) * 0.62;
        float ring1 = exp(-pow((dist - r1) * 44.0, 2.0));
        float ring2 = exp(-pow((dist - r2) * 32.0, 2.0)) * step(0.09, uKnockAge);
        float centerFlash = exp(-dist * 14.0) * exp(-uKnockAge * 7.5);
        float fade = exp(-uKnockAge * 2.0);
        vec3 pulseColor = mix(vec3(1.45, 0.50, 0.16), vec3(1.15, 0.88, 0.54), 0.22);
        color += pulseColor * (ring1 * 0.85 + ring2 * 0.42 + centerFlash * 0.75) * fade * uKnockStrength;
      }
    }

    // Subtle monolith edge vignette
    vec2 vigUv = uv * 2.0 - 1.0;
    float vignette = 1.0 - smoothstep(0.52, 1.38, length(vigUv * vec2(0.84, 1.05)));
    color *= mix(0.54, 1.0, vignette);

    // ACES filmic tone map + approximate sRGB encode + micro dithering
    color = acesFilm(color);
    color = pow(max(color, vec3(0.0)), vec3(1.0 / 2.2));
    float grain = (hash21(gl_FragCoord.xy) - 0.5) * 0.012;
    color = clamp(color + grain, 0.0, 1.0);

    gl_FragColor = vec4(color, 1.0);
  }
`;

const noopSubscribe = () => () => {};
let cachedWebGLSupport: boolean | null = null;

function getWebGLSnapshot(): boolean {
  if (cachedWebGLSupport === null) {
    cachedWebGLSupport = supportsWebGL();
  }
  return cachedWebGLSupport;
}

export default function ConcreteWallCanvas({
  lightTargetRef,
  knockEvent,
  reducedMotion,
  className = "",
}: ConcreteWallCanvasProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const webglSupported = useSyncExternalStore(
    noopSubscribe,
    getWebGLSnapshot,
    () => true
  );
  const [contextLost, setContextLost] = useState(false);
  const webglReady = webglSupported && !contextLost;

  const knockRef = useRef<{
    u: number;
    v: number;
    startedAt: number;
    strength: number;
  }>({ u: 0.5, v: 0.5, startedAt: -999, strength: 0 });
  const renderOnceRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    if (!knockEvent) return;
    knockRef.current = {
      u: knockEvent.u,
      v: knockEvent.v,
      startedAt: performance.now() * 0.001,
      strength: 1,
    };
    renderOnceRef.current?.();
  }, [knockEvent]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container || !webglReady) return;

    const isMobile = window.matchMedia("(max-width: 767px)").matches;
    const canvas = document.createElement("canvas");
    canvas.className = "block h-full w-full";
    canvas.setAttribute("aria-hidden", "true");
    container.appendChild(canvas);

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        canvas,
        antialias: false,
        alpha: false,
        powerPreference: "high-performance",
      });
    } catch {
      container.removeChild(canvas);
      queueMicrotask(() => setContextLost(true));
      return;
    }

    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, isMobile ? 1.5 : 2));
    // Fragment shader handles ACES Filmic + sRGB encoding directly
    renderer.outputColorSpace = THREE.LinearSRGBColorSpace;

    const scene = new THREE.Scene();
    const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);

    const concreteTextures = createConcreteTextures();
    [concreteTextures.map, concreteTextures.bumpMap, concreteTextures.roughnessMap].forEach(
      (tex) => {
        tex.wrapS = THREE.RepeatWrapping;
        tex.wrapT = THREE.RepeatWrapping;
        tex.needsUpdate = true;
      }
    );

    const uniforms = {
      uResolution: { value: new THREE.Vector2(1200, 680) },
      uLightPos: { value: new THREE.Vector2(0.5, 0.56) },
      uLightActive: { value: 0 },
      uKnockOrigin: { value: new THREE.Vector2(0.5, 0.5) },
      uKnockAge: { value: 10 },
      uKnockStrength: { value: 0 },
      uReducedMotion: { value: reducedMotion ? 1 : 0 },
      uAlbedoMap: { value: concreteTextures.map },
      uBumpMap: { value: concreteTextures.bumpMap },
      uRoughnessMap: { value: concreteTextures.roughnessMap },
    };

    const geometry = new THREE.PlaneGeometry(2, 2);
    const material = new THREE.ShaderMaterial({
      vertexShader: VERTEX_SHADER,
      fragmentShader: FRAGMENT_SHADER,
      uniforms,
      depthTest: false,
      depthWrite: false,
    });
    const quad = new THREE.Mesh(geometry, material);
    scene.add(quad);

    const smoothLight = { x: 0.5, y: 0.56, active: 0 };
    let rafId = 0;
    let isVisible = true;
    let isTabVisible = !document.hidden;
    let disposed = false;
    let lastTime = performance.now() * 0.001;

    const resize = () => {
      if (disposed || !container) return;
      const rect = container.getBoundingClientRect();
      const w = Math.max(1, Math.round(rect.width));
      const h = Math.max(1, Math.round(rect.height));
      renderer.setSize(w, h, false);
      uniforms.uResolution.value.set(w, h);
      renderer.render(scene, camera);
    };

    const renderFrame = (nowSec: number) => {
      const dt = Math.min(0.05, Math.max(0.001, nowSec - lastTime));
      lastTime = nowSec;

      const target = lightTargetRef.current;
      const lerpFactor = reducedMotion ? 1 : 1 - Math.exp(-9 * dt);
      smoothLight.x += (target.x - smoothLight.x) * lerpFactor;
      smoothLight.y += (target.y - smoothLight.y) * lerpFactor;
      const activeTarget = target.active ? 1 : 0;
      smoothLight.active += (activeTarget - smoothLight.active) * lerpFactor;

      uniforms.uLightPos.value.set(smoothLight.x, smoothLight.y);
      uniforms.uLightActive.value = smoothLight.active;
      uniforms.uReducedMotion.value = reducedMotion ? 1 : 0;

      const knock = knockRef.current;
      const knockAge = nowSec - knock.startedAt;
      uniforms.uKnockOrigin.value.set(knock.u, knock.v);
      uniforms.uKnockAge.value = Math.max(0, knockAge);
      uniforms.uKnockStrength.value = knock.strength;

      renderer.render(scene, camera);
      return knockAge;
    };

    let reducedTimer: number | null = null;

    const requestSingleFrame = () => {
      if (disposed) return;
      const age = renderFrame(performance.now() * 0.001);
      if (reducedMotion && knockRef.current.strength > 0 && age < 0.95) {
        if (reducedTimer !== null) window.clearTimeout(reducedTimer);
        reducedTimer = window.setTimeout(() => {
          if (!disposed) {
            uniforms.uKnockAge.value = 10;
            uniforms.uKnockStrength.value = 0;
            knockRef.current.strength = 0;
            renderer.render(scene, camera);
          }
        }, 900);
      }
    };

    renderOnceRef.current = requestSingleFrame;

    const stopLoop = () => {
      if (rafId) {
        cancelAnimationFrame(rafId);
        rafId = 0;
      }
    };

    const tick = (ms: number) => {
      if (disposed || !isVisible || !isTabVisible || reducedMotion) {
        rafId = 0;
        return;
      }
      renderFrame(ms * 0.001);
      rafId = requestAnimationFrame(tick);
    };

    const startLoop = () => {
      if (disposed || reducedMotion || !isVisible || !isTabVisible || rafId) return;
      lastTime = performance.now() * 0.001;
      rafId = requestAnimationFrame(tick);
    };

    const onContextLost = (e: Event) => {
      e.preventDefault();
      stopLoop();
      setContextLost(true);
    };
    canvas.addEventListener("webglcontextlost", onContextLost);

    const resizeObserver = new ResizeObserver(resize);
    resizeObserver.observe(container);
    resize();

    const intersectionObserver = new IntersectionObserver(
      (entries) => {
        isVisible = entries[0]?.isIntersecting ?? true;
        if (isVisible) {
          if (reducedMotion) requestSingleFrame();
          else startLoop();
        } else {
          stopLoop();
        }
      },
      { rootMargin: "200px" }
    );
    intersectionObserver.observe(container);

    const onVisibilityChange = () => {
      isTabVisible = !document.hidden;
      if (isTabVisible && isVisible) {
        if (reducedMotion) requestSingleFrame();
        else startLoop();
      } else {
        stopLoop();
      }
    };
    document.addEventListener("visibilitychange", onVisibilityChange);

    if (reducedMotion) {
      requestSingleFrame();
    } else {
      startLoop();
    }

    return () => {
      disposed = true;
      renderOnceRef.current = null;
      stopLoop();
      if (reducedTimer !== null) window.clearTimeout(reducedTimer);
      resizeObserver.disconnect();
      intersectionObserver.disconnect();
      document.removeEventListener("visibilitychange", onVisibilityChange);
      canvas.removeEventListener("webglcontextlost", onContextLost);

      Object.values(concreteTextures).forEach((tex) => {
        tex.dispose();
      });
      disposeObject3D(scene);
      renderer.dispose();

      if (canvas.parentNode === container) {
        container.removeChild(canvas);
      }
    };
  }, [lightTargetRef, reducedMotion, webglReady]);

  if (!webglReady) {
    return (
      <div
        aria-hidden="true"
        className={`relative h-full w-full overflow-hidden bg-[#2b2e33] ${className}`}
        style={{
          backgroundImage: `
            radial-gradient(circle at 50% 52%, rgba(255, 232, 198, 0.24) 0%, rgba(16, 19, 24, 0.78) 65%),
            repeating-linear-gradient(
              0deg,
              rgba(255, 255, 255, 0.03) 0px,
              rgba(255, 255, 255, 0.03) 96px,
              rgba(0, 0, 0, 0.35) 97px,
              rgba(0, 0, 0, 0.35) 100px
            ),
            repeating-radial-gradient(
              circle at 20% 28%,
              rgba(0, 0, 0, 0.55) 0px,
              rgba(0, 0, 0, 0.55) 5px,
              transparent 6px,
              transparent 100%
            )
          `,
        }}
      />
    );
  }

  return <div ref={containerRef} className={`h-full w-full ${className}`} />;
}
