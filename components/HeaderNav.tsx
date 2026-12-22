"use client";

import { useEffect, useState } from "react";

const NAV_LINKS = [
  { href: "#timelapse", label: "Timelapse" },
  { href: "#anatomy", label: "Anatomy" },
  { href: "#services", label: "Capabilities" },
  { href: "#timeline", label: "Projects" },
  { href: "#craft", label: "Field Craft" },
] as const;

export function HeaderNav() {
  const [onLight, setOnLight] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);

  useEffect(() => {
    let rafId = 0;

    const evaluateSurface = () => {
      rafId = 0;
      const y = window.scrollY;
      setScrolled(y > 32);

      const anatomyEl = document.getElementById("anatomy");
      if (!anatomyEl) {
        setOnLight(false);
        return;
      }

      const rect = anatomyEl.getBoundingClientRect();
      const probeY = 36;
      setOnLight(rect.top <= probeY && rect.bottom >= probeY);
    };

    const scheduleEvaluate = () => {
      if (rafId !== 0) return;
      rafId = window.requestAnimationFrame(evaluateSurface);
    };

    evaluateSurface();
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

  const headerClasses = onLight
    ? "bg-concrete-light/88 text-ink-dark border-b border-concrete-mid backdrop-blur-md"
    : scrolled
      ? "bg-obsidian/80 text-ink-light border-b border-slate-line/70 backdrop-blur-md"
      : "bg-transparent text-ink-light border-b border-transparent";

  const linkMutedClasses = onLight
    ? "text-ink-dark-muted hover:text-ink-dark"
    : "text-ink-light-muted hover:text-ink-light";

  const drawerClasses = onLight
    ? "bg-concrete-light/96 text-ink-dark border-b border-concrete-mid backdrop-blur-lg"
    : "bg-obsidian/95 text-ink-light border-b border-slate-line backdrop-blur-lg";

  return (
    <header
      className={`fixed top-0 inset-x-0 z-40 transition-colors duration-300 ${headerClasses}`}
    >
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
        <a
          href="#timelapse"
          className="inline-flex shrink-0 items-center gap-2.5 rounded-sm font-display text-2xl font-bold uppercase tracking-[0.05em]"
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

        <nav
          aria-label="Primary navigation"
          className="hidden lg:flex items-center gap-6 xl:gap-8"
        >
          {NAV_LINKS.map((link) => (
            <a
              key={link.href}
              href={link.href}
              className={`whitespace-nowrap font-mono text-[11px] uppercase tracking-[0.14em] transition-colors duration-200 ${linkMutedClasses}`}
            >
              {link.label}
            </a>
          ))}
        </nav>

        <div className="flex shrink-0 items-center gap-3">
          <a
            href="#contact"
            className="hidden sm:inline-flex items-center justify-center whitespace-nowrap rounded-full bg-amber px-4 py-2 font-sans text-xs font-semibold uppercase tracking-[0.08em] text-ink-dark transition-colors duration-200 hover:bg-amber-hover"
          >
            Request Site Quote
          </a>

          <button
            type="button"
            onClick={() => setMenuOpen((open) => !open)}
            aria-expanded={menuOpen}
            aria-controls="mobile-nav-drawer"
            aria-label={menuOpen ? "Close navigation menu" : "Open navigation menu"}
            className={`inline-flex h-10 w-10 items-center justify-center rounded-sm border transition-colors lg:hidden ${
              onLight
                ? "border-concrete-mid text-ink-dark hover:bg-concrete-mid/40"
                : "border-slate-line text-ink-light hover:bg-slate-surface"
            }`}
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

      {menuOpen && (
        <div
          id="mobile-nav-drawer"
          className={`lg:hidden ${drawerClasses}`}
        >
          <nav
            aria-label="Mobile navigation"
            className="mx-auto flex max-w-7xl flex-col gap-1 px-4 py-4 sm:px-6"
          >
            {NAV_LINKS.map((link) => (
              <a
                key={link.href}
                href={link.href}
                onClick={() => setMenuOpen(false)}
                className={`border-b py-3 font-mono text-xs uppercase tracking-[0.14em] transition-colors ${
                  onLight
                    ? "border-concrete-mid/70 text-ink-dark hover:text-ink-dark-muted"
                    : "border-slate-line/70 text-ink-light hover:text-amber"
                }`}
              >
                {link.label}
              </a>
            ))}
            <a
              href="#contact"
              onClick={() => setMenuOpen(false)}
              className="mt-4 inline-flex w-full items-center justify-center rounded-full bg-amber px-4 py-3 font-sans text-xs font-semibold uppercase tracking-[0.08em] text-ink-dark transition-colors hover:bg-amber-hover"
            >
              Request Site Quote
            </a>
          </nav>
        </div>
      )}
    </header>
  );
}
