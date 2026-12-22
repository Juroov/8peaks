"use client";

import { useEffect, useRef } from "react";

const WORDMARK = ["8", "P", "E", "A", "K", "S"] as const;

interface LetterState {
  currentY: number;
  currentRot: number;
  currentScale: number;
  targetY: number;
  targetRot: number;
  targetScale: number;
}

export function BrutalistFooter() {
  const wordmarkRef = useRef<HTMLDivElement>(null);
  const letterRefs = useRef<(HTMLSpanElement | null)[]>([]);

  useEffect(() => {
    const container = wordmarkRef.current;
    if (!container) return;

    const motionQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
    if (motionQuery.matches) return;

    const states: LetterState[] = WORDMARK.map(() => ({
      currentY: 0,
      currentRot: 0,
      currentScale: 1,
      targetY: 0,
      targetRot: 0,
      targetScale: 1,
    }));

    let rafId = 0;
    let lastTime = performance.now();

    const applyTransforms = (now: number) => {
      const dt = Math.min(0.05, (now - lastTime) / 1000);
      lastTime = now;
      const damp = 1 - Math.exp(-12 * dt);

      let moving = false;
      for (let i = 0; i < states.length; i++) {
        const s = states[i];
        s.currentY += (s.targetY - s.currentY) * damp;
        s.currentRot += (s.targetRot - s.currentRot) * damp;
        s.currentScale += (s.targetScale - s.currentScale) * damp;

        const el = letterRefs.current[i];
        if (el) {
          el.style.transform = `translate3d(0, ${s.currentY.toFixed(2)}px, 0) rotate(${s.currentRot.toFixed(2)}deg) scale(${s.currentScale.toFixed(3)})`;
        }

        if (
          Math.abs(s.targetY - s.currentY) > 0.05 ||
          Math.abs(s.targetRot - s.currentRot) > 0.04 ||
          Math.abs(s.targetScale - s.currentScale) > 0.001
        ) {
          moving = true;
        }
      }

      if (moving) {
        rafId = window.requestAnimationFrame(applyTransforms);
      } else {
        rafId = 0;
      }
    };

    const ensureLoop = () => {
      if (rafId !== 0) return;
      lastTime = performance.now();
      rafId = window.requestAnimationFrame(applyTransforms);
    };

    const onPointerMove = (event: PointerEvent) => {
      if (event.pointerType === "touch") return;
      const rect = container.getBoundingClientRect();
      const pointerX = event.clientX;
      const pointerY = event.clientY;
      const radius = Math.max(180, rect.width * 0.24);

      for (let i = 0; i < WORDMARK.length; i++) {
        const el = letterRefs.current[i];
        if (!el) continue;
        const lr = el.getBoundingClientRect();
        const cx = lr.left + lr.width * 0.5;
        const cy = lr.top + lr.height * 0.5;
        const dx = pointerX - cx;
        const dy = pointerY - cy;
        const dist = Math.hypot(dx, dy);
        const falloff = Math.max(0, 1 - dist / radius);
        const eased = falloff * falloff;

        states[i].targetY = -eased * 26;
        states[i].targetRot = eased * (dx / radius) * 14;
        states[i].targetScale = 1 + eased * 0.08;
      }

      ensureLoop();
    };

    const onPointerLeave = () => {
      for (const s of states) {
        s.targetY = 0;
        s.targetRot = 0;
        s.targetScale = 1;
      }
      ensureLoop();
    };

    container.addEventListener("pointermove", onPointerMove);
    container.addEventListener("pointerleave", onPointerLeave);

    return () => {
      if (rafId !== 0) window.cancelAnimationFrame(rafId);
      container.removeEventListener("pointermove", onPointerMove);
      container.removeEventListener("pointerleave", onPointerLeave);
    };
  }, []);

  return (
    <footer
      data-surface="safety"
      className="relative overflow-hidden bg-safety text-ink-dark"
    >
      <div className="mx-auto max-w-7xl px-4 pb-10 pt-14 sm:px-6 lg:px-8 lg:pt-20">
        <div className="flex flex-col justify-between gap-6 border-b border-ink-dark/30 pb-10 lg:flex-row lg:items-end">
          <p className="max-w-[34ch] font-sans text-lg font-semibold leading-[1.35] text-ink-dark sm:text-xl">
            A structural builder that owns its cranes, crews, and concrete
            batching.
          </p>
          <a
            href="#contact"
            className="inline-flex w-fit items-center gap-2 border-2 border-ink-dark px-5 py-2.5 font-mono text-xs font-medium uppercase tracking-[0.14em] text-ink-dark transition-colors hover:bg-ink-dark hover:text-safety"
          >
            Start a Commission
            <span aria-hidden="true">↗</span>
          </a>
        </div>

        <div
          ref={wordmarkRef}
          aria-label="8PEAKS"
          className="flex select-none items-center justify-between py-8 sm:py-10 lg:py-14"
        >
          {WORDMARK.map((char, index) => (
            <span
              key={`${char}-${index}`}
              ref={(el) => {
                letterRefs.current[index] = el;
              }}
              className="inline-block origin-bottom font-display text-[clamp(4.75rem,23vw,20rem)] font-extrabold uppercase leading-[0.78] tracking-[-0.04em] text-ink-dark will-change-transform"
            >
              {char}
            </span>
          ))}
        </div>

        <div className="grid grid-cols-1 gap-8 border-t border-ink-dark/30 pt-8 sm:grid-cols-3">
          <div>
            <h3 className="font-mono text-[11px] font-medium uppercase tracking-[0.16em] text-ink-dark">
              Yards &amp; Offices
            </h3>
            <ul className="mt-3 space-y-2 font-sans text-sm font-medium text-ink-dark">
              <li>
                Denver HQ{" "}
                <span className="font-mono text-xs font-normal tabular-nums">
                  · 39.75°N 104.99°W
                </span>
              </li>
              <li>
                Seattle Fabrication Yard{" "}
                <span className="font-mono text-xs font-normal tabular-nums">
                  · Pier 18
                </span>
              </li>
              <li>
                Salt Lake Batch Plant{" "}
                <span className="font-mono text-xs font-normal tabular-nums">
                  · 65 MPa Silo
                </span>
              </li>
            </ul>
          </div>

          <div>
            <h3 className="font-mono text-[11px] font-medium uppercase tracking-[0.16em] text-ink-dark">
              Sections
            </h3>
            <ul className="mt-3 space-y-2 font-sans text-sm font-semibold text-ink-dark">
              <li>
                <a
                  href="#timelapse"
                  className="underline-offset-4 hover:underline"
                >
                  Tower Timelapse
                </a>
              </li>
              <li>
                <a
                  href="#anatomy"
                  className="underline-offset-4 hover:underline"
                >
                  Structural Anatomy
                </a>
              </li>
              <li>
                <a
                  href="#craft"
                  className="underline-offset-4 hover:underline"
                >
                  Field Craft &amp; Concrete
                </a>
              </li>
              <li>
                <a
                  href="mailto:builds@8peaks.build"
                  className="font-mono text-xs font-medium underline underline-offset-4"
                >
                  builds@8peaks.build
                </a>
              </li>
            </ul>
          </div>

          <div>
            <h3 className="font-mono text-[11px] font-medium uppercase tracking-[0.16em] text-ink-dark">
              Safety &amp; Compliance
            </h3>
            <ul className="mt-3 space-y-2 font-mono text-xs font-medium tabular-nums text-ink-dark">
              <li>ISO 9001 / ISO 45001 Certified</li>
              <li>OSHA VPP Star Participant</li>
              <li>EMR 0.62 · Zero Lost-Time Target</li>
              <li>ACI 318 · AISC 360 Structural Spec</li>
            </ul>
          </div>
        </div>

        <div className="mt-10 flex flex-wrap items-center justify-between gap-4 border-t border-ink-dark/30 pt-6 font-mono text-xs font-medium text-ink-dark">
          <p>© 2026 8Peaks Construction Group</p>
          <a
            href="#timelapse"
            className="uppercase tracking-[0.14em] underline-offset-4 hover:underline"
          >
            Back to Top ↑
          </a>
        </div>
      </div>
    </footer>
  );
}
