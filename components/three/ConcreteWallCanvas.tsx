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

  // Subtle meandering micro-hairline concrete shrinkage cracks
  float shrinkageCracks(vec2 p) {
    // Domain-warp coordinates for organic branching fissures
    vec2 warp = vec2(
      fbm3(p * 3.1 + vec2(2.4, 8.1)),
      fbm3(p * 3.1 + vec2(11.3, 4.7))
    );
    vec2 q = p * 2.2 + (warp - 0.5) * 0.85;
    float ridge1 = 1.0 - abs(noise2(q * 2.3) * 2.0 - 1.0);
    float line1 = smoothstep(0.968, 0.996, ridge1);
    // Gate cracks into sparse localized zones so slab stays structurally authentic
    float mask1 = smoothstep(0.62, 0.82, noise2(p * 1.45 + vec2(5.2, 1.9)));

    float ridge2 = 1.0 - abs(noise2(q * 4.8 + vec2(9.1, 3.3)) * 2.0 - 1.0);
    float line2 = smoothstep(0.976, 0.997, ridge2);
    float mask2 = smoothstep(0.70, 0.88, noise2(p * 2.4 + vec2(14.7, 6.4)));

    return clamp(line1 * mask1 + line2 * mask2 * 0.7, 0.0, 1.0);
  }

  // Fast analytical height evaluation used by POM & 12-step shadow marching
  float boardHeightFast(vec2 uv, float aspect) {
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
    float panelOffset = (idSeed - 0.5) * 0.17;
    float plankBow = sin(fy * PI) * 0.036;

    float hJoint = smoothstep(0.0, 0.044, min(fy, 1.0 - fy));
    float vJoint = smoothstep(0.0, 0.019, min(fx, 1.0 - fx));
    float jointMask = 1.0 - (hJoint * mix(0.56, 1.0, vJoint));

    vec2 tieUv = vec2(fract((p.x + 0.16) * 2.0) - 0.5, fract(p.y * 3.5) - 0.5);
    tieUv.x /= 2.0;
    tieUv.y /= 3.5;
    float coneDip = 1.0 - smoothstep(0.009, 0.026, length(tieUv));

    return clamp(0.58 + panelOffset + plankBow - jointMask * 0.40 - coneDip * 0.54, 0.0, 1.0);
  }

  // 8-step Parallax Occlusion Mapping (POM) with linear intersection interpolation
  vec2 parallaxOcclusionMap(vec2 uv, float aspect, vec3 viewDirTangent, out float pomHeight) {
    if (uReducedMotion > 0.5) {
      pomHeight = boardHeightFast(uv, aspect);
      return uv;
    }

    const float numLayers = 8.0;
    float layerDepth = 1.0 / numLayers;
    // Scale parallax depth subtly in aspect-corrected space
    float heightScale = 0.022;
    vec2 pOffset = (viewDirTangent.xy / max(viewDirTangent.z, 0.35)) * heightScale;
    pOffset.x /= aspect;
    vec2 deltaUv = pOffset / numLayers;

    vec2 currentUv = uv;
    float currentLayerDepth = 0.0;
    float currentDepth = 1.0 - boardHeightFast(currentUv, aspect);

    for (int i = 0; i < 8; i++) {
      if (currentLayerDepth >= currentDepth) break;
      currentUv -= deltaUv;
      currentDepth = 1.0 - boardHeightFast(currentUv, aspect);
      currentLayerDepth += layerDepth;
    }

    vec2 prevUv = currentUv + deltaUv;
    float afterDepth = currentDepth - currentLayerDepth;
    float beforeDepth = (1.0 - boardHeightFast(prevUv, aspect)) - currentLayerDepth + layerDepth;
    float denom = afterDepth - beforeDepth;
    float weight = abs(denom) > 0.0001 ? clamp(afterDepth / denom, 0.0, 1.0) : 0.0;

    vec2 finalUv = clamp(mix(currentUv, prevUv, weight), vec2(0.001), vec2(0.999));
    pomHeight = boardHeightFast(finalUv, aspect);
    return finalUv;
  }

  // Full board-formed concrete relief with cracks, wood grain, knots, tie-rods & knock ripple
  float boardHeightCore(
    vec2 uv,
    vec2 screenUv,
    float aspect,
    out float seamAo,
    out float holeMask,
    out float plugMask,
    out float jointMask,
    out float crackMask,
    out float plankTint,
    out float grainVal
  ) {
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
    plankTint = idSeed;

    float panelOffset = (idSeed - 0.5) * 0.17;
    float plankBow = sin(fy * PI) * 0.036;

    float hDist = min(fy, 1.0 - fy);
    float vDist = min(fx, 1.0 - fx);
    float hJoint = smoothstep(0.0, 0.044, hDist);
    float vJoint = smoothstep(0.0, 0.019, vDist);
    float jointProfile = hJoint * mix(0.56, 1.0, vJoint);
    jointMask = 1.0 - jointProfile;

    // Multi-octave FBM timber-grain transfer from Douglas fir planks
    vec2 grainCoord = vec2(p.x * 2.1 + idSeed * 19.0, rowY * 4.8 + idSeed * 3.0);
    float warp = fbm3(grainCoord);
    float cathedral = sin((fy * 12.5 + warp * 2.8 + idSeed * 6.28) * 2.0) * 0.5 + 0.5;
    float fineFibers = fbm3(vec2(p.x * 16.0 + idSeed * 7.0, rowY * 32.0));
    grainVal = mix(cathedral, fineFibers, 0.38);
    float timberGrain = (grainVal - 0.5) * 0.075;

    // Wood knot impression
    vec2 knotPos = vec2(fract(idSeed * 7.3) * 0.72 + 0.14, fract(idSeed * 13.1) * 0.5 + 0.25);
    vec2 knotD = vec2((fx - knotPos.x) * 1.1, (fy - knotPos.y) * 2.6);
    float knotR = length(knotD);
    float knot = exp(-knotR * knotR * 46.0) * step(0.45, idSeed);
    timberGrain -= knot * 0.04;

    // Recessed conical formwork tie-rod dimples
    vec2 tieUv = vec2(fract((p.x + 0.16) * 2.0) - 0.5, fract(p.y * 3.5) - 0.5);
    tieUv.x /= 2.0;
    tieUv.y /= 3.5;
    float tieDist = length(tieUv);
    float coneOuter = 0.026;
    float coneInner = 0.009;
    float coneDip = 1.0 - smoothstep(coneInner, coneOuter, tieDist);
    float coneRim = smoothstep(coneOuter + 0.007, coneOuter, tieDist) * smoothstep(coneInner, coneOuter, tieDist);
    holeMask = coneDip;
    plugMask = 1.0 - smoothstep(0.0038, 0.0062, tieDist);

    // Fine aggregate pinholes / bugholes
    float pitNoise = noise2(p * 68.0 + vec2(4.2, 9.7));
    float pitCluster = noise2(p * 11.0);
    float bugholes = smoothstep(0.84, 0.96, pitNoise * (0.72 + 0.45 * pitCluster)) * (1.0 - holeMask);

    // Hairline concrete shrinkage cracks
    crackMask = shrinkageCracks(p) * (1.0 - holeMask) * (1.0 - plugMask);

    // Acoustic impulse wave on knock (sampled in screen UV so ring stays circular)
    float ripple = 0.0;
    if (uKnockStrength > 0.001 && uKnockAge < 2.2 && uReducedMotion < 0.5) {
      vec2 kd = (screenUv - uKnockOrigin) * vec2(aspect, 1.0);
      float dist = length(kd);
      float radius = uKnockAge * 0.85;
      float band = exp(-pow((dist - radius) * 18.0, 2.0));
      float wave = sin((dist - radius) * 92.0);
      float fade = exp(-uKnockAge * 2.1);
      ripple = band * wave * 0.075 * fade * uKnockStrength;
    }

    seamAo = mix(0.32, 1.0, jointProfile)
           * mix(1.0, 0.22, coneDip)
           * (1.0 - bugholes * 0.28)
           * (1.0 - crackMask * 0.46);

    return clamp(
      0.58 + panelOffset + plankBow + timberGrain
        - jointMask * 0.40
        - coneDip * 0.54
        + coneRim * 0.028
        - bugholes * 0.068
        - crackMask * 0.095
        + ripple,
      0.0,
      1.0
    );
  }

  float boardHeightFull(vec2 uv, vec2 screenUv, float aspect, vec2 texUv) {
    float sAo, hM, pM, jM, cM, pT, gV;
    float core = boardHeightCore(uv, screenUv, aspect, sAo, hM, pM, jM, cM, pT, gV);
    float texBump = texture2D(uBumpMap, texUv).r;
    return core + (texBump - 0.5) * 0.135;
  }

  // 12-step soft-penumbra heightfield shadow ray-march toward the site work lamp
  float heightfieldShadow(vec2 uv, float aspect, float baseH, vec3 lightPos) {
    vec2 fragXY = vec2(uv.x * aspect, uv.y);
    vec2 toLightXY = lightPos.xy - fragXY;
    float xyLen = length(toLightXY);
    if (xyLen < 0.001) return 1.0;

    vec2 dirXY = toLightXY / xyLen;
    float slopeZ = lightPos.z / max(xyLen, 0.075);
    float heightScale = 0.062;
    float startZ = baseH * heightScale;
    float maxDist = min(xyLen, 0.145);

    float shadowAccum = 0.0;
    float minVis = 1.0;
    for (int i = 1; i <= 12; i++) {
      float t = float(i) / 12.0;
      float marchDist = maxDist * (t * t * 0.70 + t * 0.30);
      vec2 sampleXY = fragXY + dirXY * marchDist;
      vec2 sampleUv = vec2(sampleXY.x / aspect, sampleXY.y);
      float sampleH = boardHeightFast(sampleUv, aspect) * heightScale;
      float rayZ = startZ + marchDist * slopeZ;
      float occ = sampleH - rayZ;
      float penumbra = 0.0014 + marchDist * 0.12;
      float stepVis = 1.0 - smoothstep(0.0, penumbra, occ);
      minVis = min(minVis, stepVis);
      // Soft penumbra weighting: closer occluders cast crisper shadows
      shadowAccum += (1.0 - stepVis) * (1.0 - t * 0.52);
    }

    float softShadow = clamp(1.0 - shadowAccum * 0.32, 0.0, 1.0);
    float combined = mix(minVis, softShadow, 0.40);
    return mix(0.16, 1.0, combined);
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

  // Blender 4 / AgX-inspired highlight rolloff (natural highlight desaturation)
  vec3 agxDefaultContrastApprox(vec3 x) {
    vec3 x2 = x * x;
    vec3 x4 = x2 * x2;
    return + 15.5 * x4 * x2
           - 40.14 * x4 * x
           + 31.96 * x4
           - 6.868 * x2 * x
           + 0.4298 * x2
           + 0.1191 * x
           - 0.00232;
  }

  vec3 applyAgX(vec3 color) {
    const mat3 agxInset = mat3(
      0.84247906, 0.04232824, 0.04237565,
      0.07843360, 0.87846864, 0.07843360,
      0.07922375, 0.07916613, 0.87914297
    );
    const mat3 agxOutset = mat3(
      1.19687900, -0.05289685, -0.05297163,
      -0.09802088, 1.15190313, -0.09804345,
      -0.09902974, -0.09896118, 1.15107368
    );
    const float minEv = -12.47393;
    const float maxEv = 4.026069;

    vec3 c = max(color, vec3(1e-6));
    c = agxInset * c;
    c = clamp(log2(max(c, vec3(1e-6))), minEv, maxEv);
    c = (c - minEv) / (maxEv - minEv);
    c = agxDefaultContrastApprox(c);
    // Subtle architectural contrast punch
    c = pow(max(c, vec3(0.0)), vec3(1.12));
    c = max(agxOutset * c, vec3(0.0));
    return clamp(c, 0.0, 1.0);
  }

  void main() {
    float aspect = uResolution.x / max(uResolution.y, 1.0);
    vec2 fragXY = vec2(vUv.x * aspect, vUv.y);

    // Subtle cursor-linked camera parallax for live 3D POM depth sweep
    vec2 camShift = (uLightPos - vec2(0.5)) * vec2(0.24 * aspect, 0.24) * uLightActive;
    vec3 eyePos = vec3(0.5 * aspect + camShift.x, 0.5 + camShift.y, 1.08);
    vec3 viewDir = normalize(eyePos - vec3(fragXY, 0.0));

    // 8-step Parallax Occlusion Mapping offsets UVs into true recessed depth
    float pomHeight;
    vec2 uv = parallaxOcclusionMap(vUv, aspect, viewDir, pomHeight);
    vec2 texUv = uv * vec2(1.75 * aspect, 1.75);

    float seamAo, holeMask, plugMask, jointMask, crackMask, plankTint, grainVal;
    float hCore = boardHeightCore(uv, vUv, aspect, seamAo, holeMask, plugMask, jointMask, crackMask, plankTint, grainVal);
    float texBump = texture2D(uBumpMap, texUv).r;
    float hC = hCore + (texBump - 0.5) * 0.135;

    // Aspect-compensated central differences for sharp tangent-space normals
    vec2 eps = vec2(1.3 / max(uResolution.x, 1.0), 1.3 / max(uResolution.y, 1.0));
    float hR = boardHeightFull(uv + vec2(eps.x, 0.0), vUv + vec2(eps.x, 0.0), aspect, (uv + vec2(eps.x, 0.0)) * vec2(1.75 * aspect, 1.75));
    float hL = boardHeightFull(uv - vec2(eps.x, 0.0), vUv - vec2(eps.x, 0.0), aspect, (uv - vec2(eps.x, 0.0)) * vec2(1.75 * aspect, 1.75));
    float hU = boardHeightFull(uv + vec2(0.0, eps.y), vUv + vec2(0.0, eps.y), aspect, (uv + vec2(0.0, eps.y)) * vec2(1.75 * aspect, 1.75));
    float hD = boardHeightFull(uv - vec2(0.0, eps.y), vUv - vec2(0.0, eps.y), aspect, (uv - vec2(0.0, eps.y)) * vec2(1.75 * aspect, 1.75));

    float normalStrength = 3.65;
    vec3 N = normalize(vec3(
      (hL - hR) * normalStrength,
      (hD - hU) * normalStrength,
      1.0
    ));

    // Tactile micro-aggregate normal perturbation + exposed quartz/mica crystal facet sparkle
    vec2 crystalCell = floor(vec2(uv.x * aspect, uv.y) * 190.0);
    float crystalSeed = hash21(crystalCell);
    float crystalGlint = step(0.958, crystalSeed) * (1.0 - holeMask) * (1.0 - jointMask);
    float microX = noise2(vec2(uv.x * aspect, uv.y) * 145.0) - 0.5;
    float microY = noise2(vec2(uv.x * aspect, uv.y) * 145.0 + vec2(37.2, 19.4)) - 0.5;
    vec2 crystalTilt = (vec2(hash21(crystalCell + 4.1), hash21(crystalCell + 9.3)) - 0.5) * crystalGlint * 0.65;
    N = normalize(N + vec3(microX, microY, 0.0) * 0.14 + vec3(crystalTilt, 0.0));

    // Concrete base albedo with curing moisture mottling, efflorescence & hairline cracks
    vec3 texAlbedo = texture2D(uAlbedoMap, texUv).rgb;
    float texRough = texture2D(uRoughnessMap, texUv).r;
    float moistureMottle = fbm4(vec2(uv.x * aspect * 2.3, uv.y * 2.3) + vec2(3.1, 7.4));
    float efflorescence = smoothstep(0.66, 0.90, fbm3(vec2(uv.x * aspect * 4.2, uv.y * 3.8))) * (0.35 + jointMask * 0.65);

    vec3 coolCast = vec3(0.11, 0.118, 0.13);
    vec3 warmCast = vec3(0.175, 0.168, 0.158);
    vec3 baseColor = mix(coolCast, warmCast, plankTint) * (0.68 + texAlbedo * 0.54);
    baseColor *= mix(0.78, 1.14, moistureMottle);
    baseColor += vec3(0.056, 0.054, 0.050) * efflorescence * (1.0 - holeMask);
    baseColor *= mix(0.90, 1.07, grainVal);
    baseColor = mix(baseColor, vec3(0.042, 0.045, 0.051), jointMask * 0.58);
    baseColor = mix(baseColor, vec3(0.032, 0.034, 0.040), crackMask * 0.68);
    baseColor = mix(baseColor, vec3(0.028, 0.030, 0.036), holeMask * 0.86);
    baseColor = mix(baseColor, vec3(0.19, 0.20, 0.22), plugMask * 0.74);

    // Spatially varying PBR roughness (crystalline quartz flecks catch razor-sharp specular glints)
    float roughness = clamp(
      mix(0.48, 0.78, texRough)
        + jointMask * 0.20
        + crackMask * 0.22
        + holeMask * 0.18
        + (1.0 - moistureMottle) * 0.08
        - plugMask * 0.36
        - crystalGlint * 0.34,
      0.16,
      0.97
    );
    float metalness = plugMask * 0.80;
    vec3 F0 = mix(vec3(0.04), baseColor, metalness);

    // Raking tungsten site work lamp
    vec3 lightPos = vec3(uLightPos.x * aspect, uLightPos.y, 0.175);
    vec3 worldPos = vec3(uv.x * aspect, uv.y, 0.0);
    vec3 toLight = lightPos - worldPos;
    float lightDist = length(toLight);
    vec3 L = normalize(toLight);
    vec3 H = normalize(L + viewDir);

    float NdotL = max(dot(N, L), 0.0);
    float NdotV = max(dot(N, viewDir), 0.001);
    float NdotH = max(dot(N, H), 0.0);
    float HdotV = max(dot(H, viewDir), 0.0);

    // 12-step soft-penumbra heightfield directional self-shadowing
    float microShadow = heightfieldShadow(uv, aspect, pomHeight, lightPos);

    // Cook-Torrance GGX BRDF
    float D = D_GGX(NdotH, roughness);
    float G = G_Smith(NdotV, NdotL, roughness);
    vec3 F = F_Schlick(HdotV, F0);
    vec3 specular = (D * G * F) / max(4.0 * NdotV * NdotL, 0.001);
    vec3 kD = (vec3(1.0) - F) * (1.0 - metalness);
    vec3 diffuse = kD * baseColor / PI;

    // Realistic halogen work-lamp beam with reflector hotspot & warm-to-amber falloff
    float radiusFalloff = 1.0 / (0.11 + lightDist * lightDist * mix(4.6, 2.85, uLightActive));
    float beamCone = 1.0 - smoothstep(0.08, 1.35, lightDist);
    vec3 lampCore = vec3(1.0, 0.96, 0.88);
    vec3 lampMid = vec3(1.0, 0.78, 0.50);
    vec3 lampEdge = vec3(0.95, 0.54, 0.28);
    vec3 lampColor = mix(lampCore, lampMid, smoothstep(0.04, 0.42, lightDist));
    lampColor = mix(lampColor, lampEdge, smoothstep(0.40, 0.95, lightDist));
    float lampPower = mix(2.95, 4.85, uLightActive) * mix(0.62, 1.0, beamCone);
    vec3 radiance = lampColor * radiusFalloff * lampPower;

    vec3 directLight = (diffuse + specular) * radiance * NdotL * microShadow;

    // Subtle warm subsurface-like wrap scatter hotspot near oiled concrete core
    float wrapDiff = pow(clamp((dot(N, L) + 0.45) / 1.45, 0.0, 1.0), 3.0);
    float sssHotspot = exp(-lightDist * lightDist * 10.5) * mix(0.18, 0.34, uLightActive);
    vec3 subsurface = vec3(1.0, 0.68, 0.42) * baseColor * wrapDiff * sssHotspot * mix(0.45, 1.0, microShadow);

    // Cool architectural skylight hemisphere bounce on unlit shadow valleys
    float hemiMix = N.y * 0.5 + 0.5;
    vec3 skyBounce = vec3(0.42, 0.56, 0.78);
    vec3 groundBounce = vec3(0.14, 0.13, 0.12);
    vec3 hemiColor = mix(groundBounce, skyBounce, hemiMix);
    float cavityAo = mix(0.68, 1.08, clamp(hC, 0.0, 1.0));
    vec3 ambient = baseColor * hemiColor * 0.96 * seamAo * cavityAo;

    // Soft volumetric dust halo + delicate horizontal anamorphic halogen streak
    float beamHalo = exp(-lightDist * lightDist * 5.2) * mix(0.068, 0.135, uLightActive);
    vec3 volumetricDust = mix(vec3(1.0, 0.88, 0.70), vec3(1.0, 0.68, 0.38), smoothstep(0.0, 0.55, lightDist)) * beamHalo;

    vec2 lensD = fragXY - lightPos.xy;
    float streakCore = exp(-abs(lensD.y) * 64.0) * exp(-abs(lensD.x) * 3.4);
    float streakWide = exp(-abs(lensD.y) * 24.0) * exp(-abs(lensD.x) * 2.0);
    float streakMask = mix(0.032, 0.095, uLightActive);
    vec3 anamorphicStreak = mix(vec3(1.0, 0.84, 0.58), vec3(0.72, 0.86, 1.0), smoothstep(0.18, 0.72, abs(lensD.x)))
                          * (streakCore * 0.74 + streakWide * 0.26) * streakMask;

    vec3 color = directLight + subsurface + ambient + volumetricDust + anamorphicStreak;

    // Expanding tactile acoustic impulse wave & specular edge catch on knock
    if (uKnockStrength > 0.001) {
      vec2 kd = (vUv - uKnockOrigin) * vec2(aspect, 1.0);
      float dist = length(kd);

      if (uReducedMotion > 0.5) {
        if (uKnockAge < 0.9) {
          float staticRing = smoothstep(0.014, 0.0, abs(dist - 0.11));
          float innerGlow = exp(-dist * 10.0) * 0.55;
          float fade = 1.0 - (uKnockAge / 0.9);
          color += vec3(1.9, 0.58, 0.18) * (staticRing * 1.0 + innerGlow) * fade;
        }
      } else if (uKnockAge < 2.2) {
        // Dual-mode elastic acoustics: fast P-wave compression lead + dispersive Rayleigh shear-wave train
        float rP = uKnockAge * 1.28;
        float r1 = uKnockAge * 0.82;
        float r2 = max(0.0, uKnockAge - 0.09) * 0.61;
        float pWave = exp(-pow((dist - rP) * 58.0, 2.0)) * exp(-uKnockAge * 3.1);
        float ring1 = exp(-pow((dist - r1) * 46.0, 2.0));
        float trough = exp(-pow((dist - (r1 - 0.025)) * 36.0, 2.0));
        float ring2 = exp(-pow((dist - r2) * 32.0, 2.0)) * step(0.09, uKnockAge);
        float rayleighTrain = sin((dist - r1) * 115.0) * exp(-abs(dist - r1) * 18.0) * 0.24;
        float centerFlash = exp(-dist * 13.0) * exp(-uKnockAge * 7.2);
        float fade = exp(-uKnockAge * 1.85);
        // Subtle grazing relief glint traveling along concrete ridges
        float ridgeGlint = (1.0 - clamp(N.z, 0.0, 1.0)) * 2.4;
        vec3 pulseColor = mix(vec3(2.2, 0.64, 0.18), vec3(1.5, 1.05, 0.62), 0.28);
        color *= (1.0 - trough * 0.22 * fade * uKnockStrength);
        color += pulseColor * (pWave * 0.36 + ring1 * (0.9 + ridgeGlint * 0.55) + max(0.0, rayleighTrain) + ring2 * 0.42 + centerFlash * 0.92) * fade * uKnockStrength;
      }
    }

    // Seamless edge dissolve into obsidian #0c0e12 ground (top, bottom, and gentle sides)
    vec2 vigUv = vUv * 2.0 - 1.0;
    float sideVig = 1.0 - smoothstep(0.56, 1.38, length(vigUv * vec2(0.84, 1.02)));
    color *= mix(0.46, 1.0, sideVig);

    // AgX-inspired highlight rolloff + approximate sRGB encode + micro dithering
    color = applyAgX(color);
    color = pow(max(color, vec3(0.0)), vec3(1.0 / 2.2));
    // Soft true-alpha CSS maskImage on parent handles seamless blending over ScrollContinuum
    float grain = (hash21(gl_FragCoord.xy) - 0.5) * 0.011;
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
    // Fragment shader handles AgX-inspired rolloff + sRGB encoding directly
    renderer.outputColorSpace = THREE.LinearSRGBColorSpace;

    const scene = new THREE.Scene();
    const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);

    const concreteTextures = createConcreteTextures();
    Object.values(concreteTextures).forEach((tex) => {
      tex.wrapS = THREE.RepeatWrapping;
      tex.wrapT = THREE.RepeatWrapping;
      tex.needsUpdate = true;
    });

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
