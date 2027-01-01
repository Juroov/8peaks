"use client";

import { useEffect, useRef, type MouseEvent } from "react";
import { COMPANY, LEADERSHIP } from "@/lib/companyData";
import { scrollToAnchor } from "@/lib/scrollContinuum";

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

  const handleLinkClick = (
    event: MouseEvent<HTMLAnchorElement>,
    href: string,
  ) => {
    if (scrollToAnchor(href)) {
      event.preventDefault();
      if (window.location.hash !== href) {
        window.history.pushState(null, "", href);
      }
    }
  };

  return (
    <footer className="relative overflow-hidden bg-gradient-to-t from-[#090b10]/90 via-[#0c0e12]/58 to-transparent backdrop-blur-[2px] text-ink-light">
      <div className="relative mx-auto max-w-7xl px-6 pb-[calc(3rem+env(safe-area-inset-bottom,0px))] pt-20 md:px-10 lg:pt-28">
        <div className="flex flex-col justify-between gap-6 pb-10 lg:flex-row lg:items-end relative">
          <div
            aria-hidden="true"
            className="absolute inset-x-0 bottom-0 h-px bg-gradient-to-r from-amber/40 via-white/15 to-transparent"
          />
          <div className="space-y-2.5">
            <p className="font-mono text-xs font-medium uppercase tracking-[0.18em] text-amber text-over-scene">
              {COMPANY.name}
            </p>
            <p className="max-w-[46ch] font-sans text-lg font-semibold leading-[1.35] text-ink-light sm:text-xl text-over-scene">
              Built for field execution — Civil Works, Building Construction
              &amp; Solar PV across the Philippines.
            </p>
          </div>
          <a
            href="#contact"
            onClick={(e) => handleLinkClick(e, "#contact")}
            className="pressable inline-flex w-fit items-center gap-2 rounded-full bg-amber px-6 py-2.5 font-mono text-xs font-semibold uppercase tracking-[0.14em] text-ink-dark shadow-[0_10px_28px_-8px_rgba(232,201,136,0.45)] transition-[background-color,transform] duration-180 ease-[var(--ease-out)] hover:bg-amber-hover"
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
              className="inline-block origin-bottom font-display text-[clamp(4.75rem,23vw,20rem)] font-extrabold uppercase leading-[0.78] tracking-[-0.04em] text-safety will-change-transform drop-shadow-[0_10px_40px_rgba(255,107,43,0.28)]"
            >
              {char}
            </span>
          ))}
        </div>

        <div className="relative grid grid-cols-1 gap-8 pt-9 sm:grid-cols-3">
          <div
            aria-hidden="true"
            className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-white/22 via-white/10 to-transparent"
          />
          <div>
            <h3 className="font-mono text-[11px] font-semibold uppercase tracking-[0.16em] text-amber">
              Project Footprint · {COMPANY.country}
            </h3>
            <ul className="mt-3 space-y-2 font-sans text-sm font-medium text-ink-light">
              <li>
                Luzon{" "}
                <span className="font-mono text-xs font-normal text-ink-light-muted">
                  · Bulacan, Cavite, Isabela, Nueva Ecija
                </span>
              </li>
              <li>
                Mindanao{" "}
                <span className="font-mono text-xs font-normal text-ink-light-muted">
                  · Davao del Sur, Cotabato
                </span>
              </li>
              <li className="font-mono text-xs font-semibold tabular-nums text-ink-light-muted">
                DTI BN {COMPANY.dtiNumber} · {COMPANY.dtiScope} Scope
              </li>
            </ul>
          </div>

          <div>
            <h3 className="font-mono text-[11px] font-semibold uppercase tracking-[0.16em] text-amber">
              Navigation
            </h3>
            <ul className="mt-3 space-y-2 font-sans text-sm font-semibold text-ink-light">
              <li>
                <a
                  href="#timelapse"
                  onClick={(e) => handleLinkClick(e, "#timelapse")}
                  className="text-ink-light/90 underline-offset-4 transition-colors hover:text-amber hover:underline"
                >
                  Timelapse
                </a>
              </li>
              <li>
                <a
                  href="#anatomy"
                  onClick={(e) => handleLinkClick(e, "#anatomy")}
                  className="text-ink-light/90 underline-offset-4 transition-colors hover:text-amber hover:underline"
                >
                  Structural Elevation
                </a>
              </li>
              <li>
                <a
                  href="#services"
                  onClick={(e) => handleLinkClick(e, "#services")}
                  className="text-ink-light/90 underline-offset-4 transition-colors hover:text-amber hover:underline"
                >
                  Capabilities &amp; Portfolio
                </a>
              </li>
              <li>
                <a
                  href="#timeline"
                  onClick={(e) => handleLinkClick(e, "#timeline")}
                  className="text-ink-light/90 underline-offset-4 transition-colors hover:text-amber hover:underline"
                >
                  Project Comparisons
                </a>
              </li>
              <li>
                <a
                  href="#craft"
                  onClick={(e) => handleLinkClick(e, "#craft")}
                  className="text-ink-light/90 underline-offset-4 transition-colors hover:text-amber hover:underline"
                >
                  Field Craft
                </a>
              </li>
            </ul>
          </div>

          <div>
            <h3 className="font-mono text-[11px] font-semibold uppercase tracking-[0.16em] text-amber">
              Leadership &amp; Registration
            </h3>
            <ul className="mt-3 space-y-2 font-sans text-sm font-medium text-ink-light">
              {LEADERSHIP.map((member) => (
                <li key={member.initials}>
                  {member.name}{" "}
                  <span className="font-mono text-[11px] font-normal uppercase text-ink-light-muted">
                    · {member.role}
                  </span>
                </li>
              ))}
              <li className="pt-1 font-mono text-[11px] font-medium tabular-nums text-ink-light-muted">
                Valid {COMPANY.dtiValidity}
              </li>
            </ul>
          </div>
        </div>

        <div className="relative mt-10 flex flex-wrap items-center justify-between gap-4 pt-6 font-mono text-xs font-medium text-ink-light-muted">
          <div
            aria-hidden="true"
            className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-white/18 via-white/8 to-transparent"
          />
          <p>© 2026 {COMPANY.name}</p>
          <a
            href="#timelapse"
            onClick={(e) => handleLinkClick(e, "#timelapse")}
            className="uppercase tracking-[0.14em] text-amber underline-offset-4 transition-colors hover:text-amber-hover hover:underline"
          >
            Back to Top ↑
          </a>
        </div>
      </div>
    </footer>
  );
}
