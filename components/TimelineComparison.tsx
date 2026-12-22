"use client";

import React, { useCallback, useId, useMemo, useRef, useState } from "react";

interface ProjectMetric {
  label: string;
  value: string;
}

interface ProjectSpec {
  id: "ridgeview" | "northgate" | "pier4";
  name: string;
  typology: string;
  location: string;
  summary: string;
  beforeLabel: string;
  beforeSub: string;
  afterLabel: string;
  afterSub: string;
  elevationMark: string;
  coordinates: string;
  metrics: [ProjectMetric, ProjectMetric, ProjectMetric, ProjectMetric];
}

const PROJECTS: readonly ProjectSpec[] = [
  {
    id: "ridgeview",
    name: "Ridgeview Tower",
    typology: "28-Story Mixed-Use High-Rise",
    location: "Denver, CO",
    summary:
      "Continuous self-performed excavation, climbing core, and unitized triple-glazed curtain wall delivered under one schedule.",
    beforeLabel: "DAY 018 · EXCAVATION & REBAR",
    beforeSub: "-14m caisson pit · slurry wall active",
    afterLabel: "MONTH 22 · COMPLETED TOWER",
    afterSub: "108m curtain wall · dusk commissioning",
    elevationMark: "EL -14.0M / +108.4M",
    coordinates: "39.7392° N · 104.9903° W",
    metrics: [
      { value: "42,000 m²", label: "Gross Floor Area" },
      { value: "0", label: "Lost-Time Incidents" },
      { value: "14 Days Early", label: "Schedule Delta" },
      { value: "LEED Gold", label: "Certification" },
    ],
  },
  {
    id: "northgate",
    name: "Northgate Timber Hall",
    typology: "9-Story Mass-Timber Civic Hall",
    location: "Portland, OR",
    summary:
      "Hybrid post-tensioned concrete podium supporting CNC-milled glulam diagrids and a daylight-tuned civic atrium.",
    beforeLabel: "DAY 024 · MAT SLAB & ANCHORS",
    beforeSub: "Transfer plinth poured · glulam staging",
    afterLabel: "MONTH 19 · COMPLETED HALL",
    afterSub: "CLT roof trusses · public plaza open",
    elevationMark: "EL -6.5M / +41.2M",
    coordinates: "45.5152° N · 122.6784° W",
    metrics: [
      { value: "26,400 m²", label: "Gross Floor Area" },
      { value: "0", label: "Lost-Time Incidents" },
      { value: "9 Days Early", label: "Schedule Delta" },
      { value: "LEED Platinum", label: "Certification" },
    ],
  },
  {
    id: "pier4",
    name: "Pier 4 Seismic Exchange",
    typology: "Marine Transit & Substructure Hub",
    location: "Seattle, WA",
    summary:
      "Interlocked sheet-pile cofferdam and base-isolated marine deck engineered for 100-year coastal load cycles.",
    beforeLabel: "DAY 031 · COFFERDAM & PILES",
    beforeSub: "Sheet-pile bulkhead · tidal dewatering",
    afterLabel: "MONTH 24 · COMPLETED HUB",
    afterSub: "Base-isolated deck · coastal exchange",
    elevationMark: "EL -11.2M / +28.6M",
    coordinates: "47.6062° N · 122.3321° W",
    metrics: [
      { value: "31,800 m²", label: "Gross Floor Area" },
      { value: "0", label: "Lost-Time Incidents" },
      { value: "11 Days Early", label: "Schedule Delta" },
      { value: "Net Zero", label: "Operational Carbon" },
    ],
  },
] as const;

