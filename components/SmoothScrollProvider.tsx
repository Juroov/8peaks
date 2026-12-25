"use client";

import "lenis/dist/lenis.css";
import Lenis from "lenis";
import { useEffect, type ReactNode } from "react";
import {
  clamp01,
  publishScrollFrame,
  registerAnchorScrollHandler,
  resolveAnchorOffset,
} from "@/lib/scrollContinuum";

interface SmoothScrollProviderProps {
  children: ReactNode;
}

const EASE_OUT_QUART = (t: number) => 1 - Math.pow(1 - t, 4);

export function SmoothScrollProvider({ children }: SmoothScrollProviderProps) {
  useEffect(() => {
    if (typeof window === "undefined") return;

    const root = document.documentElement;
    const motionQuery = window.matchMedia("(prefers-reduced-motion: reduce)");

    let lenis: Lenis | null = null;
    let rafId: number | null = null;
    let nativeRafId: number | null = null;
    let resizeObserver: ResizeObserver | null = null;

    let smoothedVel = 0;
    let lastWrittenP = -1;
    let lastWrittenVel = Number.NaN;
    let lastWrittenY = -1;

    const writeScrollMetrics = (
      scrollY: number,
      limit: number,
      rawVelocity: number,
      force = false,
    ) => {
      const safeLimit = Math.max(1, limit);
      const progress = clamp01(scrollY / safeLimit);
      const normalizedVel = Math.max(-1, Math.min(1, rawVelocity / 46));
      smoothedVel += (normalizedVel - smoothedVel) * 0.16;
      if (Math.abs(smoothedVel) < 0.0008 && Math.abs(normalizedVel) < 0.0008) {
        smoothedVel = 0;
      }

      const pChanged = force || Math.abs(progress - lastWrittenP) > 0.00015;
      const velChanged =
        force ||
        Number.isNaN(lastWrittenVel) ||
        Math.abs(smoothedVel - lastWrittenVel) > 0.001;
      const yChanged = force || Math.abs(scrollY - lastWrittenY) > 0.25;

      if (!pChanged && !velChanged && !yChanged) return;

      if (pChanged) {
        lastWrittenP = progress;
        root.style.setProperty("--scroll-p", progress.toFixed(4));
      }
      if (velChanged) {
        lastWrittenVel = smoothedVel;
        root.style.setProperty("--scroll-vel", smoothedVel.toFixed(4));
      }
      if (yChanged) {
        lastWrittenY = scrollY;
        root.style.setProperty("--scroll-y", `${scrollY.toFixed(1)}px`);
      }

      publishScrollFrame({
        progress,
        velocity: smoothedVel,
        velocityAbs: Math.abs(smoothedVel),
        scrollY,
        limit: safeLimit,
      });
    };

    const syncFromNative = (force = false) => {
      const limit = Math.max(
        1,
        root.scrollHeight - window.innerHeight,
      );
      writeScrollMetrics(window.scrollY, limit, 0, force);
    };

    const scheduleNativeSync = () => {
      if (nativeRafId !== null) return;
      nativeRafId = window.requestAnimationFrame(() => {
        nativeRafId = null;
        syncFromNative();
      });
    };

    const stopNativeSync = () => {
      window.removeEventListener("scroll", scheduleNativeSync);
      window.removeEventListener("resize", scheduleNativeSync);
      if (nativeRafId !== null) {
        window.cancelAnimationFrame(nativeRafId);
        nativeRafId = null;
      }
    };

    const startNativeSync = () => {
      smoothedVel = 0;
      syncFromNative(true);
      window.addEventListener("scroll", scheduleNativeSync, { passive: true });
      window.addEventListener("resize", scheduleNativeSync, { passive: true });
    };

    const stopLenis = () => {
      registerAnchorScrollHandler(null);
      if (rafId !== null) {
        window.cancelAnimationFrame(rafId);
        rafId = null;
      }
      if (lenis) {
        lenis.destroy();
        lenis = null;
      }
    };

    const startLenis = () => {
      if (lenis || motionQuery.matches) return;
      stopNativeSync();

      lenis = new Lenis({
        lerp: 0.072,
        wheelMultiplier: 1.05,
        touchMultiplier: 1.4,
        smoothWheel: true,
        syncTouch: false,
        anchors: false,
      });

      registerAnchorScrollHandler((target, offset) => {
        if (!lenis) return;
        lenis.scrollTo(target, {
          offset,
          duration: 1.18,
          easing: EASE_OUT_QUART,
        });
      });

      const initialLimit = Math.max(
        1,
        lenis.limit || root.scrollHeight - window.innerHeight,
      );
      writeScrollMetrics(window.scrollY, initialLimit, 0, true);

      const raf = (time: number) => {
        if (!lenis) return;
        lenis.raf(time);

        const limit = Math.max(
          1,
          lenis.limit || root.scrollHeight - window.innerHeight,
        );
        const scrollY = lenis.scroll;
        writeScrollMetrics(scrollY, limit, lenis.velocity);

        rafId = window.requestAnimationFrame(raf);
      };

      rafId = window.requestAnimationFrame(raf);
    };

    const handleDocumentAnchorClick = (event: MouseEvent) => {
      if (
        event.defaultPrevented ||
        event.button !== 0 ||
        event.metaKey ||
        event.ctrlKey ||
        event.shiftKey ||
        event.altKey
      ) {
        return;
      }

      const origin = event.target;
      if (!(origin instanceof Element)) return;
      const anchor = origin.closest<HTMLAnchorElement>('a[href^="#"]');
      if (!anchor) return;

      const hash = anchor.getAttribute("href");
      if (!hash || hash === "#") return;

      const id = hash.slice(1);
      const target = document.getElementById(id);
      if (!target) return;

      const offset = resolveAnchorOffset(id);

      const focusTargetIfKeyboard = () => {
        if (event.detail !== 0) return;
        const hadTabIndex = target.hasAttribute("tabindex");
        if (!hadTabIndex) {
          target.setAttribute("tabindex", "-1");
        }
        target.focus({ preventScroll: true });
        if (!hadTabIndex) {
          target.addEventListener(
            "blur",
            () => target.removeAttribute("tabindex"),
            { once: true },
          );
        }
      };

      if (lenis && !motionQuery.matches) {
        event.preventDefault();
        lenis.scrollTo(target, {
          offset,
          duration: 1.18,
          easing: EASE_OUT_QUART,
        });
        focusTargetIfKeyboard();
        if (window.location.hash !== hash) {
          window.history.pushState(null, "", hash);
        }
      } else if (offset !== 0) {
        event.preventDefault();
        const top = Math.max(
          0,
          target.getBoundingClientRect().top + window.scrollY + offset,
        );
        window.scrollTo({ top, behavior: "auto" });
        focusTargetIfKeyboard();
        if (window.location.hash !== hash) {
          window.history.pushState(null, "", hash);
        }
      }
    };

    const handleMotionChange = (event: MediaQueryListEvent) => {
      if (event.matches) {
        stopLenis();
        startNativeSync();
      } else {
        startLenis();
      }
    };

    if (motionQuery.matches) {
      startNativeSync();
    } else {
      startLenis();
    }

    if (typeof ResizeObserver !== "undefined" && document.body) {
      resizeObserver = new ResizeObserver(() => {
        if (lenis) {
          lenis.resize();
          const limit = Math.max(
            1,
            lenis.limit || root.scrollHeight - window.innerHeight,
          );
          writeScrollMetrics(lenis.scroll, limit, lenis.velocity, true);
        } else {
          syncFromNative(true);
        }
      });
      resizeObserver.observe(document.body);
    }

    document.addEventListener("click", handleDocumentAnchorClick);
    motionQuery.addEventListener("change", handleMotionChange);

    return () => {
      document.removeEventListener("click", handleDocumentAnchorClick);
      motionQuery.removeEventListener("change", handleMotionChange);
      if (resizeObserver) {
        resizeObserver.disconnect();
        resizeObserver = null;
      }
      stopNativeSync();
      stopLenis();
    };
  }, []);

  return <>{children}</>;
}
