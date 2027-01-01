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
import { ScrollReveal } from "./ScrollReveal";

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
  const filterListRef = useRef<HTMLDivElement | null>(null);
  const filterTabRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const filterOverlayRef = useRef<HTMLDivElement | null>(null);
  const plateRefs = useRef<Map<string, HTMLDivElement>>(new Map());
  const imgRefs = useRef<Map<string, HTMLDivElement>>(new Map());

  // Duplicate-layer clip-path indicator synced directly to active button bounds
  useEffect(() => {
    const syncClip = () => {
      const overlay = filterOverlayRef.current;
      const list = filterListRef.current;
      const activeIdx = FILTER_OPTIONS.findIndex((o) => o.value === activeFilter);
      const btn = filterTabRefs.current[activeIdx];
      if (!overlay || !list || !btn) return;
      const listW = list.offsetWidth;
      if (listW <= 0) return;
      const left = btn.offsetLeft;
      const right = Math.max(0, listW - (left + btn.offsetWidth));
      overlay.style.clipPath = `inset(0 ${right}px 0 ${left}px round 9999px)`;
    };
    syncClip();
    window.addEventListener("resize", syncClip, { passive: true });
    return () => window.removeEventListener("resize", syncClip);
  }, [activeFilter]);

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
      className="relative bg-[#f6f5f2] text-[#111318] py-24 md:py-32 overflow-x-clip"
    >
      <div className="relative mx-auto max-w-7xl px-6 md:px-10">
        {/* Top Block: Open Architectural Core Disciplines (01–06) */}
        <ScrollReveal className="flex flex-col gap-8 lg:flex-row lg:items-end lg:justify-between mb-14 md:mb-16">
          <div className="max-w-2xl">
            <p className="inline-flex items-center gap-3 font-mono text-[11px] uppercase tracking-[0.2em] text-[#e85d1a] mb-4">
              <span className="inline-block h-px w-6 bg-[#e85d1a]" aria-hidden="true" />
              Core Disciplines · Field Execution
            </p>
            <h2
              id="services-heading"
              className="font-display font-extrabold uppercase tracking-[-0.02em] leading-[0.9] text-[clamp(2.6rem,5.8vw,4.8rem)] text-[#111318]"
            >
              Built for field
              <span className="block text-[#5a606c] font-serif font-normal italic normal-case tracking-normal text-[0.82em]">execution.</span>
            </h2>
            <p className="mt-5 text-base text-[#5a606c] leading-[1.6] max-w-[56ch]">
              {COMPANY.deliveryFocus}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-x-4 gap-y-2 font-mono text-[11px] uppercase tracking-[0.14em] text-[#5a606c] self-start lg:self-end pb-1">
            {COMPANY.sectors.map((sector, idx) => (
              <React.Fragment key={sector}>
                <span className="text-[#111318]">{sector}</span>
                {idx < COMPANY.sectors.length - 1 && (
                  <span className="h-1 w-1 rounded-full bg-[#e85d1a]" aria-hidden="true" />
                )}
              </React.Fragment>
            ))}
          </div>
        </ScrollReveal>

        {/* Neat Clean Architectural Discipline Grid */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-px bg-[#e2e0da] border border-[#e2e0da] mb-24 md:mb-32">
          {CORE_SERVICES.map((service) => (
            <article
              key={service.number}
              className="group flex flex-col justify-between bg-white p-7 md:p-8 transition-colors duration-200 hover:bg-[#faf9f6]"
            >
              <div>
                <div className="flex items-baseline justify-between gap-4 mb-6">
                  <span className="font-mono text-xs font-semibold tabular-nums tracking-[0.14em] text-[#e85d1a]">
                    {service.number}
                  </span>
                  <span className="font-mono text-[10px] uppercase tracking-[0.18em] text-[#5a606c]">
                    {service.category}
                  </span>
                </div>

                <h3 className="font-display font-bold uppercase tracking-[-0.015em] text-[1.7rem] md:text-[1.9rem] leading-[1.02] text-[#111318]">
                  {service.title}
                </h3>

                <p className="mt-3 text-sm text-[#5a606c] leading-[1.65] max-w-[38ch]">
                  {service.summary}
                </p>
              </div>
            </article>
          ))}
        </div>

        {/* Middle Block: Selected 2025–2026 Philippine Project Monograph */}
        <div
          id="projects"
          className="flex flex-col gap-8 lg:flex-row lg:items-end lg:justify-between mb-12 md:mb-16"
        >
          <div className="max-w-2xl">
            <p className="inline-flex items-center gap-3 font-mono text-[11px] uppercase tracking-[0.2em] text-[#e85d1a] mb-4">
              <span className="inline-block h-px w-6 bg-[#e85d1a]" aria-hidden="true" />
              2025 – 2026 Track Record · {COMPANY.country}
            </p>
            <h3 className="font-display font-extrabold uppercase tracking-[-0.02em] leading-[0.92] text-[clamp(2.1rem,4.6vw,3.6rem)] text-[#111318]">
              Selected Philippine projects
            </h3>
            <p className="mt-3 text-sm md:text-base text-[#5a606c] leading-[1.6] max-w-[56ch]">
              Active and completed civil, building, and solar PV site deliveries
              documented across Luzon and Mindanao.
            </p>
          </div>

          <div className="relative inline-flex self-start lg:self-end rounded-full border border-[#e2e0da] bg-white p-1">
            <div
              ref={filterListRef}
              role="tablist"
              aria-label="Filter projects by sector"
              onKeyDown={handleFilterKeyDown}
              className="relative flex flex-wrap items-center gap-1"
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
                    className="pressable relative z-10 px-3.5 py-2 rounded-full font-mono text-[11px] uppercase tracking-[0.12em] cursor-pointer tabular-nums text-[#5a606c] hover:text-[#111318]"
                  >
                    {option.label}{" "}
                    <span className="opacity-60">{counts[option.value]}</span>
                  </button>
                );
              })}

              <div
                ref={filterOverlayRef}
                aria-hidden="true"
                className="emil-clip-tabs-overlay pointer-events-none absolute inset-0 z-20 flex flex-wrap items-center gap-1 rounded-full bg-[#111318]"
                style={{ clipPath: "inset(0 100% 0 0 round 9999px)" }}
              >
                {FILTER_OPTIONS.map((option) => (
                  <span
                    key={option.value}
                    className="px-3.5 py-2 rounded-full font-mono text-[11px] font-semibold uppercase tracking-[0.12em] tabular-nums text-white"
                  >
                    {option.label}{" "}
                    <span className="opacity-70">{counts[option.value]}</span>
                  </span>
                ))}
              </div>
            </div>
          </div>
        </div>

        {/* Clean Asymmetric Photo Plates */}
        <div
          id="project-portfolio-panel"
          role="tabpanel"
          aria-live="polite"
          className="grid grid-cols-1 lg:grid-cols-12 gap-x-8 lg:gap-x-10 gap-y-12 md:gap-y-16 mb-20 md:mb-28 items-start"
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
                <div
                  ref={(el) => {
                    if (el) plateRefs.current.set(project.code, el);
                    else plateRefs.current.delete(project.code);
                  }}
                  data-project-code={project.code}
                  className={`relative ${slot.aspectClass} w-full overflow-hidden rounded-[4px] border border-[#e2e0da] bg-[#eae8e2]`}
                >
                  <div
                    ref={(el) => {
                      if (el) imgRefs.current.set(project.code, el);
                      else imgRefs.current.delete(project.code);
                    }}
                    className="absolute inset-0 will-change-transform"
                  >
                    <Image
                      src={project.image}
                      alt={`${project.title} — ${project.location}`}
                      fill
                      sizes={slot.sizes}
                      loading={isPriorityCard ? "eager" : "lazy"}
                      decoding={isPriorityCard ? "sync" : "async"}
                      className="object-cover object-center transition-transform duration-500 ease-[var(--ease-out)] motion-safe:group-hover:scale-[1.03]"
                    />
                  </div>

                  <div className="pointer-events-none absolute top-3.5 right-3.5 inline-flex items-center gap-1.5 rounded-full bg-white/92 px-2.5 py-1 font-mono text-[10px] uppercase tracking-[0.14em] text-[#111318]">
                    <span
                      aria-hidden="true"
                      className={`h-1.5 w-1.5 rounded-full ${isOngoing ? "bg-[#e85d1a]" : "bg-[#1e6f50]"}`}
                    />
                    <span>{project.status}</span>
                  </div>
                </div>

                <div className="mt-4 flex flex-col gap-1.5 border-b border-[#e2e0da] pb-5">
                  <div className="flex flex-wrap items-baseline justify-between gap-x-4 font-mono text-[10px] uppercase tracking-[0.14em] text-[#5a606c]">
                    <span>
                      <strong className="text-[#e85d1a]">{project.code}</strong> · {project.location}
                    </span>
                    <span className="tabular-nums">{project.dateLabel}</span>
                  </div>

                  <h4 className="font-display font-bold uppercase tracking-[-0.015em] text-2xl md:text-[1.75rem] leading-[1.04] text-[#111318]">
                    {project.title}
                  </h4>

                  <p className="text-sm text-[#5a606c] leading-[1.6] max-w-[58ch]">
                    {project.scope}
                  </p>
                </div>
              </article>
            );
          })}
        </div>

        {/* Clean Registration & Leadership Strip */}
        <div className="rounded-[4px] border border-[#e2e0da] bg-white p-7 md:p-10">
          <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between border-b border-[#e2e0da] pb-6">
            <div>
              <p className="font-mono text-[10px] uppercase tracking-[0.2em] text-[#e85d1a] mb-1.5">
                Verified Registration
              </p>
              <p className="font-mono text-xs md:text-sm text-[#111318] tabular-nums">
                DTI Business Name No. {COMPANY.dtiNumber} · {COMPANY.dtiScope}{" "}
                Scope · Valid {COMPANY.dtiValidity}
              </p>
            </div>
            <p className="font-mono text-[11px] uppercase tracking-[0.14em] text-[#5a606c]">
              Registered Owner:{" "}
              <span className="text-[#111318] font-medium">{COMPANY.registeredOwner}</span>
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-6 md:gap-8 pt-6">
            {LEADERSHIP.map((leader) => (
              <div key={leader.initials} className="flex items-center gap-4">
                <div
                  aria-hidden="true"
                  className="flex h-11 w-11 shrink-0 items-center justify-center rounded-[3px] border border-[#e2e0da] bg-[#f6f5f2] font-mono text-xs font-semibold tracking-[0.1em] text-[#111318]"
                >
                  {leader.initials}
                </div>
                <div>
                  <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-[#5a606c]">
                    {leader.role}
                  </p>
                  <p className="mt-0.5 font-display font-bold uppercase text-lg leading-tight text-[#111318]">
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
