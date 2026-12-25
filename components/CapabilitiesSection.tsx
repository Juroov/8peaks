"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Image from "next/image";
import {
  COMPANY,
  CORE_SERVICES,
  LEADERSHIP,
  SELECTED_PROJECTS,
  type ProjectCategory,
} from "@/lib/companyData";

type FilterValue = "ALL" | ProjectCategory;

const FILTER_OPTIONS: readonly { value: FilterValue; label: string }[] = [
  { value: "ALL", label: "All" },
  { value: "Civil Works", label: "Civil Works" },
  { value: "Building", label: "Building" },
  { value: "Solar PV", label: "Solar PV" },
] as const;

interface EditorialSlot {
  spanClass: string;
  offsetClass: string;
  aspectClass: string;
  sizes: string;
  parallaxStrength: number;
}

const ASYMMETRIC_SLOTS: readonly EditorialSlot[] = [
  {
    spanClass: "lg:col-span-7",
    offsetClass: "",
    aspectClass: "aspect-[16/10]",
    sizes: "(max-width: 1024px) 100vw, 58vw",
    parallaxStrength: 22,
  },
  {
    spanClass: "lg:col-span-5",
    offsetClass: "lg:mt-20",
    aspectClass: "aspect-[4/3]",
    sizes: "(max-width: 1024px) 100vw, 42vw",
    parallaxStrength: 34,
  },
  {
    spanClass: "lg:col-span-5",
    offsetClass: "",
    aspectClass: "aspect-[4/3]",
    sizes: "(max-width: 1024px) 100vw, 42vw",
    parallaxStrength: 30,
  },
  {
    spanClass: "lg:col-span-7",
    offsetClass: "lg:mt-14",
    aspectClass: "aspect-[16/10]",
    sizes: "(max-width: 1024px) 100vw, 58vw",
    parallaxStrength: 20,
  },
] as const;