function ProjectSvgScene({
  projectId,
  mode,
  uid,
}: {
  projectId: ProjectSpec["id"];
  mode: "before" | "after";
  uid: string;
}) {
  const idPrefix = `${uid}-${projectId}-${mode}`;

  if (projectId === "ridgeview") {
    if (mode === "before") {
      return (
        <svg
          viewBox="0 0 1200 675"
          className="h-full w-full block"
          preserveAspectRatio="xMidYMid slice"
          aria-hidden="true"
        >
          <defs>
            <linearGradient id={`${idPrefix}-sky`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#1b222c" />
              <stop offset="55%" stopColor="#2c3645" />
              <stop offset="100%" stopColor="#46505e" />
            </linearGradient>
            <linearGradient id={`${idPrefix}-pit`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#20252d" />
              <stop offset="100%" stopColor="#111419" />
            </linearGradient>
            <pattern
              id={`${idPrefix}-rebar`}
              width="16"
              height="16"
              patternUnits="userSpaceOnUse"
            >
              <path
                d="M 16 0 L 0 0 0 16"
                fill="none"
                stroke="#8f5a38"
                strokeWidth="1.2"
                strokeOpacity="0.65"
              />
            </pattern>
            <pattern
              id={`${idPrefix}-grid`}
              width="60"
              height="60"
              patternUnits="userSpaceOnUse"
            >
              <path
                d="M 60 0 L 0 0 0 60"
                fill="none"
                stroke="#ffffff"
                strokeWidth="0.6"
                strokeOpacity="0.06"
              />
            </pattern>
          </defs>

          {/* Dawn overcast sky */}
          <rect width="1200" height="675" fill={`url(#${idPrefix}-sky)`} />
          <rect width="1200" height="675" fill={`url(#${idPrefix}-grid)`} />

          {/* Horizon light wash */}
          <ellipse cx="620" cy="390" rx="520" ry="110" fill="#d99b66" opacity="0.11" />

          {/* Distant city silhouette */}
          <g fill="#161b23" opacity="0.9">
            <rect x="0" y="290" width="90" height="170" />
            <rect x="85" y="245" width="76" height="215" />
            <rect x="175" y="310" width="95" height="150" />
            <rect x="280" y="275" width="60" height="185" />
            <rect x="860" y="265" width="84" height="195" />
            <rect x="955" y="220" width="92" height="240" />
            <rect x="1060" y="285" width="78" height="175" />
            <rect x="1140" y="315" width="70" height="145" />
          </g>

          {/* Left climbing tower crane */}
          <g stroke="#ff6b2b" strokeLinecap="square" fill="none">
            <rect x="330" y="110" width="24" height="390" strokeWidth="2.5" />
            {Array.from({ length: 13 }).map((_, i) => (
              <path
                key={i}
                d={`M330 ${110 + i * 30} L354 ${140 + i * 30} M354 ${110 + i * 30} L330 ${140 + i * 30}`}
                strokeWidth="1.4"
              />
            ))}
            {/* Jib */}
            <path d="M210 122 L650 122 L650 106 L210 106 Z" strokeWidth="2.2" />
            <path d="M342 74 L650 106 M342 74 L210 106 M342 74 L342 106" strokeWidth="1.8" />
            {Array.from({ length: 11 }).map((_, i) => (
              <path
                key={i}
                d={`M${220 + i * 40} 106 L${240 + i * 40} 122 L${260 + i * 40} 106`}
                strokeWidth="1.2"
              />
            ))}
            {/* Counterweight */}
            <rect x="214" y="122" width="44" height="20" fill="#2b313b" stroke="#ff6b2b" strokeWidth="1.5" />
            {/* Cab */}
            <rect x="354" y="120" width="18" height="18" fill="#181c23" stroke="#ff6b2b" strokeWidth="1.6" />
            {/* Hook cable */}
            <line x1="560" y1="122" x2="560" y2="388" stroke="#d9dce2" strokeWidth="1.4" strokeDasharray="5 3" />
            <rect x="546" y="388" width="28" height="10" fill="#ff6b2b" stroke="none" />
          </g>
          {/* Left crane aviation beacon */}
          <circle cx="342" cy="70" r="4" fill="#ff6b2b" />
          <circle cx="342" cy="70" r="12" fill="#ff6b2b" opacity="0.22" />

          {/* Right secondary crane */}
          <g stroke="#d97b43" strokeLinecap="square" fill="none" opacity="0.92">
            <rect x="810" y="185" width="18" height="315" strokeWidth="2" />
            {Array.from({ length: 10 }).map((_, i) => (
              <path
                key={i}
                d={`M810 ${185 + i * 31} L828 ${216 + i * 31} M828 ${185 + i * 31} L810 ${216 + i * 31}`}
                strokeWidth="1.2"
              />
            ))}
            <path d="M620 198 L930 198 L930 186 L620 186 Z" strokeWidth="1.8" />
            <path d="M819 160 L620 186 M819 160 L930 186 M819 160 L819 186" strokeWidth="1.4" />
            <line x1="685" y1="198" x2="685" y2="412" stroke="#b9c0cc" strokeWidth="1.2" strokeDasharray="4 3" />
          </g>
          <circle cx="819" cy="156" r="3.5" fill="#ff6b2b" />

          {/* Grade-level perimeter ground */}
          <rect x="0" y="452" width="1200" height="223" fill="#232830" />
          {/* Safety fencing along pit rim */}
          <line x1="160" y1="452" x2="1040" y2="452" stroke="#ff6b2b" strokeWidth="3" strokeDasharray="18 8" />
          <g fill="#ff6b2b">
            {[170, 260, 350, 440, 530, 620, 710, 800, 890, 980].map((x) => (
              <rect key={x} x={x} y="434" width="4" height="18" />
            ))}
          </g>

          {/* Excavated stepped pit cutaway */}
          <polygon points="150,452 1050,452 980,625 220,625" fill={`url(#${idPrefix}-pit)`} />
          {/* Soldier pile shoring walls */}
          <g>
            {Array.from({ length: 24 }).map((_, i) => (
              <rect
                key={i}
                x={205 + i * 33}
                y={452}
                width={10}
                height={145}
                fill="#353c48"
                stroke="#1c2027"
                strokeWidth="1"
              />
            ))}
          </g>
          {/* Horizontal tieback waler beams */}
          <rect x="180" y="488" width="840" height="8" fill="#525a67" />
          <rect x="200" y="532" width="800" height="8" fill="#464e5a" />

          {/* Rebar mat foundation slab */}
          <polygon points="240,575 960,575 985,625 215,625" fill="#2a2d33" stroke="#5c6370" strokeWidth="1.5" />
          <polygon points="240,575 960,575 985,625 215,625" fill={`url(#${idPrefix}-rebar)`} />

          {/* Core rebar starter cages */}
          <g stroke="#c07343" strokeWidth="1.6">
            {Array.from({ length: 10 }).map((_, i) => (
              <line key={i} x1={525 + i * 16} y1={430} x2={525 + i * 16} y2={585} />
            ))}
            {Array.from({ length: 6 }).map((_, i) => (
              <line key={i} x1={520} y1={452 + i * 24} x2={676} y2={452 + i * 24} strokeWidth="1" />
            ))}
          </g>
          {/* Concrete pump formwork starter block */}
          <rect x="515" y="542" width="170" height="44" fill="#4a5059" stroke="#7d8594" strokeWidth="1.2" />

          {/* Site depth dimension lines */}
          <g stroke="#e8c988" strokeWidth="1.2" opacity="0.85">
            <line x1="125" y1="452" x2="125" y2="620" />
            <line x1="115" y1="452" x2="135" y2="452" />
            <line x1="115" y1="620" x2="135" y2="620" />
          </g>
          <text
            x="108"
            y="540"
            fill="#e8c988"
            fontSize="13"
            fontFamily="monospace"
            textAnchor="end"
          >
            -14.0m
          </text>

          {/* Subtle excavation lamp cones */}
          <polygon points="354,122 250,590 480,590" fill="#ffd9a0" opacity="0.045" />
          <polygon points="819,198 640,590 920,590" fill="#ffd9a0" opacity="0.04" />

          {/* Ground foreground strata */}
          <rect x="0" y="625" width="1200" height="50" fill="#0d1015" />
        </svg>
      );
    }

    return (
      <svg
        viewBox="0 0 1200 675"
        className="h-full w-full block"
        preserveAspectRatio="xMidYMid slice"
        aria-hidden="true"
      >
        <defs>
          <linearGradient id={`${idPrefix}-sky`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#0a0f18" />
            <stop offset="48%" stopColor="#162133" />
            <stop offset="78%" stopColor="#2f3548" />
            <stop offset="100%" stopColor="#7a4c3b" />
          </linearGradient>
          <linearGradient id={`${idPrefix}-glass-l`} x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stopColor="#182436" />
            <stop offset="55%" stopColor="#263850" />
            <stop offset="100%" stopColor="#141e2c" />
          </linearGradient>
          <linearGradient id={`${idPrefix}-glass-r`} x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stopColor="#0e1622" />
            <stop offset="100%" stopColor="#1e2d40" />
          </linearGradient>
          <linearGradient id={`${idPrefix}-glow`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#f5d896" stopOpacity="0.9" />
            <stop offset="100%" stopColor="#e8a958" stopOpacity="0.4" />
          </linearGradient>
        </defs>

        {/* Twilight sky */}
        <rect width="1200" height="675" fill={`url(#${idPrefix}-sky)`} />
        <ellipse cx="600" cy="495" rx="640" ry="120" fill="#e89a5a" opacity="0.16" />

        {/* Subtle dusk stars */}
        <g fill="#f5f6f7" opacity="0.45">
          <circle cx="140" cy="80" r="1.2" />
          <circle cx="290" cy="54" r="1" />
          <circle cx="430" cy="112" r="1.1" />
          <circle cx="790" cy="68" r="1.3" />
          <circle cx="940" cy="96" r="1" />
          <circle cx="1075" cy="60" r="1.2" />
        </g>

        {/* Surrounding dusk context towers */}
        <g fill="#121822">
          <rect x="0" y="290" width="90" height="270" />
          <rect x="85" y="245" width="76" height="315" />
          <rect x="175" y="310" width="95" height="250" />
          <rect x="280" y="275" width="60" height="285" />
          <rect x="860" y="265" width="84" height="295" />
          <rect x="955" y="220" width="92" height="340" />
          <rect x="1060" y="285" width="78" height="275" />
          <rect x="1140" y="315" width="70" height="245" />
        </g>
        {/* Warm context windows */}
        <g fill="#e8c988" opacity="0.28">
          <rect x="102" y="270" width="12" height="5" />
          <rect x="128" y="296" width="18" height="5" />
          <rect x="195" y="340" width="22" height="4" />
          <rect x="975" y="255" width="16" height="5" />
          <rect x="1005" y="285" width="20" height="5" />
          <rect x="880" y="305" width="18" height="4" />
          <rect x="1082" y="325" width="14" height="5" />
        </g>

        {/* Completed Ridgeview Tower — Hero Architectural Silhouette */}
        {/* Podium */}
        <rect x="380" y="472" width="440" height="90" fill="#17202c" stroke="#3c4c63" strokeWidth="1" />
        <rect x="415" y="492" width="370" height="70" fill={`url(#${idPrefix}-glow)`} opacity="0.55" />
        <g stroke="#17202c" strokeWidth="4">
          <line x1="476" y1="490" x2="476" y2="562" />
          <line x1="538" y1="490" x2="538" y2="562" />
          <line x1="600" y1="490" x2="600" y2="562" />
          <line x1="662" y1="490" x2="662" y2="562" />
          <line x1="724" y1="490" x2="724" y2="562" />
        </g>

        {/* Main tower left facade (lit) */}
        <polygon points="480,82 615,62 615,472 480,472" fill={`url(#${idPrefix}-glass-l)`} />
        {/* Main tower right facade (shaded) */}
        <polygon points="615,62 722,94 722,472 615,472" fill={`url(#${idPrefix}-glass-r)`} />

        {/* Crown parapet halo */}
        <polygon points="480,82 615,62 722,94 722,108 615,78 480,96" fill="#2c3a4f" />
        <line x1="480" y1="82" x2="615" y2="62" stroke="#e8c988" strokeWidth="2.5" />
        <line x1="615" y1="62" x2="722" y2="94" stroke="#e8c988" strokeWidth="1.6" opacity="0.7" />
        {/* Aviation beacon */}
        <circle cx="615" cy="54" r="3.5" fill="#ff6b2b" />
        <circle cx="615" cy="54" r="14" fill="#ff6b2b" opacity="0.24" />

        {/* Horizontal illuminated floor plates (22 visible bands) */}
        {Array.from({ length: 22 }).map((_, i) => {
          const y = 104 + i * 16.5;
          const litLeft = i % 3 !== 1;
          const litRight = i % 4 === 0 || i % 5 === 2;
          return (
            <g key={i}>
              <line x1="480" y1={y} x2="615" y2={y - 7} stroke="#364860" strokeWidth="1" />
              <line x1="615" y1={y - 7} x2="722" y2={y + 8} stroke="#233042" strokeWidth="1" />
              {litLeft && (
                <polygon
                  points={`488,${y + 4} 608,${y - 2} 608,${y + 6} 488,${y + 11}`}
                  fill="#f2d89c"
                  opacity={0.18 + ((i * 7) % 5) * 0.08}
                />
              )}
              {litRight && (
                <polygon
                  points={`622,${y - 1} 714,${y + 12} 714,${y + 19} 622,${y + 6}`}
                  fill="#e8c988"
                  opacity={0.16 + ((i * 3) % 4) * 0.07}
                />
              )}
            </g>
          );
        })}

        {/* Vertical anodized mullions */}
        <g stroke="#506580" strokeWidth="1" opacity="0.55">
          {[506, 534, 562, 590].map((x) => (
            <line key={x} x1={x} y1={78 - (x - 480) * 0.14} x2={x} y2="472" />
          ))}
          {[642, 668, 695].map((x) => (
            <line key={x} x1={x} y1={68 + (x - 615) * 0.28} x2={x} y2="472" />
          ))}
        </g>

        {/* Plaza & street reflection */}
        <rect x="0" y="562" width="1200" height="113" fill="#0d121a" />
        <line x1="0" y1="562" x2="1200" y2="562" stroke="#364252" strokeWidth="1" />
        <polygon points="415,562 785,562 840,675 360,675" fill="#e8c988" opacity="0.08" />
        {/* Warm plaza bollards */}
        {[340, 405, 795, 860].map((x) => (
          <g key={x}>
            <rect x={x} y="544" width="4" height="18" fill="#1e2633" />
            <circle cx={x + 2} cy="544" r="2.5" fill="#e8c988" />
            <circle cx={x + 2} cy="544" r="11" fill="#e8c988" opacity="0.18" />
          </g>
        ))}

        {/* Architectural elevation datum */}
        <g stroke="#e8c988" strokeWidth="1.2" opacity="0.78">
          <line x1="1075" y1="62" x2="1075" y2="562" />
          <line x1="1065" y1="62" x2="1085" y2="62" />
          <line x1="1065" y1="562" x2="1085" y2="562" />
        </g>
        <text x="1092" y="316" fill="#e8c988" fontSize="13" fontFamily="monospace">
          +108.4m
        </text>
      </svg>
    );
  }

  if (projectId === "northgate") {
    if (mode === "before") {
      return (
        <svg
          viewBox="0 0 1200 675"
          className="h-full w-full block"
          preserveAspectRatio="xMidYMid slice"
          aria-hidden="true"
        >
          <defs>
            <linearGradient id={`${idPrefix}-sky`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#1e2629" />
              <stop offset="100%" stopColor="#3c4648" />
            </linearGradient>
          </defs>
          <rect width="1200" height="675" fill={`url(#${idPrefix}-sky)`} />
          {/* Evergreen ridge background */}
          <polygon points="0,420 180,350 380,395 620,335 880,385 1200,320 1200,500 0,500" fill="#182021" />

          {/* Crawler crane hoisting glulam timber beam */}
          <g stroke="#ff6b2b" strokeWidth="2.5" fill="none">
            <line x1="360" y1="455" x2="540" y2="120" />
            <line x1="382" y1="455" x2="554" y2="128" />
            {Array.from({ length: 10 }).map((_, i) => (
              <line
                key={i}
                x1={370 + i * 17}
                y1={440 - i * 32}
                x2={392 + i * 17}
                y2={415 - i * 30}
                strokeWidth="1.3"
              />
            ))}
            <line x1="548" y1="124" x2="720" y2="290" stroke="#d9dce2" strokeWidth="1.3" strokeDasharray="5 3" />
          </g>
          {/* Hoisted glulam beam */}
          <rect x="610" y="286" width="220" height="22" transform="rotate(-3 720 297)" fill="#8c6239" stroke="#d4a36a" strokeWidth="1.2" />
          {/* Crawler tracks */}
          <rect x="290" y="452" width="128" height="28" rx="12" fill="#2c3138" stroke="#6d7682" strokeWidth="2" />
          <rect x="315" y="416" width="76" height="36" fill="#ff6b2b" />

          {/* Ground */}
          <rect x="0" y="480" width="1200" height="195" fill="#1f2428" />
          {/* Post-tensioned concrete mat plinth */}
          <rect x="170" y="468" width="880" height="44" fill="#464d56" stroke="#7c8591" strokeWidth="1.5" />
          {/* Steel knife-plate column anchor grid */}
          {Array.from({ length: 9 }).map((_, i) => (
            <g key={i}>
              <rect x={225 + i * 96} y="438" width="14" height="30" fill="#6f7885" />
              <rect x={220 + i * 96} y="462" width="24" height="8" fill="#ff6b2b" />
            </g>
          ))}
          {/* Glulam staging stacks */}
          <g fill="#7d5834" stroke="#b5834d" strokeWidth="1">
            <rect x="190" y="538" width="210" height="14" />
            <rect x="190" y="556" width="210" height="14" />
            <rect x="190" y="574" width="210" height="14" />
            <rect x="780" y="544" width="230" height="14" />
            <rect x="780" y="562" width="230" height="14" />
          </g>
          {/* Excavation trench */}
          <polygon points="440,512 760,512 730,612 470,612" fill="#121519" stroke="#454d58" strokeWidth="1.5" />
          <rect x="0" y="612" width="1200" height="63" fill="#0d1014" />
        </svg>
      );
    }

    return (
      <svg
        viewBox="0 0 1200 675"
        className="h-full w-full block"
        preserveAspectRatio="xMidYMid slice"
        aria-hidden="true"
      >
        <defs>
          <linearGradient id={`${idPrefix}-sky`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#101824" />
            <stop offset="62%" stopColor="#263242" />
            <stop offset="100%" stopColor="#6f4f3c" />
          </linearGradient>
          <linearGradient id={`${idPrefix}-warm`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#f2c982" stopOpacity="0.88" />
            <stop offset="100%" stopColor="#b8763e" stopOpacity="0.55" />
          </linearGradient>
        </defs>
        <rect width="1200" height="675" fill={`url(#${idPrefix}-sky)`} />
        <polygon points="0,420 180,350 380,395 620,335 880,385 1200,320 1200,500 0,500" fill="#141c24" />

        {/* Completed wide sawtooth mass-timber civic hall */}
        <polygon points="150,260 330,190 330,260 510,190 510,260 690,190 690,260 870,190 870,260 1050,190 1050,278 150,278" fill="#2b211a" stroke="#e8c988" strokeWidth="1.5" />
        {/* Clerestory glowing sawtooth glass */}
        {[150, 330, 510, 690, 870].map((x) => (
          <polygon key={x} points={`${x + 165},200 ${x + 178},200 ${x + 178},256 ${x + 165},256`} fill="#f5d896" opacity="0.8" />
        ))}
        {/* Main illuminated timber atrium facade */}
        <rect x="170" y="278" width="860" height="202" fill={`url(#${idPrefix}-warm)`} opacity="0.82" />
        {/* Deep concrete podium base */}
        <rect x="145" y="468" width="910" height="44" fill="#2d333b" />
        {/* Vertical glulam brise-soleil fins */}
        <g stroke="#291d14" strokeWidth="10">
          {Array.from({ length: 16 }).map((_, i) => (
            <line key={i} x1={196 + i * 54} y1={278} x2={196 + i * 54} y2={468} />
          ))}
        </g>
        {/* Horizontal floor slabs */}
        <line x1="170" y1="342" x2="1030" y2="342" stroke="#1e1712" strokeWidth="6" />
        <line x1="170" y1="406" x2="1030" y2="406" stroke="#1e1712" strokeWidth="6" />

        {/* Civic reflecting pool & plaza */}
        <rect x="0" y="512" width="1200" height="163" fill="#0d131b" />
        <rect x="240" y="542" width="720" height="84" fill="#172330" stroke="#314152" strokeWidth="1" />
        <rect x="260" y="548" width="680" height="72" fill="#e8c988" opacity="0.16" />
      </svg>
    );
  }

  // pier4
  if (mode === "before") {
    return (
      <svg
        viewBox="0 0 1200 675"
        className="h-full w-full block"
        preserveAspectRatio="xMidYMid slice"
        aria-hidden="true"
      >
        <defs>
          <linearGradient id={`${idPrefix}-sky`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#17202b" />
            <stop offset="100%" stopColor="#354454" />
          </linearGradient>
        </defs>
        <rect width="1200" height="675" fill={`url(#${idPrefix}-sky)`} />
        {/* Tidal harbor water */}
        <rect x="0" y="392" width="1200" height="283" fill="#132230" />
        <g stroke="#4e6a82" strokeWidth="1" opacity="0.4">
          <line x1="20" y1="422" x2="210" y2="422" />
          <line x1="940" y1="438" x2="1170" y2="438" />
          <line x1="60" y1="478" x2="240" y2="478" />
          <line x1="980" y1="510" x2="1150" y2="510" />
        </g>

        {/* Derrick barge crane */}
        <rect x="70" y="396" width="190" height="34" fill="#2b313a" stroke="#626d7a" strokeWidth="1.5" />
        <rect x="112" y="366" width="54" height="30" fill="#ff6b2b" />
        <line x1="150" y1="366" x2="310" y2="132" stroke="#ff6b2b" strokeWidth="3" />
        <line x1="310" y1="132" x2="390" y2="392" stroke="#cfd5de" strokeWidth="1.4" strokeDasharray="5 3" />

        {/* Sheet-pile cofferdam bulkhead */}
        <rect x="290" y="355" width="620" height="225" fill="#1b2128" stroke="#6b7480" strokeWidth="2" />
        <g fill="#353d48" stroke="#1f252d" strokeWidth="1">
          {Array.from({ length: 30 }).map((_, i) => (
            <rect key={i} x={294 + i * 20.5} y="355" width="12" height="170" />
          ))}
        </g>
        {/* Cofferdam safety rail */}
        <line x1="290" y1="348" x2="910" y2="348" stroke="#ff6b2b" strokeWidth="3" strokeDasharray="16 8" />

        {/* Dewatered marine caisson pile caps */}
        <rect x="330" y="518" width="540" height="72" fill="#23282e" />
        {[375, 485, 595, 705, 815].map((x) => (
          <g key={x}>
            <rect x={x - 24} y="435" width="48" height="90" fill="#4f5761" stroke="#858e9b" strokeWidth="1.2" />
            <line x1={x - 14} y1="398" x2={x - 14} y2="435" stroke="#c07343" strokeWidth="2" />
            <line x1={x} y1="392" x2={x} y2="435" stroke="#c07343" strokeWidth="2" />
            <line x1={x + 14} y1="398" x2={x + 14} y2="435" stroke="#c07343" strokeWidth="2" />
          </g>
        ))}

        {/* Tidal gauge marker */}
        <line x1="948" y1="345" x2="948" y2="540" stroke="#e8c988" strokeWidth="1.4" />
        <text x="962" y="405" fill="#e8c988" fontSize="13" fontFamily="monospace">
          MHW +3.4m
        </text>
        <text x="962" y="518" fill="#e8c988" fontSize="13" fontFamily="monospace">
          -11.2m
        </text>
      </svg>
    );
  }

  return (
    <svg
      viewBox="0 0 1200 675"
      className="h-full w-full block"
      preserveAspectRatio="xMidYMid slice"
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={`${idPrefix}-sky`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#0a1019" />
          <stop offset="55%" stopColor="#1b2b3d" />
          <stop offset="100%" stopColor="#5e524a" />
        </linearGradient>
      </defs>
      <rect width="1200" height="675" fill={`url(#${idPrefix}-sky)`} />
      {/* Calm dusk water */}
      <rect x="0" y="440" width="1200" height="235" fill="#0d1926" />

      {/* Completed base-isolated coastal exchange structure */}
      {/* Marine concrete piers */}
      {[320, 480, 640, 800, 960].map((x) => (
        <rect key={x} x={x - 16} y="410" width="32" height="100" fill="#2c3542" />
      ))}
      {/* Base-isolated deck beam */}
      <rect x="190" y="394" width="840" height="24" fill="#3b4554" stroke="#6c7b90" strokeWidth="1" />
      {/* Illuminated concourse glass volume */}
      <rect x="220" y="294" width="780" height="100" fill="#e8c988" opacity="0.52" />
      <g stroke="#1b2532" strokeWidth="5">
        {Array.from({ length: 13 }).map((_, i) => (
          <line key={i} x1={260 + i * 60} y1="294" x2={260 + i * 60} y2="394" />
        ))}
      </g>
      {/* Dynamic wave-arched cantilevered steel roof */}
      <path
        d="M140 294 Q 370 198 610 264 T 1065 248 L 1065 276 Q 820 290 600 282 T 140 314 Z"
        fill="#1e2734"
        stroke="#e8c988"
        strokeWidth="1.6"
      />
      {/* Tension cables from twin coastal masts */}
      <g stroke="#8ea0b5" strokeWidth="1.2" opacity="0.72">
        <line x1="420" y1="108" x2="220" y2="278" />
        <line x1="420" y1="108" x2="320" y2="245" />
        <line x1="420" y1="108" x2="540" y2="248" />
        <line x1="780" y1="108" x2="620" y2="262" />
        <line x1="780" y1="108" x2="890" y2="256" />
        <line x1="780" y1="108" x2="1030" y2="252" />
      </g>
      <rect x="412" y="108" width="16" height="300" fill="#2c3747" />
      <rect x="772" y="108" width="16" height="300" fill="#2c3747" />
      <circle cx="420" cy="102" r="3.5" fill="#ff6b2b" />
      <circle cx="780" cy="102" r="3.5" fill="#ff6b2b" />

      {/* Warm water reflection ribbons */}
      <g fill="#e8c988" opacity="0.16">
        <rect x="240" y="458" width="740" height="8" rx="4" />
        <rect x="280" y="486" width="660" height="6" rx="3" opacity="0.7" />
        <rect x="330" y="516" width="540" height="5" rx="2.5" opacity="0.45" />
      </g>
    </svg>
  );
}

export function TimelineComparison() {
  const uid = useId().replace(/:/g, "");
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const [activeId, setActiveId] = useState<ProjectSpec["id"]>("ridgeview");
  const [split, setSplit] = useState<number>(48);

  const activeProject = useMemo(
    () => PROJECTS.find((p) => p.id === activeId) ?? PROJECTS[0],
    [activeId]
  );

  const handleProjectKeyDown = useCallback(
    (e: React.KeyboardEvent<HTMLDivElement>) => {
      const idx = PROJECTS.findIndex((p) => p.id === activeId);
      let nextIdx = -1;
      if (e.key === "ArrowRight") {
        nextIdx = (idx + 1) % PROJECTS.length;
      } else if (e.key === "ArrowLeft") {
        nextIdx = (idx - 1 + PROJECTS.length) % PROJECTS.length;
      } else if (e.key === "Home") {
        nextIdx = 0;
      } else if (e.key === "End") {
        nextIdx = PROJECTS.length - 1;
      }
      if (nextIdx >= 0) {
        e.preventDefault();
        setActiveId(PROJECTS[nextIdx].id);
        tabRefs.current[nextIdx]?.focus();
      }
    },
    [activeId]
  );

  return (
    <section
      id="timeline"
      aria-labelledby="timeline-heading"
      className="relative bg-slate-deep text-ink-light py-24 md:py-32 border-t border-slate-line"
    >
      <div className="mx-auto max-w-7xl px-6 md:px-10">
        {/* Header Row */}
        <div className="flex flex-col gap-8 lg:flex-row lg:items-end lg:justify-between mb-12">
          <div className="max-w-2xl">
            <p className="font-mono text-xs uppercase tracking-[0.2em] text-safety mb-4">
              Act 04 · Built Comparison
            </p>
            <h2
              id="timeline-heading"
              className="font-display font-extrabold uppercase tracking-[-0.02em] leading-[0.9] text-[clamp(2.6rem,6vw,5.2rem)] text-ink-light"
            >
              Twenty-two months, pit to skyline
            </h2>
            <p className="mt-5 text-base md:text-lg text-ink-light-muted leading-[1.55] max-w-[58ch]">
              Drag across the frame or use arrow keys to measure raw foundation
              excavation against the commissioned structure.
            </p>
          </div>

          {/* 3-Project Switcher */}
          <div
            role="tablist"
            aria-label="Select construction project comparison"
            onKeyDown={handleProjectKeyDown}
            className="flex flex-wrap gap-2"
          >
            {PROJECTS.map((project, index) => {
              const isSelected = project.id === activeId;
              return (
                <button
                  key={project.id}
                  ref={(el) => {
                    tabRefs.current[index] = el;
                  }}
                  id={`tab-${project.id}`}
                  role="tab"
                  type="button"
                  aria-selected={isSelected}
                  aria-controls={`panel-${project.id}`}
                  tabIndex={isSelected ? 0 : -1}
                  onClick={() => setActiveId(project.id)}
                  className={`px-4 py-2.5 text-xs font-mono uppercase tracking-[0.12em] border transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-safety ${
                    isSelected
                      ? "bg-safety text-ink-dark border-safety font-semibold"
                      : "bg-slate-surface text-ink-light-muted border-slate-line hover:text-ink-light hover:border-ink-light-muted"
                  }`}
                >
                  {project.name}
                </button>
              );
            })}
          </div>
        </div>

        {/* Comparison Viewport */}
        <div
          id={`panel-${activeProject.id}`}
          role="tabpanel"
          aria-labelledby={`tab-${activeProject.id}`}
          className="border border-slate-line bg-obsidian"
        >
          {/* Top Metadata Bar */}
          <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 md:px-6 border-b border-slate-line text-[11px] font-mono uppercase tracking-[0.14em] text-ink-light-muted">
            <div className="flex items-center gap-3">
              <span className="inline-block h-2 w-2 rounded-full bg-safety" aria-hidden="true" />
              <span className="text-ink-light font-medium">{activeProject.name}</span>
              <span className="hidden sm:inline text-slate-line">/</span>
              <span className="hidden sm:inline">{activeProject.typology}</span>
            </div>
            <div className="flex items-center gap-4 tabular-nums">
              <span className="hidden md:inline">{activeProject.elevationMark}</span>
              <span>{activeProject.location}</span>
            </div>
          </div>

          {/* Interactive Split-Screen Frame */}
          <div className="relative aspect-[16/10] md:aspect-[16/9] w-full overflow-hidden select-none bg-obsidian touch-pan-y">
            {/* After Layer (Full Width Underneath) */}
            <div className="absolute inset-0">
              <ProjectSvgScene
                projectId={activeProject.id}
                mode="after"
                uid={uid}
              />
            </div>

            {/* Before Layer (Clipped via Hardware Inset) */}
            <div
              className="absolute inset-0 will-change-[clip-path]"
              style={{ clipPath: `inset(0 ${100 - split}% 0 0)` }}
            >
              <ProjectSvgScene
                projectId={activeProject.id}
                mode="before"
                uid={uid}
              />
            </div>

            {/* Corner State Labels */}
            <div
              className={`pointer-events-none absolute top-4 left-4 md:top-6 md:left-6 max-w-[44%] transition-opacity duration-200 ${
                split < 16 ? "opacity-0" : "opacity-100"
              }`}
            >
              <div className="inline-block bg-obsidian/85 backdrop-blur-sm border border-slate-line px-3 py-2">
                <p className="font-mono text-[10px] md:text-xs font-medium uppercase tracking-[0.14em] text-safety">
                  {activeProject.beforeLabel}
                </p>
                <p className="hidden sm:block text-xs text-ink-light-muted mt-0.5">
                  {activeProject.beforeSub}
                </p>
              </div>
            </div>

            <div
              className={`pointer-events-none absolute top-4 right-4 md:top-6 md:right-6 text-right max-w-[44%] transition-opacity duration-200 ${
                split > 84 ? "opacity-0" : "opacity-100"
              }`}
            >
              <div className="inline-block bg-obsidian/85 backdrop-blur-sm border border-slate-line px-3 py-2">
                <p className="font-mono text-[10px] md:text-xs font-medium uppercase tracking-[0.14em] text-amber">
                  {activeProject.afterLabel}
                </p>
                <p className="hidden sm:block text-xs text-ink-light-muted mt-0.5">
                  {activeProject.afterSub}
                </p>
              </div>
            </div>

            {/* Bottom Coordinate Watermark */}
            <div className="pointer-events-none hidden sm:flex absolute bottom-4 left-6 right-6 justify-between font-mono text-[10px] uppercase tracking-[0.16em] text-ink-light/70">
              <span>{activeProject.coordinates}</span>
              <span className="tabular-nums">SPLIT {String(split).padStart(2, "0")}%</span>
            </div>

            {/* Accessible Native Range Input Overlay (drives click, drag & keyboard) */}
            <input
              type="range"
              min={0}
              max={100}
              step={1}
              value={split}
              onChange={(e) => setSplit(Number(e.target.value))}
              aria-label={`Compare excavation phase and completed ${activeProject.name}`}
              aria-valuetext={`${split}% excavation view, ${100 - split}% completed structure`}
              className="peer absolute inset-0 z-20 h-full w-full cursor-ew-resize opacity-0 touch-pan-y"
            />

            {/* Visual Safety-Orange Divider Line & Handle */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-y-0 z-10 w-0.5 bg-safety -translate-x-1/2"
              style={{ left: `${split}%` }}
            >
              <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 flex h-12 w-12 items-center justify-center rounded-full bg-safety text-ink-dark shadow-[0_6px_24px_rgba(0,0,0,0.45)] border-2 border-obsidian transition-transform duration-150">
                <svg
                  width="22"
                  height="22"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.5"
                  strokeLinecap="square"
                  strokeLinejoin="miter"
                >
                  <path d="M9 7l-5 5 5 5" />
                  <path d="M15 7l5 5-5 5" />
                </svg>
              </div>
            </div>

            {/* Mirror keyboard focus ring directly onto the frame when range input is focused */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 z-30 opacity-0 peer-focus-visible:opacity-100 ring-2 ring-inset ring-safety"
            />
          </div>

          {/* Quick Jump Control & Summary Bar */}
          <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between px-4 py-4 md:px-6 border-t border-slate-line bg-slate-deep/60">
            <p className="text-sm text-ink-light-muted max-w-[60ch]">
              {activeProject.summary}
            </p>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setSplit(100)}
                className="px-3 py-1.5 font-mono text-[11px] uppercase tracking-[0.12em] border border-slate-line text-ink-light-muted hover:text-ink-light hover:border-safety transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-safety"
              >
                Pit Only
              </button>
              <button
                type="button"
                onClick={() => setSplit(50)}
                className="px-3 py-1.5 font-mono text-[11px] uppercase tracking-[0.12em] border border-slate-line text-ink-light-muted hover:text-ink-light hover:border-safety transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-safety"
              >
                50 / 50
              </button>
              <button
                type="button"
                onClick={() => setSplit(0)}
                className="px-3 py-1.5 font-mono text-[11px] uppercase tracking-[0.12em] border border-slate-line text-ink-light-muted hover:text-ink-light hover:border-safety transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-safety"
              >
                Completed
              </button>
            </div>
          </div>

          {/* Tabular KPI Strip */}
          <dl className="grid grid-cols-2 lg:grid-cols-4 border-t border-slate-line divide-y lg:divide-y-0 divide-x divide-slate-line bg-obsidian">
            {activeProject.metrics.map((metric) => (
              <div key={metric.label} className="px-5 py-6 md:px-7">
                <dt className="font-mono text-[11px] uppercase tracking-[0.16em] text-ink-light-muted">
                  {metric.label}
                </dt>
                <dd className="mt-2 font-mono text-2xl md:text-3xl font-medium tracking-[-0.02em] text-ink-light tabular-nums">
                  {metric.value}
                </dd>
              </div>
            ))}
          </dl>
        </div>
      </div>
    </section>
  );
}
