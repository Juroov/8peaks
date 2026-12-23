"use client";

import React, { useCallback, useMemo, useRef, useState } from "react";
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

export function CapabilitiesSection() {
  const [activeFilter, setActiveFilter] = useState<FilterValue>("ALL");
  const filterTabRefs = useRef<Array<HTMLButtonElement | null>>([]);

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

  return (
    <section
      id="services"
      aria-labelledby="services-heading"
      className="relative bg-obsidian text-ink-light border-t border-slate-line py-24 md:py-32"
    >
      <div className="mx-auto max-w-7xl px-6 md:px-10">
        {/* Top Block: Core Services (01-06) */}
        <div className="flex flex-col gap-6 lg:flex-row lg:items-end lg:justify-between mb-12">
          <div className="max-w-2xl">
            <p className="font-mono text-xs uppercase tracking-[0.2em] text-safety mb-4">
              Capabilities · Core Disciplines
            </p>
            <h2
              id="services-heading"
              className="font-display font-extrabold uppercase tracking-[-0.02em] leading-[0.9] text-[clamp(2.6rem,6vw,5.2rem)] text-ink-light"
            >
              Built for field execution
            </h2>
            <p className="mt-5 text-base md:text-lg text-ink-light-muted leading-[1.55] max-w-[60ch]">
              {COMPANY.deliveryFocus}
            </p>
          </div>
          <div className="font-mono text-xs uppercase tracking-[0.14em] text-ink-light-muted border border-slate-line bg-slate-deep px-4 py-2.5 tabular-nums self-start lg:self-end">
            {COMPANY.sectors.join(" · ")}
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 border border-slate-line bg-slate-line gap-px mb-24">
          {CORE_SERVICES.map((service) => (
            <article
              key={service.number}
              className="group bg-obsidian p-6 md:p-8 flex flex-col justify-between min-h-[210px] hover:bg-slate-deep transition-colors"
            >
              <div>
                <div className="flex items-center justify-between gap-3 mb-5">
                  <span className="inline-flex items-center justify-center px-2.5 py-1 bg-amber text-ink-dark font-mono text-xs font-semibold tabular-nums tracking-[0.1em]">
                    {service.number}
                  </span>
                  <span className="font-mono text-[11px] uppercase tracking-[0.16em] text-ink-light-muted border border-slate-line px-2.5 py-1">
                    {service.category}
                  </span>
                </div>
                <h3 className="font-display font-bold uppercase tracking-[-0.01em] text-2xl md:text-[1.75rem] leading-[1.05] text-ink-light">
                  {service.title}
                </h3>
                <p className="mt-3 text-sm md:text-[0.95rem] text-ink-light-muted leading-[1.6]">
                  {service.summary}
                </p>
              </div>
              <div
                aria-hidden="true"
                className="mt-6 h-px w-full bg-slate-line relative overflow-hidden"
              >
                <span className="block h-full w-0 bg-safety transition-all duration-300 group-hover:w-full" />
              </div>
            </article>
          ))}
        </div>

        {/* Middle Block: Selected 2025-2026 Philippine Project Portfolio */}
        <div
          id="projects"
          className="flex flex-col gap-8 lg:flex-row lg:items-end lg:justify-between mb-10"
        >
          <div className="max-w-2xl">
            <p className="font-mono text-xs uppercase tracking-[0.2em] text-amber mb-3">
              2025 – 2026 Track Record · {COMPANY.country}
            </p>
            <h3 className="font-display font-extrabold uppercase tracking-[-0.02em] leading-[0.92] text-[clamp(2rem,4.5vw,3.6rem)] text-ink-light">
              Selected Philippine projects
            </h3>
            <p className="mt-3 text-sm md:text-base text-ink-light-muted max-w-[58ch]">
              Active and completed civil, building, and solar PV site deliveries
              across Luzon and Mindanao.
            </p>
          </div>

          <div
            role="tablist"
            aria-label="Filter projects by sector"
            onKeyDown={handleFilterKeyDown}
            className="flex flex-wrap gap-2"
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
                  className={`px-3.5 py-2 font-mono text-xs uppercase tracking-[0.12em] border transition-colors cursor-pointer tabular-nums focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-safety ${
                    isSelected
                      ? "bg-safety text-ink-dark border-safety font-semibold"
                      : "bg-slate-deep text-ink-light-muted border-slate-line hover:text-ink-light hover:border-ink-light-muted"
                  }`}
                >
                  {option.label} ({counts[option.value]})
                </button>
              );
            })}
          </div>
        </div>

        <div
          id="project-portfolio-panel"
          role="tabpanel"
          aria-live="polite"
          className="grid grid-cols-1 md:grid-cols-2 border border-slate-line bg-slate-line gap-px mb-20"
        >
          {visibleProjects.map((project, index) => {
            const isOngoing = project.status === "Ongoing";
            const isPriorityCard = index < 4;
            return (
              <article
                key={project.code}
                className="group bg-slate-deep flex flex-col justify-between overflow-hidden"
              >
                {/* Real Extracted Field Photograph */}
                <div className="relative aspect-[16/10] w-full overflow-hidden border-b border-slate-line bg-slate-surface">
                  <Image
                    src={project.image}
                    alt={`${project.title} — ${project.location}`}
                    fill
                    sizes="(max-width: 768px) 100vw, 620px"
                    loading={isPriorityCard ? "eager" : "lazy"}
                    decoding={isPriorityCard ? "sync" : "async"}
                    className="object-cover object-center transition-transform duration-500 motion-safe:group-hover:scale-[1.03]"
                  />
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-0 bg-gradient-to-t from-obsidian/80 via-obsidian/15 to-obsidian/35"
                  />
                  <div className="absolute top-3.5 left-4 right-4 flex flex-wrap items-center justify-between gap-2">
                    <div className="inline-flex items-center gap-2 bg-obsidian/85 backdrop-blur-sm border border-slate-line px-2.5 py-1">
                      <span className="font-mono text-xs font-semibold tabular-nums text-amber">
                        {project.code}
                      </span>
                      <span className="text-slate-line" aria-hidden="true">
                        /
                      </span>
                      <span className="font-mono text-[10px] uppercase tracking-[0.14em] text-ink-light">
                        {project.category}
                      </span>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <span className="font-mono text-[10px] uppercase tracking-[0.14em] px-2 py-0.5 border border-slate-line text-ink-light bg-obsidian/85 backdrop-blur-sm">
                        {project.region}
                      </span>
                      <span
                        className={`font-mono text-[10px] uppercase tracking-[0.14em] px-2 py-0.5 font-semibold ${
                          isOngoing
                            ? "bg-safety text-ink-dark"
                            : "bg-amber text-ink-dark"
                        }`}
                      >
                        {project.status}
                      </span>
                    </div>
                  </div>
                </div>

                <div className="p-6 md:p-7 flex flex-1 flex-col justify-between gap-5">
                  <div>
                    <h4 className="font-display font-bold uppercase tracking-[-0.01em] text-xl md:text-2xl leading-[1.08] text-ink-light">
                      {project.title}
                    </h4>

                    <div className="mt-2.5 flex flex-wrap items-center gap-x-4 gap-y-1 font-mono text-[11px] uppercase tracking-[0.1em] text-ink-light-muted">
                      <span>{project.location}</span>
                      <span className="text-slate-line" aria-hidden="true">
                        •
                      </span>
                      <span className="tabular-nums text-ink-light/85">
                        {project.dateLabel}
                      </span>
                    </div>

                    <p className="mt-4 text-sm text-ink-light-muted leading-[1.55]">
                      {project.scope}
                    </p>
                  </div>

                  {project.highlights.length > 0 && (
                    <ul className="flex flex-wrap gap-1.5 pt-4 border-t border-slate-line/80">
                      {project.highlights.map((item) => (
                        <li
                          key={item}
                          className="font-mono text-[10px] uppercase tracking-[0.08em] px-2.5 py-1 bg-obsidian border border-slate-line text-ink-light-muted"
                        >
                          {item}
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </article>
            );
          })}
        </div>

        {/* Bottom Strip: DTI Registration & Field Leadership */}
        <div className="border border-slate-line bg-slate-deep">
          <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between px-6 py-5 border-b border-slate-line bg-obsidian">
            <div>
              <p className="font-mono text-[10px] uppercase tracking-[0.18em] text-safety mb-1">
                Verified Registration
              </p>
              <p className="font-mono text-xs md:text-sm text-ink-light tabular-nums tracking-[0.06em]">
                DTI Business Name No. {COMPANY.dtiNumber} · {COMPANY.dtiScope}{" "}
                Scope · Valid {COMPANY.dtiValidity}
              </p>
            </div>
            <div className="font-mono text-[11px] uppercase tracking-[0.12em] text-ink-light-muted">
              Registered Owner: {COMPANY.registeredOwner}
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 divide-y md:divide-y-0 md:divide-x divide-slate-line">
            {LEADERSHIP.map((leader) => (
              <div key={leader.initials} className="px-6 py-6 flex items-center gap-4">
                <div
                  aria-hidden="true"
                  className="flex h-12 w-12 shrink-0 items-center justify-center border border-amber bg-obsidian font-mono text-sm font-semibold tracking-[0.08em] text-amber"
                >
                  {leader.initials}
                </div>
                <div>
                  <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-ink-light-muted">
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
