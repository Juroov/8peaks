"use client";

import { useEffect, useRef, useState, type MutableRefObject } from "react";
import { supportsWebGL } from "@/lib/three/dispose";
import {
  TowerTimelapseScene,
  type TimelapseTelemetry,
} from "./TowerTimelapseScene";

export interface TowerSceneInteractionHandle {
  onLookDragDelta: (
    dxPx: number,
    dyPx: number,
    viewportW: number,
    viewportH: number,
  ) => void;
  onLookDragEnd: () => void;
  triggerClickImpulse: (normX: number, normY: number) => void;
}

export interface TowerTimelapseCanvasProps {
  progressRef: MutableRefObject<number>;
  reducedMotion: boolean;
  syncVersion: number;
  onTelemetry: (data: TimelapseTelemetry) => void;
  onReady?: () => void;
  interactionRef?: MutableRefObject<TowerSceneInteractionHandle | null>;
}

function TimelapseSvgFallback() {
  return (
    <div
      className="relative flex h-full w-full items-end justify-center overflow-hidden bg-obsidian"
      aria-hidden="true"
    >
      <svg
        viewBox="0 0 1440 900"
        className="h-full w-full object-cover"
        preserveAspectRatio="xMidYMid slice"
        role="img"
        aria-label="8Peaks architectural tower silhouette"
      >
        <defs>
          <linearGradient id="fb-sky" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#0c0e12" />
            <stop offset="65%" stopColor="#171d29" />
            <stop offset="100%" stopColor="#262124" />
          </linearGradient>
          <linearGradient id="fb-glass" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#263449" />
            <stop offset="55%" stopColor="#131a25" />
            <stop offset="100%" stopColor="#0e131b" />
          </linearGradient>
        </defs>
        <rect width="1440" height="900" fill="url(#fb-sky)" />
        {/* Horizon grid */}
        <line x1="0" y1="740" x2="1440" y2="740" stroke="#2c333f" strokeWidth="1" />
        {/* Distant context skyline */}
        <g fill="#12161d" stroke="#232a36" strokeWidth="1">
          <rect x="80" y="540" width="130" height="200" />
          <rect x="230" y="480" width="110" height="260" />
          <rect x="370" y="600" width="150" height="140" />
          <rect x="920" y="520" width="140" height="220" />
          <rect x="1090" y="450" width="120" height="290" />
          <rect x="1235" y="570" width="130" height="170" />
        </g>
        {/* Main 8Peaks Tower */}
        <g>
          <rect x="600" y="160" width="240" height="580" fill="url(#fb-glass)" stroke="#c2a36e" strokeWidth="1.5" />
          <rect x="630" y="128" width="180" height="32" fill="#1b212b" stroke="#e8c988" strokeWidth="1" />
          <line x1="720" y1="72" x2="720" y2="128" stroke="#9ba3b0" strokeWidth="2" />
          <circle cx="720" cy="70" r="5" fill="#ff6b2b" />
          {/* Anodized floor lines */}
          {Array.from({ length: 18 }).map((_, i) => (
            <line
              key={i}
              x1="600"
              y1={190 + i * 30}
              x2="840"
              y2={190 + i * 30}
              stroke="#2d3a4f"
              strokeWidth="1"
            />
          ))}
          {/* Warm dusk lit windows */}
          <g fill="#e8c988" opacity="0.65">
            <rect x="618" y="226" width="32" height="14" />
            <rect x="704" y="256" width="44" height="14" />
            <rect x="768" y="316" width="52" height="14" />
            <rect x="646" y="346" width="48" height="14" />
            <rect x="720" y="406" width="56" height="14" />
            <rect x="624" y="466" width="40" height="14" />
            <rect x="752" y="526" width="60" height="14" />
            <rect x="676" y="586" width="50" height="14" />
            <rect x="616" y="646" width="46" height="14" />
          </g>
        </g>
        {/* Safety-orange crane silhouette */}
        <g stroke="#ff6b2b" strokeWidth="3" fill="none">
          <line x1="510" y1="220" x2="510" y2="740" />
          <line x1="430" y1="220" x2="670" y2="220" />
          <line x1="510" y1="168" x2="625" y2="220" strokeWidth="1.5" />
          <line x1="510" y1="168" x2="450" y2="220" strokeWidth="1.5" />
        </g>
        {/* Excavation pit suggestion */}
        <polygon points="520,740 920,740 980,820 460,820" fill="#15181e" stroke="#2c333f" />
      </svg>
    </div>
  );
}

export default function TowerTimelapseCanvas({
  progressRef,
  reducedMotion,
  syncVersion,
  onTelemetry,
  onReady,
  interactionRef,
}: TowerTimelapseCanvasProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const sceneRef = useRef<TowerTimelapseScene | null>(null);
  const onTelemetryRef = useRef(onTelemetry);
  const onReadyRef = useRef(onReady);
  const reducedMotionRef = useRef(reducedMotion);
  const [fallbackActive, setFallbackActive] = useState(false);

  useEffect(() => {
    onTelemetryRef.current = onTelemetry;
  }, [onTelemetry]);

  useEffect(() => {
    onReadyRef.current = onReady;
  }, [onReady]);

  useEffect(() => {
    reducedMotionRef.current = reducedMotion;
    sceneRef.current?.setReducedMotion(reducedMotion);
  }, [reducedMotion]);

  // Sync latest scroll progress on mount & whenever parent bumps syncVersion (e.g., stepper clicks / reduced motion)
  useEffect(() => {
    sceneRef.current?.setTargetProgress(progressRef.current);
  }, [progressRef, syncVersion]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    if (!supportsWebGL()) {
      const raf = requestAnimationFrame(() => setFallbackActive(true));
      return () => cancelAnimationFrame(raf);
    }

    // Create canvas imperatively so React 19 StrictMode double-mount never reuses a disposed canvas
    const canvas = document.createElement("canvas");
    canvas.setAttribute("aria-hidden", "true");
    canvas.className = "block h-full w-full";
    container.appendChild(canvas);

    let scene: TowerTimelapseScene | null = null;
    try {
      scene = new TowerTimelapseScene({
        canvas,
        container,
        reducedMotion: reducedMotionRef.current,
        initialProgress: progressRef.current,
        getProgress: () => progressRef.current,
        onTelemetry: (data) => onTelemetryRef.current(data),
        onReady: () => onReadyRef.current?.(),
        onContextLost: () => setFallbackActive(true),
      });
      sceneRef.current = scene;
      if (interactionRef) {
        interactionRef.current = {
          onLookDragDelta: (dx, dy, vw, vh) =>
            scene?.onLookDragDelta(dx, dy, vw, vh),
          onLookDragEnd: () => scene?.onLookDragEnd(),
          triggerClickImpulse: (nx, ny) => scene?.triggerClickImpulse(nx, ny),
        };
      }
    } catch {
      canvas.remove();
      const raf = requestAnimationFrame(() => setFallbackActive(true));
      return () => cancelAnimationFrame(raf);
    }

    return () => {
      if (interactionRef) {
        interactionRef.current = null;
      }
      scene?.dispose();
      sceneRef.current = null;
      canvas.remove();
    };
  }, [progressRef, interactionRef]);

  if (fallbackActive) {
    return <TimelapseSvgFallback />;
  }

  return <div ref={containerRef} className="relative h-full w-full bg-obsidian" />;
}
