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

  // Direct GPU progress hairline update without inherited CSS variable recalcs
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
      const y = window.scrollY;
      const isScrolled = y > 24;
      setScrolled((prev) => (prev === isScrolled ? prev : isScrolled));

      const probeY = window.innerHeight * 0.36;
      let nextActive: string = CHAPTERS[0].id;

      for (let i = 0; i < CHAPTERS.length; i++) {
        const el = document.getElementById(CHAPTERS[i].id);
        if (!el) continue;
        const rect = el.getBoundingClientRect();
        if (rect.top <= probeY) {
          nextActive = CHAPTERS[i].id;
        }
      }

      setActiveId((prev) => (prev === nextActive ? prev : nextActive));
    };

    const scheduleEvaluate = () => {
      if (rafId !== 0) return;
      rafId = window.requestAnimationFrame(evaluateScroll);
    };

    evaluateScroll();
    window.addEventListener("scroll", scheduleEvaluate, { passive: true });
    window.addEventListener("resize", scheduleEvaluate, { passive: true });

    return () => {
      if (rafId !== 0) window.cancelAnimationFrame(rafId);
      window.removeEventListener("scroll", scheduleEvaluate);
      window.removeEventListener("resize", scheduleEvaluate);
    };
  }, []);

  useEffect(() => {
    if (!menuOpen) return;

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setMenuOpen(false);
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [menuOpen]);

  const handleNavClick = (
    event: MouseEvent<HTMLAnchorElement>,
    href: string,
    closeDrawer = false,
  ) => {
    if (closeDrawer) {
      setMenuOpen(false);
    }
    if (scrollToAnchor(href)) {
      event.preventDefault();
      if (window.location.hash !== href) {
        window.history.pushState(null, "", href);
      }
    }
  };

  const activeChapter =
    CHAPTERS.find((chapter) => chapter.id === activeId) ?? CHAPTERS[0];

  const headerClasses = scrolled
    ? "surface-smoked-glass text-ink-light"
    : "bg-gradient-to-b from-obsidian/72 via-obsidian/28 to-transparent text-ink-light border-b border-transparent";

  return (
    <header
      className={`fixed top-0 inset-x-0 z-40 pt-[env(safe-area-inset-top)] transition-[background-color,border-color,box-shadow,backdrop-filter] duration-300 ease-[var(--ease-out)] ${headerClasses}`}
    >
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
        <div className="flex shrink-0 items-center gap-4">
          <a
            href="#timelapse"
            onClick={(e) => handleNavClick(e, "#timelapse", menuOpen)}
            className="inline-flex shrink-0 items-center gap-2.5 rounded-sm font-display text-2xl font-bold uppercase tracking-[0.05em] text-ink-light"
            aria-label="8PEAKS Industrial Facilities Construction home"
          >
            <svg
              width="24"
              height="18"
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
                strokeLinejoin="miter"
              />
              <path
                d="M1 16H23"
                stroke="var(--safety)"
                strokeWidth="2"
                strokeLinecap="square"
              />
            </svg>
            <span>8PEAKS</span>
          </a>

          {/* Subtle continuous active-chapter datum indicator */}
          <div
            aria-hidden="true"
            className={`hidden xl:flex items-center gap-2.5 border-l border-ink-light/12 pl-4 font-mono text-[10px] uppercase tracking-[0.18em] transition-opacity duration-500 ${
              scrolled ? "opacity-100" : "opacity-65"
            }`}
          >
            <span className="h-1.5 w-1.5 rounded-full bg-safety shadow-[0_0_8px_rgba(255,107,43,0.7)]" />
            <span className="tabular-nums text-amber">{activeChapter.index}</span>
            <span className="text-ink-light-muted">{activeChapter.label}</span>
          </div>
        </div>

        <nav
          aria-label="Primary navigation"
          className="hidden lg:flex items-center gap-6 xl:gap-8"
        >
          {NAV_CHAPTERS.map((link) => {
            const isActive = activeId === link.id;
            return (
              <a
                key={link.href}
                href={link.href}
                aria-current={isActive ? "location" : undefined}
                onClick={(e) => handleNavClick(e, link.href)}
                className={`group relative py-1 whitespace-nowrap font-mono text-[11px] uppercase tracking-[0.14em] transition-colors duration-300 ${
                  isActive
                    ? "text-ink-light"
                    : "text-ink-light-muted hover:text-ink-light"
                }`}
              >
                <span>{link.label}</span>
                <span
                  aria-hidden="true"
                  className={`pointer-events-none absolute -bottom-0.5 inset-x-0 h-[1.5px] origin-left bg-gradient-to-r from-amber via-safety to-safety transition-[transform,opacity] duration-200 ease-[var(--ease-out)] ${
                    isActive
                      ? "scale-x-100 opacity-100"
                      : "scale-x-0 opacity-0 group-hover:scale-x-50 group-hover:opacity-45"
                  }`}
                />
              </a>
            );
          })}
        </nav>

        <div className="flex shrink-0 items-center gap-3">
          <a
            href="#contact"
            onClick={(e) => handleNavClick(e, "#contact", menuOpen)}
            aria-current={activeId === "contact" ? "location" : undefined}
            className={`pressable hidden sm:inline-flex items-center justify-center whitespace-nowrap rounded-full px-4 py-2 font-sans text-xs font-semibold uppercase tracking-[0.08em] text-ink-dark transition-[background-color,box-shadow,transform] duration-180 ease-[var(--ease-out)] ${
              activeId === "contact"
                ? "bg-amber-hover ring-1 ring-safety/70 shadow-[0_0_20px_-4px_rgba(255,107,43,0.55)]"
                : "bg-amber hover:bg-amber-hover"
            }`}
          >
            Request Site Quote
          </a>

          <button
            type="button"
            onClick={() => setMenuOpen((open) => !open)}
            aria-expanded={menuOpen}
            aria-controls="mobile-nav-drawer"
            aria-label={menuOpen ? "Close navigation menu" : "Open navigation menu"}
            className="pressable inline-flex h-10 w-10 items-center justify-center rounded-sm border border-ink-light/14 bg-obsidian/45 text-ink-light backdrop-blur-md transition-[background-color,border-color,transform] duration-180 ease-[var(--ease-out)] hover:border-ink-light/30 hover:bg-slate-surface/80 lg:hidden"
          >
            <svg
              width="18"
              height="18"
              viewBox="0 0 18 18"
              fill="none"
              aria-hidden="true"
            >
              {menuOpen ? (
                <path
                  d="M4 4L14 14M14 4L4 14"
                  stroke="currentColor"
                  strokeWidth="1.8"
                  strokeLinecap="square"
                />
              ) : (
                <path
                  d="M2.5 5H15.5M2.5 9H15.5M2.5 13H15.5"
                  stroke="currentColor"
                  strokeWidth="1.8"
                  strokeLinecap="square"
                />
              )}
            </svg>
          </button>
        </div>
      </div>

      {/* Razor-thin continuous GPU-driven scroll-progress hairline */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 bottom-0 h-[1.5px] bg-ink-light/[0.06]"
      >
        <div
          ref={progressBarRef}
          style={{ transform: "scaleX(0)" }}
          className="h-full w-full origin-left bg-gradient-to-r from-amber/85 via-safety to-safety-hover shadow-[0_0_10px_rgba(255,107,43,0.55)] will-change-transform"
        />
      </div>

      {/* Interruptible mobile nav drawer (stays mounted; clicks pass straight through when closed) */}
      <div
        id="mobile-nav-drawer"
        aria-hidden={!menuOpen}
        inert={!menuOpen}
        className={`lg:hidden absolute top-full inset-x-0 origin-top border-b border-ink-light/10 bg-obsidian/94 text-ink-light backdrop-blur-xl transition-[transform,opacity] ease-[var(--ease-out)] ${
          menuOpen
            ? "duration-[220ms] opacity-100 translate-y-0 scale-100 pointer-events-auto"
            : "duration-[160ms] opacity-0 -translate-y-1.5 scale-[0.985] pointer-events-none"
        }`}
      >
        <nav
          aria-label="Mobile navigation"
          className="mx-auto flex max-w-7xl flex-col gap-1 px-4 py-4 sm:px-6"
        >
          {NAV_CHAPTERS.map((link) => {
            const isActive = activeId === link.id;
            return (
              <a
                key={link.href}
                href={link.href}
                aria-current={isActive ? "location" : undefined}
                onClick={(e) => handleNavClick(e, link.href, true)}
                className={`flex items-center justify-between border-b border-ink-light/8 py-3 font-mono text-xs uppercase tracking-[0.14em] transition-colors ${
                  isActive
                    ? "text-ink-light"
                    : "text-ink-light-muted hover:text-amber"
                }`}
              >
                <span className="inline-flex items-center gap-3">
                  <span
                    className={`h-1.5 w-1.5 rounded-full transition-opacity ${
                      isActive ? "bg-safety opacity-100" : "bg-ink-light/25 opacity-40"
                    }`}
                    aria-hidden="true"
                  />
                  <span>{link.label}</span>
                </span>
                <span className="tabular-nums text-[10px] text-ink-light-muted/70">
                  {link.index}
                </span>
              </a>
            );
          })}
          <a
            href="#contact"
            onClick={(e) => handleNavClick(e, "#contact", true)}
            className="pressable mt-4 inline-flex w-full items-center justify-center rounded-full bg-amber px-4 py-3 font-sans text-xs font-semibold uppercase tracking-[0.08em] text-ink-dark transition-[background-color,transform] duration-180 ease-[var(--ease-out)] hover:bg-amber-hover"
          >
            Request Site Quote
          </a>
        </nav>
      </div>
    </header>
  );
}
