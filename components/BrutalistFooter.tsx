"use client";

import { useEffect, useRef } from "react";
import { COMPANY, LEADERSHIP } from "@/lib/companyData";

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
      className="relative overflow-hidden bg-transparent text-ink-dark"
    >
      {/* Seamless atmospheric ember-to-safety-orange horizon bleed (zero hard cliff cut) */}
      <div
        aria-hidden="true"
        className="pointer-events-none relative h-40 sm:h-52 lg:h-64 w-full"
      >
        {/* Continuous vertical dusk gradient */}
        <div
          className="absolute inset-0"
          style={{
            background:
              "linear-gradient(180deg, rgba(12,14,18,0) 0%, rgba(28,15,10,0.42) 22%, rgba(86,31,12,0.72) 44%, rgba(168,61,22,0.88) 64%, rgba(232,90,32,0.96) 82%, #ff6b2b 100%)",
          }}
        />
        {/* Broad radial sodium-lamp warmth blooming from the horizon center */}
        <div
          className="absolute inset-0"
          style={{
            background:
              "radial-gradient(ellipse 95% 88% at 50% 108%, rgba(255,142,84,0.48) 0%, rgba(255,107,43,0.22) 48%, rgba(12,14,18,0) 82%)",
          }}
        />
        {/* Subtle feathered top light mist so the seam dissolves organically */}
        <div
          className="absolute inset-x-0 bottom-0 h-px opacity-25"
          style={{
            background:
              "linear-gradient(90deg, transparent 0%, rgba(255,214,170,0.5) 50%, transparent 100%)",
          }}
        />
      </div>

      {/* Safety-Orange Field Monolith with tactile matte pigment depth */}
      <div className="relative bg-safety">
        {/* Subtle warm overhead glow & edge vignette for painted-steel realism */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0"
          style={{
            background:
              "radial-gradient(ellipse 110% 70% at 50% 0%, rgba(255,168,118,0.24) 0%, rgba(255,107,43,0) 58%), radial-gradient(ellipse 120% 80% at 50% 100%, rgba(120,34,6,0.14) 0%, rgba(255,107,43,0) 65%)",
          }}
        />
        {/* Ultra-subtle fine industrial pigment grain */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 opacity-[0.06] mix-blend-multiply"
          style={{
            backgroundImage:
              "radial-gradient(rgba(18,20,24,0.55) 0.65px, transparent 0.65px)",
            backgroundSize: "5px 5px",
          }}
        />

        <div className="relative mx-auto max-w-7xl px-6 pb-12 pt-10 md:px-10 lg:pt-14">
          <div className="flex flex-col justify-between gap-6 pb-10 lg:flex-row lg:items-end relative">
            <div
              aria-hidden="true"
              className="absolute inset-x-0 bottom-0 h-px bg-gradient-to-r from-ink-dark/35 via-ink-dark/20 to-transparent"
            />
            <div className="space-y-2.5">
              <p className="font-mono text-xs font-medium uppercase tracking-[0.18em] text-ink-dark">
                {COMPANY.name}
              </p>
              <p className="max-w-[46ch] font-sans text-lg font-semibold leading-[1.35] text-ink-dark sm:text-xl">
                Built for field execution — Civil Works, Building Construction
                &amp; Solar PV across the Philippines.
              </p>
            </div>
            <a
              href="#contact"
              className="inline-flex w-fit items-center gap-2 rounded-full border-2 border-ink-dark px-6 py-2.5 font-mono text-xs font-semibold uppercase tracking-[0.14em] text-ink-dark transition-all duration-200 hover:bg-ink-dark hover:text-safety"
            >
              Request Site Quote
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
                className="inline-block origin-bottom font-display text-[clamp(4.75rem,23vw,20rem)] font-extrabold uppercase leading-[0.78] tracking-[-0.04em] text-ink-dark will-change-transform drop-shadow-[0_12px_20px_rgba(18,20,24,0.12)]"
              >
                {char}
              </span>
            ))}
          </div>

          <div className="relative grid grid-cols-1 gap-8 pt-9 sm:grid-cols-3">
            <div
              aria-hidden="true"
              className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-ink-dark/35 via-ink-dark/20 to-ink-dark/10"
            />
            <div>
              <h3 className="font-mono text-[11px] font-semibold uppercase tracking-[0.16em] text-ink-dark">
                Project Footprint · {COMPANY.country}
              </h3>
              <ul className="mt-3 space-y-2 font-sans text-sm font-medium text-ink-dark">
                <li>
                  Luzon{" "}
                  <span className="font-mono text-xs font-normal">
                    · Bulacan, Cavite, Isabela, Nueva Ecija
                  </span>
                </li>
                <li>
                  Mindanao{" "}
                  <span className="font-mono text-xs font-normal">
                    · Davao del Sur, Cotabato
                  </span>
                </li>
                <li className="font-mono text-xs font-semibold tabular-nums">
                  DTI BN {COMPANY.dtiNumber} · {COMPANY.dtiScope} Scope
                </li>
              </ul>
            </div>

            <div>
              <h3 className="font-mono text-[11px] font-semibold uppercase tracking-[0.16em] text-ink-dark">
                Navigation
              </h3>
              <ul className="mt-3 space-y-2 font-sans text-sm font-semibold text-ink-dark">
                <li>
                  <a
                    href="#timelapse"
                    className="underline-offset-4 hover:underline"
                  >
                    Timelapse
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
                    href="#services"
                    className="underline-offset-4 hover:underline"
                  >
                    Capabilities &amp; Portfolio
                  </a>
                </li>
                <li>
                  <a
                    href="#timeline"
                    className="underline-offset-4 hover:underline"
                  >
                    Project Comparisons
                  </a>
                </li>
                <li>
                  <a
                    href="#craft"
                    className="underline-offset-4 hover:underline"
                  >
                    Field Craft
                  </a>
                </li>
              </ul>
            </div>

            <div>
              <h3 className="font-mono text-[11px] font-semibold uppercase tracking-[0.16em] text-ink-dark">
                Leadership &amp; Registration
              </h3>
              <ul className="mt-3 space-y-2 font-sans text-sm font-medium text-ink-dark">
                {LEADERSHIP.map((member) => (
                  <li key={member.initials}>
                    {member.name}{" "}
                    <span className="font-mono text-[11px] font-normal uppercase">
                      · {member.role}
                    </span>
                  </li>
                ))}
                <li className="pt-1 font-mono text-[11px] font-semibold tabular-nums">
                  Valid {COMPANY.dtiValidity}
                </li>
              </ul>
            </div>
          </div>

          <div className="relative mt-10 flex flex-wrap items-center justify-between gap-4 pt-6 font-mono text-xs font-semibold text-ink-dark">
            <div
              aria-hidden="true"
              className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-ink-dark/30 via-ink-dark/18 to-transparent"
            />
            <p>© 2026 {COMPANY.name}</p>
            <a
              href="#timelapse"
              className="uppercase tracking-[0.14em] underline-offset-4 hover:underline"
            >
              Back to Top ↑
            </a>
          </div>
        </div>
      </div>
    </footer>
  );
}
