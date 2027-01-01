"use client";

import { useEffect, useRef, useState, type MouseEvent } from "react";
import {
  CHAPTERS,
  NAV_CHAPTERS,
  scrollToAnchor,
  subscribeScrollFrame,
} from "@/lib/scrollContinuum";

export function HeaderNav() {
  const progressBarRef = useRef<HTMLDivElement | null>(null);
  const [scrolled, setScrolled] = useState(false);
  const [activeId, setActiveId] = useState<string>(CHAPTERS[0].id);
  const [menuOpen, setMenuOpen] = useState(false);

  useEffect(() => {
    return subscribeScrollFrame(({ progress }) => {
      if (progressBarRef.current) {
        progressBarRef.current.style.transform = `scaleX(${progress.toFixed(4)})`;
      }
    });
  }, []);

  useEffect(() => {
    let rafId = 0;

    const evaluateScroll = () => {
      rafId = 0;
      const isScrolled = window.scrollY > 24;
      setScrolled((prev) => (prev === isScrolled ? prev : isScrolled));

      const probeY = window.innerHeight * 0.3;
      let nextActive: string = CHAPTERS[0].id;

      for (let i = 0; i < CHAPTERS.length; i++) {
        const el = document.getElementById(CHAPTERS[i].id);
        if (!el) continue;
        if (el.getBoundingClientRect().top <= probeY) {
          nextActive = CHAPTERS[i].id;
        }
      }

      setActiveId((prev) => (prev === nextActive ? prev : nextActive));
    };

    const schedule = () => {
      if (rafId !== 0) return;
      rafId = window.requestAnimationFrame(evaluateScroll);
    };

    evaluateScroll();
    window.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("resize", schedule, { passive: true });

    return () => {
      if (rafId !== 0) window.cancelAnimationFrame(rafId);
      window.removeEventListener("scroll", schedule);
      window.removeEventListener("resize", schedule);
    };
  }, []);

  useEffect(() => {
    if (!menuOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setMenuOpen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [menuOpen]);

  const handleNavClick = (
    event: MouseEvent<HTMLAnchorElement>,
    href: string,
    closeDrawer = false,
  ) => {
    if (closeDrawer) setMenuOpen(false);
    if (scrollToAnchor(href)) {
      event.preventDefault();
      if (window.location.hash !== href) {
        window.history.pushState(null, "", href);
      }
    }
  };

  const activeChapter =
    CHAPTERS.find((c) => c.id === activeId) ?? CHAPTERS[0];
  const isLightSurface = activeChapter.tone === "light";

  const headerTone = isLightSurface
    ? "bg-[#f6f5f2]/95 text-[#111318] border-b border-[#e2e0da] backdrop-blur-md"
    : scrolled
      ? "bg-[#0e1014]/82 text-white border-b border-white/10 backdrop-blur-md"
      : "bg-gradient-to-b from-[#0e1014]/65 to-transparent text-white border-b border-transparent";

  return (
    <header
      className={`fixed top-0 inset-x-0 z-40 pt-[env(safe-area-inset-top)] transition-[background-color,color,border-color] duration-250 ease-[var(--ease-out)] ${headerTone}`}
    >
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-4 px-5 sm:px-8 lg:px-12">
        <a
          href="#overview"
          onClick={(e) => handleNavClick(e, "#overview", menuOpen)}
          className="inline-flex shrink-0 items-center gap-2.5 font-display text-2xl font-bold uppercase tracking-[0.04em]"
          aria-label="8PEAKS Industrial Facilities Construction home"
        >
          <svg
            width="22"
            height="16"
            viewBox="0 0 24 18"
            fill="none"
            aria-hidden="true"
            className="shrink-0"
          >
            <path
              d="M1 16L7.5 4L12.5 12L17 2L23 16"
              stroke="currentColor"
              strokeWidth="2.2"
              strokeLinecap="square"
            />
            <path d="M1 16H23" stroke="#e85d1a" strokeWidth="2.2" />
          </svg>
          <span>8PEAKS</span>
        </a>

        <nav aria-label="Primary navigation" className="hidden lg:flex items-center gap-7">
          {NAV_CHAPTERS.map((link) => {
            const isActive = activeId === link.id;
            return (
              <a
                key={link.href}
                href={link.href}
                aria-current={isActive ? "location" : undefined}
                onClick={(e) => handleNavClick(e, link.href)}
                className={`relative whitespace-nowrap py-1 font-mono text-[11px] uppercase tracking-[0.14em] transition-colors ${
                  isLightSurface
                    ? isActive
                      ? "text-[#111318] font-semibold"
                      : "text-[#5a606c] hover:text-[#111318]"
                    : isActive
                      ? "text-white font-semibold"
                      : "text-white/70 hover:text-white"
                }`}
              >
                {link.label}
                {isActive ? (
                  <span
                    aria-hidden="true"
                    className="absolute -bottom-0.5 inset-x-0 h-[1.5px] bg-[#e85d1a]"
                  />
                ) : null}
              </a>
            );
          })}
        </nav>

        <div className="flex shrink-0 items-center gap-3">
          <a
            href="#contact"
            onClick={(e) => handleNavClick(e, "#contact", menuOpen)}
            className={`pressable hidden sm:inline-flex items-center justify-center whitespace-nowrap rounded-full px-4 py-2 font-sans text-xs font-semibold uppercase tracking-[0.06em] transition-colors ${
              isLightSurface
                ? "bg-[#111318] text-white hover:bg-[#e85d1a]"
                : "bg-white text-[#111318] hover:bg-[#e85d1a] hover:text-white"
            }`}
          >
            Request Quote
          </a>

          <button
            type="button"
            onClick={() => setMenuOpen((o) => !o)}
            aria-expanded={menuOpen}
            aria-controls="mobile-nav-drawer"
            aria-label={menuOpen ? "Close navigation menu" : "Open navigation menu"}
            className={`pressable inline-flex h-10 w-10 items-center justify-center rounded-sm border lg:hidden ${
              isLightSurface
                ? "border-[#e2e0da] bg-white text-[#111318]"
                : "border-white/20 bg-[#0e1014]/60 text-white"
            }`}
          >
            <svg width="18" height="18" viewBox="0 0 18 18" fill="none" aria-hidden="true">
              {menuOpen ? (
                <path d="M4 4L14 14M14 4L4 14" stroke="currentColor" strokeWidth="1.8" />
              ) : (
                <path d="M2.5 5H15.5M2.5 9H15.5M2.5 13H15.5" stroke="currentColor" strokeWidth="1.8" />
              )}
            </svg>
          </button>
        </div>
      </div>

      {/* Crisp scroll progress hairline */}
      <div
        aria-hidden="true"
        className={`pointer-events-none absolute inset-x-0 bottom-0 h-[1.5px] ${
          isLightSurface ? "bg-[#111318]/8" : "bg-white/10"
        }`}
      >
        <div
          ref={progressBarRef}
          style={{ transform: "scaleX(0)" }}
          className="h-full w-full origin-left bg-[#e85d1a] will-change-transform"
        />
      </div>

      {/* Mobile Drawer */}
      <div
        id="mobile-nav-drawer"
        aria-hidden={!menuOpen}
        inert={!menuOpen}
        className={`lg:hidden absolute top-full inset-x-0 border-b border-[#e2e0da] bg-[#f6f5f2] text-[#111318] transition-[transform,opacity] duration-200 ease-[var(--ease-out)] ${
          menuOpen
            ? "opacity-100 translate-y-0 pointer-events-auto"
            : "opacity-0 -translate-y-1.5 pointer-events-none"
        }`}
      >
        <nav aria-label="Mobile navigation" className="mx-auto flex max-w-7xl flex-col px-5 py-4">
          {NAV_CHAPTERS.map((link) => (
            <a
              key={link.href}
              href={link.href}
              onClick={(e) => handleNavClick(e, link.href, true)}
              className={`flex items-center justify-between border-b border-[#e2e0da] py-3 font-mono text-xs uppercase tracking-[0.14em] ${
                activeId === link.id ? "text-[#e85d1a] font-semibold" : "text-[#111318]"
              }`}
            >
              <span>{link.label}</span>
              <span className="text-[10px] text-[#5a606c] tabular-nums">{link.index}</span>
            </a>
          ))}
          <a
            href="#contact"
            onClick={(e) => handleNavClick(e, "#contact", true)}
            className="pressable mt-4 inline-flex w-full items-center justify-center rounded-full bg-[#111318] px-4 py-3 font-sans text-xs font-semibold uppercase tracking-[0.08em] text-white"
          >
            Request Site Quote
          </a>
        </nav>
      </div>
    </header>
  );
}
