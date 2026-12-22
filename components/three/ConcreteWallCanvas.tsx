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

  // Board-formed concrete analytical relief heightfield
  float boardHeight(vec2 uv, out float seamAo, out float holeMask, out float plankTint) {
    float aspect = uResolution.x / max(uResolution.y, 1.0);
    vec2 p = vec2(uv.x * aspect, uv.y);

    // 7 horizontal Douglas fir formwork planks stacked vertically
    float plankRows = 7.0;
    float rowY = p.y * plankRows;
    float rowId = floor(rowY);
    float fy = fract(rowY);

    // Staggered vertical panel seams every ~0.78 aspect units
    float stagger = mod(rowId, 2.0) * 0.42;
    float colX = (p.x + stagger) * 1.15;
    float colId = floor(colX);
    float fx = fract(colX);

    float idSeed = hash21(vec2(rowId * 1.37, colId * 2.91));
    plankTint = idSeed;

    // Slight proud/recessed lip variation per poured formwork panel
    float panelOffset = (idSeed - 0.5) * 0.14;

    // Crisp horizontal & vertical chamfered formwork joints
    float hDist = min(fy, 1.0 - fy);
    float vDist = min(fx, 1.0 - fx);
    float hJoint = smoothstep(0.0, 0.042, hDist);
    float vJoint = smoothstep(0.0, 0.018, vDist);
    float jointProfile = hJoint * mix(0.62, 1.0, vJoint);

    // Faint timber grain running horizontally inside each plank
    float grainWave = noise2(vec2(p.x * 2.4 + idSeed * 17.0, rowY * 7.2)) * 0.65
                    + noise2(vec2(p.x * 7.5 + idSeed * 5.0, rowY * 18.0)) * 0.35;
    float rings = sin((fy * 11.0 + grainWave * 2.1 + idSeed * 6.0) * 3.14159) * 0.5 + 0.5;
    float timberGrain = (rings - 0.5) * 0.065;

    // Recessed conical formwork tie-rod dimples on architectural grid
    vec2 tieUv = vec2(fract((p.x + 0.15) * 2.0) - 0.5, fract(p.y * 3.5) - 0.5);
    tieUv.x /= 2.0;
    tieUv.y /= 3.5;
    float tieDist = length(tieUv);
    float coneOuter = 0.024;
    float coneInner = 0.010;
    float coneDip = 1.0 - smoothstep(coneInner, coneOuter, tieDist);
    float coneRing = smoothstep(coneOuter + 0.008, coneOuter, tieDist) * smoothstep(coneInner, coneOuter, tieDist);
    holeMask = coneDip;

    // Combine offscreen canvas bump map for organic aggregate pitting
    float texBump = texture2D(uBumpMap, uv * vec2(1.8 * aspect, 1.8)).r;

    // Acoustic impulse surface ripple when knocked
    float ripple = 0.0;
    if (uKnockStrength > 0.001 && uKnockAge < 2.2 && uReducedMotion < 0.5) {
      vec2 kd = (uv - uKnockOrigin) * vec2(aspect, 1.0);
      float dist = length(kd);
      float radius = uKnockAge * 0.85;
      float band = exp(-pow((dist - radius) * 18.0, 2.0));
      float wave = sin((dist - radius) * 90.0);
      float fade = exp(-uKnockAge * 2.1);
      ripple = band * wave * 0.08 * fade * uKnockStrength;
    }

    seamAo = mix(0.46, 1.0, jointProfile) * mix(1.0, 0.32, coneDip);

    return 0.5 + panelOffset + timberGrain
      - (1.0 - jointProfile) * 0.32
      - coneDip * 0.42
      + coneRing * 0.03
      + (texBump - 0.5) * 0.14
      + ripple;
  }

  void main() {
    vec2 uv = vUv;
    float aspect = uResolution.x / max(uResolution.y, 1.0);

    float seamAo;
    float holeMask;
    float plankTint;
    float hC = boardHeight(uv, seamAo, holeMask, plankTint);

    // Aspect-compensated central differences for sharp raking normals
    vec2 eps = vec2(1.5 / max(uResolution.x, 1.0), 1.5 / max(uResolution.y, 1.0));
    float dummyAo, dummyHole, dummyTint;
    float hR = boardHeight(uv + vec2(eps.x, 0.0), dummyAo, dummyHole, dummyTint);
    float hL = boardHeight(uv - vec2(eps.x, 0.0), dummyAo, dummyHole, dummyTint);
    float hU = boardHeight(uv + vec2(0.0, eps.y), dummyAo, dummyHole, dummyTint);
    float hD = boardHeight(uv - vec2(0.0, eps.y), dummyAo, dummyHole, dummyTint);

    float normalStrength = 2.65;
    vec3 normal = normalize(vec3(
      (hL - hR) * normalStrength,
      (hD - hU) * normalStrength,
      1.0
    ));

    // Concrete base albedo blended with procedural canvas texture
    vec3 texAlbedo = texture2D(uAlbedoMap, uv * vec2(1.8 * aspect, 1.8)).rgb;
    float texRough = texture2D(uRoughnessMap, uv * vec2(1.8 * aspect, 1.8)).r;
    vec3 coolCast = vec3(0.24, 0.25, 0.265);
    vec3 warmCast = vec3(0.32, 0.315, 0.305);
    vec3 baseColor = mix(coolCast, warmCast, plankTint) * (0.72 + texAlbedo * 0.56);
    baseColor = mix(baseColor, vec3(0.11, 0.115, 0.125), holeMask * 0.8);

    // Raking work lamp lighting
    vec3 fragPos = vec3(uv.x * aspect, uv.y, 0.0);
    vec3 lightPos = vec3(uLightPos.x * aspect, uLightPos.y, 0.22);
    vec3 toLight = lightPos - fragPos;
    float lightDist = length(toLight);
    vec3 L = normalize(toLight);
    vec3 V = normalize(vec3(0.5 * aspect, 0.5, 0.9) - fragPos);
    vec3 H = normalize(L + V);

    float atten = 1.0 / (1.0 + lightDist * lightDist * (2.6 - uLightActive * 0.85));
    float diff = max(dot(normal, L), 0.0);
    float specPower = mix(22.0, 56.0, 1.0 - texRough);
    float spec = pow(max(dot(normal, H), 0.0), specPower) * mix(0.18, 0.42, 1.0 - texRough);

    // Secondary cool architectural skylight fill so reliefs stay sculptural everywhere
    vec3 fillDir = normalize(vec3(-0.35, 0.85, 0.45));
    float fillDiff = max(dot(normal, fillDir), 0.0);

    vec3 ambient = baseColor * (0.34 + 0.18 * fillDiff) * vec3(0.92, 0.96, 1.04);
    vec3 workLampColor = mix(vec3(1.0, 0.90, 0.76), vec3(1.0, 0.94, 0.86), 0.5);
    float lampPower = mix(1.05, 1.72, uLightActive);
    vec3 lit = ambient + (baseColor * diff * 1.45 + vec3(spec) * 0.65) * workLampColor * atten * lampPower;

    float cavityAo = mix(0.84, 1.06, clamp(hC, 0.0, 1.0));
    lit *= seamAo * cavityAo;

    // Expanding safety-orange acoustic impulse ring on knock
    if (uKnockStrength > 0.001) {
      vec2 kd = (uv - uKnockOrigin) * vec2(aspect, 1.0);
      float dist = length(kd);

      if (uReducedMotion > 0.5) {
        if (uKnockAge < 0.9) {
          float staticRing = smoothstep(0.014, 0.0, abs(dist - 0.11));
          float innerGlow = exp(-dist * 10.0) * 0.35;
          float fade = 1.0 - (uKnockAge / 0.9);
          lit += vec3(1.0, 0.42, 0.17) * (staticRing * 0.9 + innerGlow) * fade;
        }
      } else if (uKnockAge < 1.9) {
        float r1 = uKnockAge * 0.82;
        float r2 = max(0.0, uKnockAge - 0.09) * 0.62;
        float ring1 = exp(-pow((dist - r1) * 44.0, 2.0));
        float ring2 = exp(-pow((dist - r2) * 32.0, 2.0)) * step(0.09, uKnockAge);
        float centerFlash = exp(-dist * 14.0) * exp(-uKnockAge * 7.5);
        float fade = exp(-uKnockAge * 2.0);
        vec3 pulseColor = mix(vec3(1.0, 0.42, 0.17), vec3(0.95, 0.82, 0.56), 0.25);
        lit += pulseColor * (ring1 * 0.72 + ring2 * 0.38 + centerFlash * 0.65) * fade * uKnockStrength;
      }
    }

    // Subtle edge vignette grounding the monolith
    vec2 vigUv = uv * 2.0 - 1.0;
    float vignette = 1.0 - smoothstep(0.55, 1.38, length(vigUv * vec2(0.85, 1.05)));
    lit *= mix(0.62, 1.0, vignette);

    // Subtle film dithering against dark gradient banding
    float grain = (hash21(gl_FragCoord.xy) - 0.5) * 0.014;
    lit = clamp(lit + grain, 0.0, 1.0);

    gl_FragColor = vec4(lit, 1.0);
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
    renderer.outputColorSpace = THREE.SRGBColorSpace;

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

      concreteTextures.map.dispose();
      concreteTextures.bumpMap.dispose();
      concreteTextures.roughnessMap.dispose();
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
