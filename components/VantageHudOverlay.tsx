"use client";

import {
  useCallback,
  useEffect,
  useRef,
  useSyncExternalStore,
  type MutableRefObject,
  type PointerEvent as ReactPointerEvent,
} from "react";
import {
  VANTAGE_STATIONS,
  getActiveVantage,
  getLastScrollFrame,
  setActiveVantage,
  setHighlightedTier,
  subscribeActiveVantage,
  subscribeScrollFrame,
  subscribeVantageHudFrame,
  type VantageId,
} from "@/lib/scrollContinuum";
import type { TowerSceneInteractionHandle } from "./three/TowerTimelapseCanvas";

export interface VantageHudOverlayProps {
  interactionRef: MutableRefObject<TowerSceneInteractionHandle | null>;
}

function getServerVantageSnapshot(): VantageId | null {
  return null;
}

export function VantageHudOverlay({ interactionRef }: VantageHudOverlayProps) {
  const activeId = useSyncExternalStore(
    subscribeActiveVantage,
    getActiveVantage,
    getServerVantageSnapshot,
  );

  const pinRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const pinLayerRef = useRef<HTMLDivElement | null>(null);
  const compassRef = useRef<HTMLSpanElement | null>(null);
  const dragPointerIdRef = useRef<number | null>(null);
  const lastDragPosRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const wheelAccumRef = useRef(0);
  const dragSurfaceRef = useRef<HTMLDivElement | null>(null);

  // Zero-rerender 3D pin positioning & compass telemetry sync
  useEffect(() => {
    const syncPinsVisibility = (scrollProgress: number, currentActiveId: VantageId | null) => {
      const layer = pinLayerRef.current;
      if (!layer) return;
      const shouldShow = currentActiveId !== null || scrollProgress < 0.36;
      layer.style.opacity = shouldShow ? "1" : "0";
      layer.dataset.interactive = shouldShow ? "true" : "false";
    };

    const unsubHud = subscribeVantageHudFrame((frame) => {
      syncPinsVisibility(getLastScrollFrame().progress, frame.activeId);

      for (let i = 0; i < VANTAGE_STATIONS.length; i++) {
        const el = pinRefs.current[i];
        const pin = frame.pins[i];
        if (!el || !pin) continue;

        if (!pin.visible) {
          el.style.opacity = "0";
          el.style.pointerEvents = "none";
          continue;
        }

        const isCurrent = frame.activeId === pin.id;
        el.style.transform = `translate3d(${pin.x.toFixed(1)}px, ${pin.y.toFixed(1)}px, 0) translate(-50%, -50%)`;
        const canInteract = frame.activeId !== null || getLastScrollFrame().progress < 0.36;
        el.style.opacity = !canInteract ? "0" : isCurrent ? "0.35" : "1";
        el.style.pointerEvents = canInteract && !isCurrent ? "auto" : "none";
      }

      if (compassRef.current) {
        const az = String(frame.azimuthDeg).padStart(3, "0");
        compassRef.current.textContent = `AZ ${az}° ${frame.compassLabel} · PITCH ${frame.pitchDeg >= 0 ? "+" : ""}${frame.pitchDeg}°`;
      }
    });

    const unsubScroll = subscribeScrollFrame(({ progress }) => {
      syncPinsVisibility(progress, getActiveVantage());
    });

    return () => {
      unsubHud();
      unsubScroll();
    };
  }, []);

  // Keyboard shortcuts when inside 1st-person Vantage POV (Esc exits, ArrowLeft/Right cycles)
  useEffect(() => {
    if (!activeId) return;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        setActiveVantage(null);
        return;
      }
      if (event.key === "ArrowRight" || event.key === "ArrowLeft") {
        event.preventDefault();
        const idx = VANTAGE_STATIONS.findIndex((s) => s.id === activeId);
        if (idx < 0) return;
        const nextIdx =
          event.key === "ArrowRight"
            ? (idx + 1) % VANTAGE_STATIONS.length
            : (idx - 1 + VANTAGE_STATIONS.length) % VANTAGE_STATIONS.length;
        setActiveVantage(VANTAGE_STATIONS[nextIdx].id);
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [activeId]);

  // Wheel gesture naturally hands control back to the scroll continuum
  useEffect(() => {
    const surface = dragSurfaceRef.current;
    if (!activeId || !surface) return;

    wheelAccumRef.current = 0;

    const handleWheel = (event: WheelEvent) => {
      wheelAccumRef.current += event.deltaY;
      if (Math.abs(wheelAccumRef.current) > 75) {
        wheelAccumRef.current = 0;
        setActiveVantage(null);
      }
    };

    surface.addEventListener("wheel", handleWheel, { passive: true });
    return () => surface.removeEventListener("wheel", handleWheel);
  }, [activeId]);

  const handleDragStart = useCallback(
    (event: ReactPointerEvent<HTMLDivElement>) => {
      if (dragPointerIdRef.current !== null) return;
      dragPointerIdRef.current = event.pointerId;
      lastDragPosRef.current = { x: event.clientX, y: event.clientY };
      event.currentTarget.setPointerCapture(event.pointerId);
    },
    [],
  );

  const handleDragMove = useCallback(
    (event: ReactPointerEvent<HTMLDivElement>) => {
      if (dragPointerIdRef.current !== event.pointerId) return;
      const dx = event.clientX - lastDragPosRef.current.x;
      const dy = event.clientY - lastDragPosRef.current.y;
      lastDragPosRef.current = { x: event.clientX, y: event.clientY };
      interactionRef.current?.onLookDragDelta(
        dx,
        dy,
        window.innerWidth,
        window.innerHeight,
      );
    },
    [interactionRef],
  );

  const handleDragEnd = useCallback(
    (event: ReactPointerEvent<HTMLDivElement>) => {
      if (dragPointerIdRef.current !== event.pointerId) return;
      dragPointerIdRef.current = null;
      if (event.currentTarget.hasPointerCapture(event.pointerId)) {
        event.currentTarget.releasePointerCapture(event.pointerId);
      }
      interactionRef.current?.onLookDragEnd();
    },
    [interactionRef],
  );

  const activeStation = activeId
    ? (VANTAGE_STATIONS.find((s) => s.id === activeId) ?? null)
    : null;

  return (
    <>
      {/* Projected 3D Spatial Hotspot Pins (V-01..V-05) */}
      <div
        ref={pinLayerRef}
        aria-label="3D vantage points"
        className="pointer-events-none fixed inset-0 z-20 transition-opacity duration-300 ease-[var(--ease-out)]"
      >
        {VANTAGE_STATIONS.map((station, idx) => (
          <button
            key={station.id}
            ref={(el) => {
              pinRefs.current[idx] = el;
            }}
            type="button"
            style={{ opacity: 0, pointerEvents: "none" }}
            aria-label={`Enter 1st-person view: ${station.label} (${station.elevation})`}
            onClick={() => setActiveVantage(station.id)}
            onPointerEnter={() => setHighlightedTier(station.tierId)}
            onPointerLeave={() => setHighlightedTier(null)}
            onFocus={() => setHighlightedTier(station.tierId)}
            onBlur={() => setHighlightedTier(null)}
            className="vantage-pin pressable group fixed top-0 left-0 inline-flex cursor-pointer items-center gap-2 rounded-full border border-white/22 bg-obsidian/65 px-2.5 py-1 text-[10px] font-mono uppercase tracking-[0.14em] text-ink-light backdrop-blur-md shadow-[0_8px_28px_-6px_rgba(0,0,0,0.8)] transition-[opacity,background-color,border-color,color] duration-180 ease-[var(--ease-out)] hover:border-safety hover:bg-obsidian/88 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-safety"
          >
            <span
              aria-hidden="true"
              className="relative flex h-2 w-2 items-center justify-center"
            >
              <span className="h-2 w-2 rounded-full bg-safety shadow-[0_0_8px_rgba(255,107,43,0.9)]" />
            </span>
            <span className="font-semibold text-amber tabular-nums">
              {station.code}
            </span>
            <span className="hidden sm:inline text-ink-light/90">
              {station.shortLabel}
            </span>
          </button>
        ))}
      </div>

      {/* 1st-Person Vantage Mode: Drag-to-Look Surface & Sightline Telemetry HUD */}
      {activeStation ? (
        <>
          <div
            ref={dragSurfaceRef}
            role="application"
            aria-label={`360-degree look surface for ${activeStation.label}. Drag to look around, scroll or press Escape to exit.`}
            onPointerDown={handleDragStart}
            onPointerMove={handleDragMove}
            onPointerUp={handleDragEnd}
            onPointerCancel={handleDragEnd}
            className="fixed inset-0 z-30 cursor-grab touch-none active:cursor-grabbing"
          />

          <div
            role="region"
            aria-label="1st-person vantage controls"
            className="emil-swap-in pointer-events-auto fixed bottom-[calc(1.25rem+env(safe-area-inset-bottom,0px))] left-1/2 z-40 w-[min(94vw,54rem)] -translate-x-1/2"
          >
            <div className="surface-glass-panel flex flex-col gap-3 rounded-[6px] px-4 py-3.5 sm:px-5 sm:py-4">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.1] pb-2.5">
                <div className="flex min-w-0 items-center gap-2.5">
                  <span className="inline-flex h-2 w-2 shrink-0 rounded-full bg-safety shadow-[0_0_10px_rgba(255,107,43,0.95)]" />
                  <span className="font-mono text-[11px] font-semibold uppercase tracking-[0.16em] text-amber tabular-nums">
                    {activeStation.code}
                  </span>
                  <span className="truncate font-display text-lg font-bold uppercase tracking-[0.02em] text-ink-light sm:text-xl">
                    {activeStation.label}
                  </span>
                  <span className="hidden sm:inline font-mono text-[10px] uppercase tracking-[0.14em] text-ink-light-muted tabular-nums">
                    · {activeStation.elevation}
                  </span>
                </div>

                <div className="flex items-center gap-3 font-mono text-[10px] uppercase tracking-[0.15em] text-ink-light-muted tabular-nums">
                  <span ref={compassRef}>AZ 000° N · PITCH +0°</span>
                  <span className="hidden md:inline text-white/25">·</span>
                  <span className="hidden md:inline text-amber/90">
                    {activeStation.focalMm}MM · Drag 360°
                  </span>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2.5">
                <div
                  role="group"
                  aria-label="Switch vantage station"
                  className="flex flex-wrap items-center gap-1.5"
                >
                  {VANTAGE_STATIONS.map((station) => {
                    const isActive = station.id === activeStation.id;
                    return (
                      <button
                        key={station.id}
                        type="button"
                        aria-pressed={isActive}
                        onClick={() => setActiveVantage(station.id)}
                        className={`pressable inline-flex cursor-pointer items-center gap-1.5 rounded-[3px] border px-2.5 py-1.5 font-mono text-[10px] uppercase tracking-[0.14em] tabular-nums transition-[background-color,border-color,color,transform] duration-180 ease-[var(--ease-out)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-safety ${
                          isActive
                            ? "border-safety bg-safety text-ink-dark font-semibold"
                            : "border-white/14 bg-obsidian/55 text-ink-light-muted hover:border-amber/50 hover:text-ink-light"
                        }`}
                      >
                        <span>{station.code}</span>
                        <span className="hidden md:inline">
                          {station.shortLabel}
                        </span>
                      </button>
                    );
                  })}
                </div>

                <button
                  type="button"
                  onClick={() => setActiveVantage(null)}
                  className="pressable inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-amber/55 bg-obsidian/70 px-3.5 py-1.5 font-mono text-[10px] font-semibold uppercase tracking-[0.14em] text-amber transition-[background-color,border-color,color,transform] duration-180 ease-[var(--ease-out)] hover:border-safety hover:bg-safety hover:text-ink-dark focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-safety"
                >
                  <span>Exit POV</span>
                  <span aria-hidden="true" className="text-current/70">
                    · Esc
                  </span>
                </button>
              </div>
            </div>
          </div>
        </>
      ) : null}
    </>
  );
}