export function CapabilitiesSection() {
  const [activeFilter, setActiveFilter] = useState<FilterValue>("ALL");
  const filterTabRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const plateRefs = useRef<Map<string, HTMLDivElement>>(new Map());
  const imgRefs = useRef<Map<string, HTMLDivElement>>(new Map());

  const counts = useMemo(() => {
    const map: Record<FilterValue, number> = {
      ALL: SELECTED_PROJECTS.length,
      "Civil Works": 0,
      Building: 0,
      "Solar PV": 0,
    };
    for (const project of SELECTED_PROJECTS) {
      map[project.category] += 1;
    }
    return map;
  }, []);

  const visibleProjects = useMemo(() => {
    if (activeFilter === "ALL") return SELECTED_PROJECTS;
    return SELECTED_PROJECTS.filter((p) => p.category === activeFilter);
  }, [activeFilter]);

  const handleFilterKeyDown = useCallback(
    (e: React.KeyboardEvent<HTMLDivElement>) => {
      const idx = FILTER_OPTIONS.findIndex((o) => o.value === activeFilter);
      let nextIdx = -1;
      if (e.key === "ArrowRight") {
        nextIdx = (idx + 1) % FILTER_OPTIONS.length;
      } else if (e.key === "ArrowLeft") {
        nextIdx = (idx - 1 + FILTER_OPTIONS.length) % FILTER_OPTIONS.length;
      } else if (e.key === "Home") {
        nextIdx = 0;
      } else if (e.key === "End") {
        nextIdx = FILTER_OPTIONS.length - 1;
      }
      if (nextIdx >= 0) {
        e.preventDefault();
        setActiveFilter(FILTER_OPTIONS[nextIdx].value);
        filterTabRefs.current[nextIdx]?.focus();
      }
    },
    [activeFilter]
  );

  // Subtle GPU-composited scroll parallax for real field photography plates
  useEffect(() => {
    if (typeof window === "undefined") return;
    const motionQuery = window.matchMedia("(prefers-reduced-motion: reduce)");

    const visibleSet = new Set<string>();
    const strengthMap = new Map<string, number>();
    visibleProjects.forEach((p, idx) => {
      const slot =
        visibleProjects.length === 1
          ? 24
          : ASYMMETRIC_SLOTS[idx % ASYMMETRIC_SLOTS.length].parallaxStrength;
      strengthMap.set(p.code, slot);
    });

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          const code = (entry.target as HTMLElement).dataset.projectCode;
          if (!code) continue;
          if (entry.isIntersecting) {
            visibleSet.add(code);
          } else {
            visibleSet.delete(code);
          }
        }
      },
      { rootMargin: "120px 0px 120px 0px", threshold: 0 }
    );

    plateRefs.current.forEach((el) => observer.observe(el));

    let rafId = 0;
    const applyParallaxForCode = (code: string, vh: number) => {
      const plate = plateRefs.current.get(code);
      const imgWrap = imgRefs.current.get(code);
      if (!plate || !imgWrap) return;
      const rect = plate.getBoundingClientRect();
      const center = rect.top + rect.height * 0.5;
      const progress = Math.max(-1, Math.min(1, (center - vh * 0.5) / (vh * 0.85)));
      const strength = strengthMap.get(code) ?? 22;
      const y = -progress * strength;
      imgWrap.style.transform = `translate3d(0, ${y.toFixed(2)}px, 0) scale(1.09)`;
    };

    const updateParallax = () => {
      rafId = 0;
      if (motionQuery.matches) return;
      const vh = window.innerHeight || 1;
      visibleSet.forEach((code) => applyParallaxForCode(code, vh));
    };

    const scheduleUpdate = () => {
      if (motionQuery.matches || rafId !== 0) return;
      rafId = window.requestAnimationFrame(updateParallax);
    };

    // Prime all mounted plate positions immediately when motion is enabled
    if (!motionQuery.matches) {
      const initialVh = window.innerHeight || 1;
      plateRefs.current.forEach((_el, code) => applyParallaxForCode(code, initialVh));
    }
    window.addEventListener("scroll", scheduleUpdate, { passive: true });
    window.addEventListener("resize", scheduleUpdate, { passive: true });

    const onMotionChange = (e: MediaQueryListEvent) => {
      if (e.matches) {
        if (rafId !== 0) {
          window.cancelAnimationFrame(rafId);
          rafId = 0;
        }
        imgRefs.current.forEach((imgWrap) => {
          imgWrap.style.transform = "";
        });
      } else {
        const vh = window.innerHeight || 1;
        plateRefs.current.forEach((_el, code) => applyParallaxForCode(code, vh));
      }
    };
    motionQuery.addEventListener("change", onMotionChange);

    return () => {
      observer.disconnect();
      if (rafId !== 0) window.cancelAnimationFrame(rafId);
      window.removeEventListener("scroll", scheduleUpdate);
      window.removeEventListener("resize", scheduleUpdate);
      motionQuery.removeEventListener("change", onMotionChange);
    };
  }, [visibleProjects]);

  return (
    <section
      id="services"
      aria-labelledby="services-heading"
      className="relative bg-transparent text-ink-light py-28 md:py-40 overflow-x-clip"
    >
      {/* Seamless atmospheric light pools — zero hard borders */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -top-24 left-1/4 h-[520px] w-[760px] -translate-x-1/2 rounded-full bg-[radial-gradient(ellipse_at_center,rgba(54,68,88,0.18)_0%,rgba(12,14,18,0)_72%)] blur-2xl"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute top-[38%] -right-32 h-[640px] w-[640px] rounded-full bg-[radial-gradient(ellipse_at_center,rgba(232,201,136,0.065)_0%,rgba(12,14,18,0)_70%)] blur-3xl"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute bottom-12 -left-28 h-[560px] w-[680px] rounded-full bg-[radial-gradient(ellipse_at_center,rgba(255,107,43,0.055)_0%,rgba(12,14,18,0)_72%)] blur-3xl"
      />

      <div className="relative mx-auto max-w-7xl px-6 md:px-10">
        {/* Top Block: Open Architectural Core Disciplines (01–06) */}
        <div className="flex flex-col gap-8 lg:flex-row lg:items-end lg:justify-between mb-16 md:mb-20">
          <div className="max-w-2xl">
            <p className="inline-flex items-center gap-3 font-mono text-[11px] uppercase tracking-[0.22em] text-safety mb-5">
              <span className="inline-block h-px w-7 bg-safety/80" aria-hidden="true" />
              Core Disciplines · Field Execution
            </p>
            <h2
              id="services-heading"
              className="font-display font-extrabold uppercase tracking-[-0.02em] leading-[0.9] text-[clamp(2.7rem,6vw,5.4rem)] text-ink-light"
            >
              Built for field
              <span className="block text-ink-light/90">execution</span>
            </h2>
            <p className="mt-6 text-base md:text-lg text-ink-light-muted leading-[1.6] max-w-[58ch]">
              {COMPANY.deliveryFocus}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-x-4 gap-y-2 font-mono text-[11px] uppercase tracking-[0.16em] text-ink-light-muted self-start lg:self-end pb-1">
            {COMPANY.sectors.map((sector, idx) => (
              <React.Fragment key={sector}>
                <span className="text-ink-light/80">{sector}</span>
                {idx < COMPANY.sectors.length - 1 && (
                  <span className="h-1 w-1 rounded-full bg-amber/70" aria-hidden="true" />
                )}
              </React.Fragment>
            ))}
          </div>
        </div>

        {/* Open Typographic Discipline Grid — no boxed wireframe cells */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-x-10 lg:gap-x-14 gap-y-12 md:gap-y-16 mb-28 md:mb-40">
          {CORE_SERVICES.map((service) => (
            <article
              key={service.number}
              className="group relative isolate flex flex-col justify-between pt-7 pb-4"
            >
              {/* Soft directional mineral sheen on hover */}
              <div
                aria-hidden="true"
                className="pointer-events-none absolute -inset-x-4 -inset-y-2 -z-10 rounded-sm bg-[radial-gradient(ellipse_at_top_left,rgba(255,255,255,0.045)_0%,rgba(255,107,43,0.03)_40%,rgba(12,14,18,0)_76%)] opacity-0 transition-opacity duration-500 group-hover:opacity-100"
              />

              {/* Fading architectural top hairline */}
              <div
                aria-hidden="true"
                className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-white/25 via-slate-line/70 to-transparent"
              >
                <span className="block h-full w-0 bg-gradient-to-r from-safety via-amber/80 to-transparent transition-all duration-500 ease-out group-hover:w-full" />
              </div>

              <div>
                <div className="flex items-baseline justify-between gap-4 mb-5">
                  <span className="font-mono text-sm font-medium tabular-nums tracking-[0.14em] text-amber/90 transition-colors duration-300 group-hover:text-safety">
                    {service.number}
                  </span>
                  <span className="font-mono text-[10px] uppercase tracking-[0.2em] text-ink-light-muted/80">
                    {service.category}
                  </span>
                </div>

                <h3 className="font-display font-bold uppercase tracking-[-0.015em] text-[1.75rem] md:text-[2rem] leading-[1.02] text-ink-light transition-transform duration-300 motion-safe:group-hover:translate-x-0.5">
                  {service.title}
                </h3>

                <p className="mt-3.5 text-sm md:text-[0.95rem] text-ink-light-muted leading-[1.65] max-w-[38ch]">
                  {service.summary}
                </p>
              </div>
            </article>
          ))}
        </div>

        {/* Soft Breathing Separator */}
        <div
          aria-hidden="true"
          className="h-px w-full bg-gradient-to-r from-transparent via-white/12 to-transparent mb-24 md:mb-32"
        />

        {/* Middle Block: Selected 2025–2026 Philippine Project Monograph */}
        <div
          id="projects"
          className="flex flex-col gap-8 lg:flex-row lg:items-end lg:justify-between mb-14 md:mb-20"
        >
          <div className="max-w-2xl">
            <p className="inline-flex items-center gap-3 font-mono text-[11px] uppercase tracking-[0.22em] text-amber mb-4">
              <span className="inline-block h-px w-7 bg-amber/75" aria-hidden="true" />
              2025 – 2026 Track Record · {COMPANY.country}
            </p>
            <h3 className="font-display font-extrabold uppercase tracking-[-0.02em] leading-[0.92] text-[clamp(2.1rem,4.8vw,3.9rem)] text-ink-light">
              Selected Philippine projects
            </h3>
            <p className="mt-4 text-sm md:text-base text-ink-light-muted leading-[1.6] max-w-[56ch]">
              Active and completed civil, building, and solar PV site deliveries
              documented across Luzon and Mindanao.
            </p>
          </div>

          <div
            role="tablist"
            aria-label="Filter projects by sector"
            onKeyDown={handleFilterKeyDown}
            className="flex flex-wrap items-center gap-1.5 sm:gap-2 p-1 rounded-full bg-white/[0.03] ring-1 ring-white/[0.07] backdrop-blur-sm self-start lg:self-end"
          >
            {FILTER_OPTIONS.map((option, index) => {
              const isSelected = activeFilter === option.value;
              return (
                <button
                  key={option.value}
                  ref={(el) => {
                    filterTabRefs.current[index] = el;
                  }}
                  id={`project-filter-${option.value.toLowerCase().replace(/\s+/g, "-")}`}
                  role="tab"
                  type="button"
                  aria-selected={isSelected}
                  aria-controls="project-portfolio-panel"
                  tabIndex={isSelected ? 0 : -1}
                  onClick={() => setActiveFilter(option.value)}
                  className={`px-3.5 py-2 rounded-full font-mono text-[11px] uppercase tracking-[0.12em] transition-all duration-300 cursor-pointer tabular-nums focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-safety ${
                    isSelected
                      ? "bg-safety text-ink-dark font-semibold shadow-[0_6px_22px_-6px_rgba(255,107,43,0.6)]"
                      : "text-ink-light-muted hover:text-ink-light hover:bg-white/[0.05]"
                  }`}
                >
                  {option.label}{" "}
                  <span className={isSelected ? "opacity-75" : "opacity-55"}>
                    {counts[option.value]}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Asymmetric Staggered Editorial Photo Plates */}
        <div
          id="project-portfolio-panel"
          role="tabpanel"
          aria-live="polite"
          className="grid grid-cols-1 lg:grid-cols-12 gap-x-10 lg:gap-x-12 gap-y-16 md:gap-y-20 mb-28 md:mb-36 items-start"
        >
          {visibleProjects.map((project, index) => {
            const isOngoing = project.status === "Ongoing";
            const isPriorityCard = index < 4;
            const slot =
              visibleProjects.length === 1
                ? {
                    spanClass: "lg:col-span-9",
                    offsetClass: "",
                    aspectClass: "aspect-[16/9]",
                    sizes: "(max-width: 1024px) 100vw, 75vw",
                    parallaxStrength: 24,
                  }
                : ASYMMETRIC_SLOTS[index % ASYMMETRIC_SLOTS.length];

            return (
              <article
                key={project.code}
                className={`group flex flex-col ${slot.spanClass} ${slot.offsetClass}`}
              >
                {/* Cinematic Field Photograph Frame */}
                <div
                  ref={(el) => {
                    if (el) plateRefs.current.set(project.code, el);
                    else plateRefs.current.delete(project.code);
                  }}
                  data-project-code={project.code}
                  className={`relative ${slot.aspectClass} w-full overflow-hidden rounded-[3px] bg-slate-deep shadow-[0_34px_80px_-28px_rgba(0,0,0,0.82)] ring-1 ring-inset ring-white/[0.09]`}
                >
                  {/* Parallax wrapper */}
                  <div
                    ref={(el) => {
                      if (el) imgRefs.current.set(project.code, el);
                      else imgRefs.current.delete(project.code);
                    }}
                    className="absolute inset-0 will-change-transform transition-[filter] duration-700"
                  >
                    <Image
                      src={project.image}
                      alt={`${project.title} — ${project.location}`}
                      fill
                      sizes={slot.sizes}
                      loading={isPriorityCard ? "eager" : "lazy"}
                      decoding={isPriorityCard ? "sync" : "async"}
                      className="object-cover object-center contrast-[1.07] saturate-[0.88] brightness-[0.94] transition-all duration-700 ease-out group-hover:saturate-[1.02] group-hover:brightness-[1.02] motion-safe:group-hover:scale-[1.03]"
                    />
                  </div>

                  {/* Subtle architectural edge grading & depth vignette */}
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_center,transparent_48%,rgba(12,14,18,0.52)_100%)]"
                  />
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-x-0 bottom-0 h-28 bg-gradient-to-t from-obsidian/85 via-obsidian/28 to-transparent"
                  />
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-x-0 top-0 h-20 bg-gradient-to-b from-obsidian/60 to-transparent"
                  />

                  {/* Subtle top specular glass rim */}
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-white/30 to-transparent opacity-65"
                  />

                  {/* Minimal floating field tags — zero cluttered pill stacks */}
                  <div className="pointer-events-none absolute top-4 right-4 md:top-5 md:right-5 inline-flex items-center gap-2 font-mono text-[10px] uppercase tracking-[0.18em] text-ink-light drop-shadow-[0_1px_4px_rgba(0,0,0,0.85)]">
                    <span
                      aria-hidden="true"
                      className={`h-1.5 w-1.5 rounded-full ${
                        isOngoing
                          ? "bg-safety shadow-[0_0_10px_rgba(255,107,43,0.9)]"
                          : "bg-amber shadow-[0_0_8px_rgba(232,201,136,0.7)]"
                      }`}
                    />
                    <span>{project.status}</span>
                  </div>

                  <div className="pointer-events-none absolute bottom-4 left-4 right-4 md:bottom-5 md:left-5 md:right-5 flex items-end justify-between gap-4 font-mono text-[10px] md:text-[11px] uppercase tracking-[0.16em] text-ink-light/90 drop-shadow-[0_1px_4px_rgba(0,0,0,0.9)]">
                    <div className="flex items-center gap-2.5 tabular-nums">
                      <span className="text-amber font-medium">{project.code}</span>
                      <span className="inline-block h-px w-4 bg-white/35" aria-hidden="true" />
                      <span>{project.category}</span>
                    </div>
                    <span className="text-ink-light/75">{project.region}</span>
                  </div>
                </div>

                {/* Open Editorial Caption */}
                <div className="pt-6 md:pt-7 flex flex-col gap-3">
                  <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 font-mono text-[11px] uppercase tracking-[0.12em] text-ink-light-muted">
                    <span>{project.location}</span>
                    <span className="tabular-nums text-amber/85">{project.dateLabel}</span>
                  </div>

                  <h4 className="font-display font-bold uppercase tracking-[-0.015em] text-2xl md:text-[1.85rem] leading-[1.04] text-ink-light transition-colors duration-300 group-hover:text-white">
                    {project.title}
                  </h4>

                  <p className="text-sm md:text-[0.95rem] text-ink-light-muted leading-[1.62] max-w-[58ch]">
                    {project.scope}
                  </p>

                  {project.highlights.length > 0 && (
                    <ul className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1.5 font-mono text-[10px] uppercase tracking-[0.1em] text-ink-light-muted/85">
                      {project.highlights.map((item, i) => (
                        <React.Fragment key={item}>
                          <li>{item}</li>
                          {i < project.highlights.length - 1 && (
                            <li aria-hidden="true" className="text-white/20">
                              /
                            </li>
                          )}
                        </React.Fragment>
                      ))}
                    </ul>
                  )}
                </div>
              </article>
            );
          })}
        </div>

        {/* Understated Architectural Dossier Strip: DTI & Field Leadership */}
        <div className="relative pt-12 md:pt-16">
          <div
            aria-hidden="true"
            className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-white/14 to-transparent"
          />

          <div className="flex flex-col gap-5 md:flex-row md:items-end md:justify-between pb-10">
            <div>
              <p className="inline-flex items-center gap-2.5 font-mono text-[10px] uppercase tracking-[0.22em] text-safety mb-2">
                <span className="h-1.5 w-1.5 rounded-full bg-safety/90" aria-hidden="true" />
                Verified Registration
              </p>
              <p className="font-mono text-xs md:text-sm text-ink-light/95 tabular-nums tracking-[0.06em]">
                DTI Business Name No. {COMPANY.dtiNumber} · {COMPANY.dtiScope}{" "}
                Scope · Valid {COMPANY.dtiValidity}
              </p>
            </div>
            <p className="font-mono text-[11px] uppercase tracking-[0.14em] text-ink-light-muted">
              Registered Owner:{" "}
              <span className="text-ink-light/90">{COMPANY.registeredOwner}</span>
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-8 md:gap-10 pt-8 relative">
            <div
              aria-hidden="true"
              className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-white/10 via-white/6 to-transparent"
            />
            {LEADERSHIP.map((leader) => (
              <div key={leader.initials} className="flex items-center gap-4">
                <div
                  aria-hidden="true"
                  className="flex h-12 w-12 shrink-0 items-center justify-center rounded-[2px] bg-gradient-to-br from-slate-surface/90 to-obsidian/80 ring-1 ring-amber/35 shadow-[inset_0_1px_0_rgba(255,255,255,0.08)] font-mono text-xs font-semibold tracking-[0.12em] text-amber"
                >
                  {leader.initials}
                </div>
                <div>
                  <p className="font-mono text-[10px] uppercase tracking-[0.18em] text-ink-light-muted">
                    {leader.role}
                  </p>
                  <p className="mt-1 font-display font-bold uppercase tracking-[0.01em] text-lg md:text-xl leading-tight text-ink-light">
                    {leader.name}
                  </p>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}
