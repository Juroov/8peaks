"use client";

import React, { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import Image from "next/image";

interface ProjectMetric {
  label: string;
  value: string;
}

interface ProjectSpec {
  id: "pccp" | "building" | "mspv";
  name: string;
  typology: string;
  location: string;
  summary: string;
  beforeLabel: string;
  beforeSub: string;
  beforePhoto: string;
  beforeAlt: string;
  beforePosition: string;
  afterLabel: string;
  afterSub: string;
  afterPhoto: string;
  afterAlt: string;
  afterPosition: string;
  scopeTag: string;
  regionTag: string;
  metrics: [ProjectMetric, ProjectMetric, ProjectMetric, ProjectMetric];
}

const PROJECTS: readonly ProjectSpec[] = [
  {
    id: "pccp",
    name: "MDC Cross Road PCCP & Drainage",
    typology: "Civil Works · Roadway & Gutter",
    location: "Plaridel, Bulacan",
    summary:
      "Subbase placement, grading, compaction, steel reinforcement, and formwork leading into finished PCCP concrete pavement and roadside drainage gutter.",
    beforeLabel: "STAGE 01 · SUBBASE & FORMWORK",
    beforeSub: "Graded subbase · rebar & gutter trench",
    beforePhoto: "/projects/pccp-progress.jpg",
    beforeAlt: "8PEAKS crew spreading road base aggregate and rebar work along MDC Cross Road in Plaridel, Bulacan",
    beforePosition: "object-[50%_58%]",
    afterLabel: "STAGE 02 · COMPLETED PCCP",
    afterSub: "Jointed concrete lane · drainage gutter",
    afterPhoto: "/projects/pccp-completed.jpg",
    afterAlt: "Completed Portland Cement Concrete Pavement roadway and drainage curb in Plaridel, Bulacan",
    afterPosition: "object-[50%_56%]",
    scopeTag: "CIVIL WORKS · PCCP",
    regionTag: "LUZON · AUGUST 2025",
    metrics: [
      { value: "Bulacan", label: "Location" },
      { value: "Civil Works", label: "Sector" },
      { value: "Aug 2025 · Done", label: "Date / Status" },
      { value: "DTI National", label: "Registration Scope" },
    ],
  },
  {
    id: "building",
    name: "Three-Storey RC Building",
    typology: "Building Construction · RC & CHB",
    location: "General Mariano Alvarez, Cavite",
    summary:
      "Reinforced-concrete structural framing, steel reinforcement, metal-deck slab preparation, CHB masonry, scaffolding, and exterior plastering along Congressional Road.",
    beforeLabel: "STAGE 01 · FRAME & METAL DECK",
    beforeSub: "RC columns · rebar & deck staging",
    beforePhoto: "/projects/building-rebar.jpg",
    beforeAlt: "Slab rebar reinforcement and galvanized metal decking on the three-storey building in GMA, Cavite",
    beforePosition: "object-center",
    afterLabel: "STAGE 02 · PLASTERED STRUCTURE",
    afterSub: "3-storey RC frame · CHB masonry finish",
    afterPhoto: "/projects/building-masonry.jpg",
    afterAlt: "Three-storey CHB masonry and plastering progress with exterior scaffolding in GMA, Cavite",
    afterPosition: "object-center",
    scopeTag: "BUILDING · RC FRAME",
    regionTag: "LUZON · ONGOING",
    metrics: [
      { value: "GMA, Cavite", label: "Location" },
      { value: "Building", label: "Sector" },
      { value: "Ongoing", label: "Date / Status" },
      { value: "DTI National", label: "Registration Scope" },
    ],
  },
  {
    id: "mspv",
    name: "MSPV Solar Farm & Grouting",
    typology: "Solar PV · Mounting & DC Works",
    location: "Isabela & Nueva Ecija",
    summary:
      "Post excavation, foundation grouting, HDPE conduit trenching, DC cable laying, and galvanized MSPV structural bracing across Gamu, Peñaranda, and Gapan City.",
    beforeLabel: "STAGE 01 · FOUNDATION GROUTING",
    beforeSub: "Post alignment · grouted concrete collars",
    beforePhoto: "/projects/grouting-gapan.jpg",
    beforeAlt: "Completed concrete foundation grouting around a galvanized solar mounting post in Gapan City, Nueva Ecija",
    beforePosition: "object-[50%_58%]",
    afterLabel: "STAGE 02 · BRACED MSPV FIELD",
    afterSub: "Aligned solar racks · module supports",
    afterPhoto: "/projects/mspv-gapan.jpg",
    afterAlt: "Aligned MSPV ground-mounted solar structure and diagonal galvanized bracing in Gapan City, Nueva Ecija",
    afterPosition: "object-center",
    scopeTag: "SOLAR PV · MSPV",
    regionTag: "LUZON · 2026",
    metrics: [
      { value: "Isabela / NE", label: "Location" },
      { value: "Solar PV", label: "Sector" },
      { value: "2026 · Active", label: "Date / Status" },
      { value: "DTI National", label: "Registration Scope" },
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

  if (projectId === "pccp") {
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
              <stop offset="0%" stopColor="#1c242e" />
              <stop offset="100%" stopColor="#46515e" />
            </linearGradient>
            <pattern
              id={`${idPrefix}-rebar`}
              width="28"
              height="20"
              patternUnits="userSpaceOnUse"
            >
              <path
                d="M 28 0 L 0 0 0 20"
                fill="none"
                stroke="#9a623c"
                strokeWidth="1.5"
                strokeOpacity="0.82"
              />
            </pattern>
            <pattern
              id={`${idPrefix}-gravel`}
              width="24"
              height="24"
              patternUnits="userSpaceOnUse"
            >
              <circle cx="5" cy="7" r="1.4" fill="#595f68" />
              <circle cx="17" cy="12" r="1.2" fill="#464c54" />
              <circle cx="10" cy="19" r="1.6" fill="#636973" />
              <circle cx="20" cy="4" r="1" fill="#50565f" />
            </pattern>
          </defs>

          <rect width="1200" height="675" fill={`url(#${idPrefix}-sky)`} />
          {/* Distant horizon treeline & poles */}
          <rect x="0" y="295" width="1200" height="65" fill="#1b2128" />
          <g stroke="#2a323d" strokeWidth="4">
            <line x1="160" y1="185" x2="160" y2="335" />
            <line x1="138" y1="205" x2="182" y2="205" />
            <line x1="940" y1="175" x2="940" y2="335" />
            <line x1="918" y1="196" x2="962" y2="196" />
          </g>

          {/* Surrounding soil embankment */}
          <rect x="0" y="340" width="1200" height="335" fill="#252930" />

          {/* Roadway perspective bed: compacted subbase gravel */}
          <polygon points="445,340 755,340 1120,675 80,675" fill="#3b4047" />
          <polygon points="445,340 755,340 1120,675 80,675" fill={`url(#${idPrefix}-gravel)`} />

          {/* Rebar dowel & tie-bar reinforcement mat */}
          <polygon points="470,382 730,382 1030,675 170,675" fill={`url(#${idPrefix}-rebar)`} />
          {/* Perspective longitudinal rebars */}
          <g stroke="#b26f42" strokeWidth="2">
            <line x1="510" y1="345" x2="290" y2="675" />
            <line x1="555" y1="345" x2="445" y2="675" />
            <line x1="600" y1="345" x2="600" y2="675" />
            <line x1="645" y1="345" x2="755" y2="675" />
            <line x1="690" y1="345" x2="910" y2="675" />
          </g>

          {/* Steel side formwork channels */}
          <polygon points="440,340 456,340 135,675 86,675" fill="#5e6672" stroke="#1d2127" strokeWidth="1.5" />
          <polygon points="744,340 760,340 1114,675 1065,675" fill="#5e6672" stroke="#1d2127" strokeWidth="1.5" />

          {/* Left roadside drainage gutter excavation trench */}
          <polygon points="365,340 440,340 86,675 0,675" fill="#181c22" stroke="#474f5c" strokeWidth="1.5" />
          <line x1="396" y1="345" x2="36" y2="675" stroke="#c07343" strokeWidth="2.5" strokeDasharray="10 8" />

          {/* Right drainage trench & safety cones */}
          <polygon points="760,340 835,340 1200,675 1114,675" fill="#1c2026" stroke="#474f5c" strokeWidth="1.5" />
          {[
            [825, 420, 1],
            [895, 488, 1.25],
            [985, 575, 1.6],
          ].map(([cx, cy, s], i) => (
            <g key={i} transform={`translate(${cx} ${cy}) scale(${s})`}>
              <polygon points="0,-24 -10,0 10,0" fill="#ff6b2b" />
              <rect x="-6" y="-12" width="12" height="4" fill="#f5f6f7" />
              <rect x="-13" y="0" width="26" height="4" fill="#171b20" />
            </g>
          ))}

          {/* Formwork bracing stakes along left rail */}
          {[
            [355, 425],
            [295, 488],
            [225, 560],
            [140, 645],
          ].map(([x, y], i) => (
            <rect key={i} x={x} y={y} width="6" height="30" fill="#ff6b2b" />
          ))}

          {/* Survey elevation line */}
          <line x1="160" y1="455" x2="1040" y2="455" stroke="#e8c988" strokeWidth="1.2" strokeDasharray="6 6" opacity="0.7" />
          <text x="172" y="446" fill="#e8c988" fontSize="13" fontFamily="monospace">
            SUBBASE GRADE CHECK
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
            <stop offset="0%" stopColor="#0d141f" />
            <stop offset="65%" stopColor="#203044" />
            <stop offset="100%" stopColor="#6a5442" />
          </linearGradient>
          <linearGradient id={`${idPrefix}-pccp`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#72777e" />
            <stop offset="50%" stopColor="#8d9196" />
            <stop offset="100%" stopColor="#63686f" />
          </linearGradient>
        </defs>

        <rect width="1200" height="675" fill={`url(#${idPrefix}-sky)`} />
        <ellipse cx="600" cy="340" rx="520" ry="70" fill="#e8c988" opacity="0.14" />
        <rect x="0" y="295" width="1200" height="65" fill="#141b24" />
        {/* Clean roadway ground */}
        <rect x="0" y="340" width="1200" height="335" fill="#1b2128" />

        {/* Completed PCCP concrete highway */}
        <polygon points="445,340 755,340 1120,675 80,675" fill={`url(#${idPrefix}-pccp)`} />

        {/* Saw-cut PCCP contraction joints (clean concrete blocks) */}
        <g stroke="#494e56" strokeWidth="2" opacity="0.82">
          <line x1="600" y1="340" x2="600" y2="675" />
          <line x1="395" y1="385" x2="805" y2="385" />
          <line x1="330" y1="440" x2="870" y2="440" />
          <line x1="250" y1="510" x2="950" y2="510" />
          <line x1="150" y1="595" x2="1050" y2="595" />
        </g>

        {/* Crisp amber centerline & shoulder stripes */}
        <g stroke="#e8c988" strokeWidth="5" strokeDasharray="34 26">
          <line x1="600" y1="360" x2="600" y2="670" />
        </g>
        <line x1="458" y1="340" x2="132" y2="675" stroke="#f5f6f7" strokeWidth="3" opacity="0.7" />
        <line x1="742" y1="340" x2="1068" y2="675" stroke="#f5f6f7" strokeWidth="3" opacity="0.7" />

        {/* Finished reinforced concrete drainage curb & gutter channels */}
        <polygon points="392,340 445,340 80,675 18,675" fill="#4f565f" stroke="#2c323b" strokeWidth="1.5" />
        <polygon points="755,340 808,340 1182,675 1120,675" fill="#4f565f" stroke="#2c323b" strokeWidth="1.5" />
        {/* Storm gutter steel grates */}
        <g fill="#1c2128" stroke="#6f7884" strokeWidth="1">
          <polygon points="355,412 385,412 342,456 310,456" />
          <polygon points="242,520 278,520 220,578 182,578" />
          <polygon points="815,412 845,412 890,456 858,456" />
          <polygon points="922,520 958,520 1018,578 980,578" />
        </g>

        {/* Roadside industrial dusk lamps */}
        {[
          [320, 340],
          [880, 340],
        ].map(([x, y], i) => (
          <g key={i}>
            <line x1={x} y1={y} x2={x} y2={y - 135} stroke="#2e3745" strokeWidth="5" />
            <circle cx={x + (i === 0 ? 18 : -18)} cy={y - 135} r="5" fill="#e8c988" />
            <circle cx={x + (i === 0 ? 18 : -18)} cy={y - 135} r="28" fill="#e8c988" opacity="0.2" />
          </g>
        ))}

        <text x="1030" y="635" fill="#e8c988" fontSize="13" fontFamily="monospace" textAnchor="end">
          PCCP · DRAINAGE GUTTER COMPLETE
        </text>
      </svg>
    );
  }

  if (projectId === "building") {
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
              <stop offset="100%" stopColor="#404a58" />
            </linearGradient>
          </defs>
          <rect width="1200" height="675" fill={`url(#${idPrefix}-sky)`} />
          <rect x="0" y="545" width="1200" height="130" fill="#20252c" />

          {/* Structural RC frame under construction (3 storeys + roof starter bars) */}
          {/* Slabs (metal decking profiles) */}
          <rect x="240" y="425" width="720" height="18" fill="#5e6570" stroke="#242930" strokeWidth="1.5" />
          <rect x="240" y="305" width="720" height="18" fill="#5e6570" stroke="#242930" strokeWidth="1.5" />
          <rect x="240" y="185" width="720" height="18" fill="#5e6570" stroke="#242930" strokeWidth="1.5" />
          {/* Metal deck corrugated undersides */}
          <g stroke="#2c333e" strokeWidth="2">
            {[443, 323, 203].map((y) => (
              <line key={y} x1="242" y1={y} x2="958" y2={y} strokeDasharray="10 6" />
            ))}
          </g>

          {/* Partially laid CHB masonry bays on ground & 2nd floor */}
          <g fill="#454b54" stroke="#2d323a" strokeWidth="1">
            <rect x="262" y="485" width="160" height="60" />
            <rect x="442" y="502" width="160" height="43" />
            <rect x="780" y="365" width="160" height="60" />
          </g>

          {/* Exposed RC columns */}
          {[248, 428, 608, 788, 938].map((x) => (
            <g key={x}>
              <rect x={x} y="160" width="22" height="385" fill="#707782" stroke="#2b3038" strokeWidth="1.5" />
              {/* Protruding rebar starter cages at roofline */}
              <g stroke="#b26f42" strokeWidth="2">
                <line x1={x + 4} y1="115" x2={x + 4} y2="162" />
                <line x1={x + 11} y1="108" x2={x + 11} y2="162" />
                <line x1={x + 18} y1="116" x2={x + 18} y2="162" />
              </g>
            </g>
          ))}

          {/* Exterior tubular steel scaffolding grid */}
          <g stroke="#ff6b2b" strokeWidth="2" opacity="0.82">
            {[212, 342, 472, 602, 732, 862, 992].map((x) => (
              <line key={x} x1={x} y1="150" x2={x} y2="545" />
            ))}
            {[200, 290, 380, 470].map((y) => (
              <line key={y} x1="212" y1={y} x2="992" y2={y} />
            ))}
            {/* Diagonal sway braces */}
            <line x1="212" y1="200" x2="342" y2="380" strokeWidth="1.2" />
            <line x1="862" y1="200" x2="992" y2="380" strokeWidth="1.2" />
          </g>

          {/* CHB pallet stack foreground */}
          <g fill="#535a64" stroke="#252930" strokeWidth="1">
            <rect x="85" y="518" width="90" height="38" />
            <rect x="92" y="492" width="76" height="26" />
          </g>

          <text x="1080" y="615" fill="#e8c988" fontSize="13" fontFamily="monospace" textAnchor="end">
            3F RC FRAME · METAL DECKING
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
            <stop offset="0%" stopColor="#0d131c" />
            <stop offset="65%" stopColor="#1e2938" />
            <stop offset="100%" stopColor="#5d4a3d" />
          </linearGradient>
        </defs>
        <rect width="1200" height="675" fill={`url(#${idPrefix}-sky)`} />
        <rect x="0" y="545" width="1200" height="130" fill="#12171f" />

        {/* Completed plastered 3-storey RC & CHB building */}
        <rect x="230" y="155" width="740" height="390" fill="#d9d6cf" stroke="#3c444f" strokeWidth="2" />
        {/* Architectural dark parapet & roof overhang */}
        <rect x="215" y="140" width="770" height="26" fill="#252d38" />
        <line x1="215" y1="140" x2="985" y2="140" stroke="#e8c988" strokeWidth="2" />

        {/* Crisp horizontal floor bands */}
        <rect x="230" y="292" width="740" height="14" fill="#323a46" />
        <rect x="230" y="422" width="740" height="14" fill="#323a46" />

        {/* Structural pilaster bays */}
        {[248, 428, 608, 788, 938].map((x) => (
          <rect key={x} x={x} y="166" width="16" height="379" fill="#c2beb6" />
        ))}

        {/* Warm illuminated windows across 3 storeys */}
        {[192, 326, 456].map((y, row) => (
          <g key={row}>
            {[282, 462, 642, 818].map((x) => (
              <g key={x}>
                <rect x={x} y={y} width="118" height={row === 2 ? 78 : 74} fill="#1b2633" />
                <rect
                  x={x + 6}
                  y={y + 6}
                  width="106"
                  height={row === 2 ? 66 : 62}
                  fill="#e8c988"
                  opacity={row === 2 ? 0.58 : 0.34}
                />
                <line x1={x + 59} y1={y} x2={x + 59} y2={y + 74} stroke="#1b2633" strokeWidth="4" />
              </g>
            ))}
          </g>
        ))}

        {/* Ground entry steel canopy */}
        <rect x="430" y="446" width="340" height="12" fill="#1e252f" />
        <rect x="430" y="458" width="340" height="3" fill="#ff6b2b" />

        {/* Apron pavement reflection */}
        <polygon points="230,545 970,545 1030,675 170,675" fill="#232a35" />
        <polygon points="430,545 770,545 810,675 390,675" fill="#e8c988" opacity="0.09" />

        <text x="1080" y="615" fill="#e8c988" fontSize="13" fontFamily="monospace" textAnchor="end">
          PLASTERED 3-STOREY RC & CHB
        </text>
      </svg>
    );
  }

  // mspv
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
            <stop offset="0%" stopColor="#19212a" />
            <stop offset="100%" stopColor="#3e4b52" />
          </linearGradient>
        </defs>
        <rect width="1200" height="675" fill={`url(#${idPrefix}-sky)`} />
        {/* Open agricultural terrain horizon */}
        <rect x="0" y="320" width="1200" height="355" fill="#292622" />
        <polygon points="0,320 260,295 540,312 860,288 1200,318 1200,340 0,340" fill="#1d2224" />

        {/* Excavated cable trench running across site with HDPE conduits */}
        <polygon points="0,468 1200,468 1200,565 0,565" fill="#181512" stroke="#473e34" strokeWidth="1.5" />
        {/* Safety-orange & dark charcoal HDPE pipes */}
        <line x1="0" y1="504" x2="1200" y2="504" stroke="#ff6b2b" strokeWidth="14" />
        <line x1="0" y1="528" x2="1200" y2="528" stroke="#363d47" strokeWidth="14" />
        <line x1="0" y1="500" x2="1200" y2="500" stroke="#ffa073" strokeWidth="2" opacity="0.7" />

        {/* Alignment stringline for solar post rows */}
        <line x1="110" y1="398" x2="1090" y2="398" stroke="#e8c988" strokeWidth="1.5" strokeDasharray="8 6" />

        {/* Drilled foundation footings with grouted collars & steel posts */}
        {[175, 345, 515, 685, 855, 1025].map((x) => (
          <g key={x}>
            {/* Concrete grout footing block */}
            <ellipse cx={x} cy="432" rx="34" ry="11" fill="#70757c" stroke="#3a3e44" strokeWidth="1.5" />
            <rect x={x - 22} y="410" width="44" height="22" fill="#82878e" />
            {/* Galvanized steel mounting post */}
            <rect x={x - 7} y="295" width="14" height="122" fill="#9ea7b2" stroke="#3c434d" strokeWidth="1.2" />
            {/* Post cap bracket */}
            <rect x={x - 14} y="290" width="28" height="8" fill="#5e6875" />
          </g>
        ))}

        {/* Background row of stub posts */}
        {[240, 410, 580, 750, 920].map((x) => (
          <g key={x} opacity="0.65">
            <rect x={x - 4} y="325" width="8" height="58" fill="#7f8894" />
            <ellipse cx={x} cy="383" rx="18" ry="5" fill="#5b6067" />
          </g>
        ))}

        <text x="1090" y="625" fill="#e8c988" fontSize="13" fontFamily="monospace" textAnchor="end">
          HDPE CONDUITS · GROUTED POSTS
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
          <stop offset="0%" stopColor="#0a1220" />
          <stop offset="58%" stopColor="#1b2c44" />
          <stop offset="100%" stopColor="#5e5548" />
        </linearGradient>
        <linearGradient id={`${idPrefix}-pv`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#102747" />
          <stop offset="48%" stopColor="#1c4170" />
          <stop offset="100%" stopColor="#0c1d36" />
        </linearGradient>
      </defs>
      <rect width="1200" height="675" fill={`url(#${idPrefix}-sky)`} />
      {/* Horizon glow */}
      <ellipse cx="600" cy="315" rx="600" ry="75" fill="#e8c988" opacity="0.14" />
      <rect x="0" y="320" width="1200" height="355" fill="#171b20" />

      {/* Back row MSPV solar array */}
      <g>
        {[220, 420, 620, 820, 1020].map((x) => (
          <g key={x}>
            <rect x={x - 5} y="320" width="10" height="58" fill="#707a87" />
            <ellipse cx={x} cy="378" rx="16" ry="5" fill="#464b52" />
          </g>
        ))}
        <polygon points="155,270 1065,270 1095,332 125,332" fill={`url(#${idPrefix}-pv)`} stroke="#9fb0c7" strokeWidth="2" />
        <g stroke="#6c8bb0" strokeWidth="1" opacity="0.55">
          {Array.from({ length: 11 }).map((_, i) => (
            <line key={i} x1={210 + i * 78} y1="270" x2={205 + i * 80} y2="332" />
          ))}
          <line x1="140" y1="301" x2="1080" y2="301" />
        </g>
      </g>

      {/* Foreground hero MSPV solar array with galvanized cross-bracing */}
      <g>
        {[175, 345, 515, 685, 855, 1025].map((x) => (
          <g key={x}>
            {/* Concrete grout footings */}
            <ellipse cx={x} cy="560" rx="34" ry="11" fill="#686e75" />
            {/* Vertical & angled galvanized braces */}
            <rect x={x - 7} y="438" width="14" height="122" fill="#9ea7b2" />
            <line x1={x} y1="538" x2={x - 54} y2="452" stroke="#7d8794" strokeWidth="4" />
            <line x1={x} y1="538" x2={x + 54} y2="452" stroke="#7d8794" strokeWidth="4" />
          </g>
        ))}
        {/* Main tilted dark-blue PV panel plane */}
        <polygon points="110,362 1105,362 1150,478 65,478" fill={`url(#${idPrefix}-pv)`} stroke="#cfd9e6" strokeWidth="3" />
        {/* Crisp crystalline module grid lines */}
        <g stroke="#8daed4" strokeWidth="1.4" opacity="0.72">
          {Array.from({ length: 12 }).map((_, i) => (
            <line key={i} x1={165 + i * 80} y1="362" x2={150 + i * 86} y2="478" />
          ))}
          <line x1="95" y1="400" x2="1120" y2="400" />
          <line x1="80" y1="439" x2="1135" y2="439" />
        </g>
        {/* Subtle dusk specular sheen */}
        <polygon points="240,364 460,364 360,476 140,476" fill="#e8c988" opacity="0.08" />
      </g>

      {/* Compacted gravel access aisle */}
      <rect x="0" y="575" width="1200" height="100" fill="#11151b" />
      <text x="1090" y="625" fill="#e8c988" fontSize="13" fontFamily="monospace" textAnchor="end">
        BRACED MSPV SOLAR FIELD
      </text>
    </svg>
  );
}

export function TimelineComparison() {
  const uid = useId().replace(/:/g, "");
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const [activeId, setActiveId] = useState<ProjectSpec["id"]>("pccp");
  const [split, setSplit] = useState<number>(48);
  const [failedImages, setFailedImages] = useState<Record<string, boolean>>({});

  useEffect(() => {
    const urls = PROJECTS.flatMap((p) => [p.beforePhoto, p.afterPhoto]);
    urls.forEach((src) => {
      const img = new window.Image();
      img.src = src;
    });
  }, []);

  const markImageFailed = useCallback((key: string) => {
    setFailedImages((prev) => (prev[key] ? prev : { ...prev, [key]: true }));
  }, []);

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
      className="relative bg-transparent text-ink-light py-28 md:py-40 overflow-x-clip"
    >
      {/* Soft ambient architectural glow behind optical comparison viewport */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute left-1/2 top-[56%] h-[680px] w-[1120px] -translate-x-1/2 -translate-y-1/2 rounded-full bg-[radial-gradient(ellipse_at_center,rgba(255,107,43,0.075)_0%,rgba(232,201,136,0.04)_36%,rgba(12,14,18,0)_72%)] blur-3xl"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute right-0 top-16 h-[420px] w-[520px] rounded-full bg-[radial-gradient(ellipse_at_center,rgba(56,74,98,0.16)_0%,rgba(12,14,18,0)_70%)] blur-2xl"
      />

      <div className="relative mx-auto max-w-7xl px-6 md:px-10">
        {/* Header Row */}
        <div className="flex flex-col gap-8 lg:flex-row lg:items-end lg:justify-between mb-14 md:mb-16">
          <div className="max-w-2xl">
            <p className="inline-flex items-center gap-3 font-mono text-[11px] uppercase tracking-[0.22em] text-safety mb-5">
              <span className="inline-block h-px w-7 bg-safety/80" aria-hidden="true" />
              Field Progression · Stage Comparison
            </p>
            <h2
              id="timeline-heading"
              className="font-display font-extrabold uppercase tracking-[-0.02em] leading-[0.9] text-[clamp(2.6rem,6vw,5.2rem)] text-ink-light"
            >
              Field execution, ground to commissioning
            </h2>
            <p className="mt-5 text-base md:text-lg text-ink-light-muted leading-[1.6] max-w-[58ch]">
              Drag across the optical frame or use arrow keys to compare active
              site preparation against completed Philippine civil, building, and
              solar PV works.
            </p>
          </div>

          {/* 3-Project Switcher */}
          <div
            role="tablist"
            aria-label="Select 8PEAKS project comparison"
            onKeyDown={handleProjectKeyDown}
            className="flex flex-wrap gap-1.5 p-1 rounded-full bg-white/[0.03] ring-1 ring-white/[0.07] backdrop-blur-sm self-start lg:self-end"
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
                  className={`px-4 py-2 rounded-full text-[11px] font-mono uppercase tracking-[0.11em] transition-all duration-300 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-safety ${
                    isSelected
                      ? "bg-safety text-ink-dark font-semibold shadow-[0_6px_24px_-6px_rgba(255,107,43,0.6)]"
                      : "text-ink-light-muted hover:text-ink-light hover:bg-white/[0.05]"
                  }`}
                >
                  {project.name}
                </button>
              );
            })}
          </div>
        </div>

        {/* Tactile Optical Comparison Viewport */}
        <div
          id={`panel-${activeProject.id}`}
          role="tabpanel"
          aria-labelledby={`tab-${activeProject.id}`}
          className="relative"
        >
          {/* Floating Telemetry Bar above the lens */}
          <div className="flex flex-wrap items-center justify-between gap-3 pb-4 px-1 text-[11px] font-mono uppercase tracking-[0.15em] text-ink-light-muted">
            <div className="flex items-center gap-3">
              <span
                className="inline-block h-1.5 w-1.5 rounded-full bg-safety shadow-[0_0_10px_rgba(255,107,43,0.9)]"
                aria-hidden="true"
              />
              <span className="text-ink-light font-medium">{activeProject.name}</span>
              <span className="hidden sm:inline text-white/20">/</span>
              <span className="hidden sm:inline">{activeProject.typology}</span>
            </div>
            <div className="flex items-center gap-4 tabular-nums">
              <span className="hidden md:inline text-amber/85">{activeProject.scopeTag}</span>
              <span>{activeProject.location}</span>
            </div>
          </div>

          {/* Interactive Split-Screen Architectural Lens */}
          <div className="relative aspect-[16/10] md:aspect-[16/9] w-full overflow-hidden rounded-[4px] select-none bg-[#090b0f] shadow-[0_42px_110px_-30px_rgba(0,0,0,0.92),inset_0_1px_0_rgba(255,255,255,0.12)] ring-1 ring-white/[0.09] touch-pan-y">
            {/* After Layer (Real Field Photo with SVG Fallback) */}
            <div className="absolute inset-0">
              {failedImages[`${activeProject.id}-after`] ? (
                <ProjectSvgScene
                  projectId={activeProject.id}
                  mode="after"
                  uid={uid}
                />
              ) : (
                <Image
                  key={`${activeProject.id}-after`}
                  src={activeProject.afterPhoto}
                  alt={activeProject.afterAlt}
                  fill
                  loading="eager"
                  decoding="sync"
                  sizes="(max-width: 768px) 100vw, 1240px"
                  className={`object-cover ${activeProject.afterPosition} contrast-[1.06] saturate-[0.96] brightness-[0.98]`}
                  onError={() => markImageFailed(`${activeProject.id}-after`)}
                />
              )}
            </div>

            {/* Before Layer (Real Field Photo with SVG Fallback, Hardware Clipped) */}
            <div
              className="absolute inset-0 will-change-[clip-path]"
              style={{ clipPath: `inset(0 ${100 - split}% 0 0)` }}
            >
              {failedImages[`${activeProject.id}-before`] ? (
                <ProjectSvgScene
                  projectId={activeProject.id}
                  mode="before"
                  uid={uid}
                />
              ) : (
                <Image
                  key={`${activeProject.id}-before`}
                  src={activeProject.beforePhoto}
                  alt={activeProject.beforeAlt}
                  fill
                  loading="eager"
                  decoding="sync"
                  sizes="(max-width: 768px) 100vw, 1240px"
                  className={`object-cover ${activeProject.beforePosition} contrast-[1.06] saturate-[0.87] brightness-[0.93]`}
                  onError={() => markImageFailed(`${activeProject.id}-before`)}
                />
              )}
            </div>

            {/* Cohesive Optical Edge Vignette & Legibility Scrims */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_center,transparent_54%,rgba(8,10,14,0.46)_100%)]"
            />
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-0 top-0 h-28 bg-gradient-to-b from-obsidian/72 via-obsidian/22 to-transparent"
            />
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-0 bottom-0 h-28 bg-gradient-to-t from-obsidian/80 via-obsidian/24 to-transparent"
            />
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-white/30 to-transparent"
            />

            {/* Corner Stage Readouts — frosted architectural glass */}
            <div
              className={`pointer-events-none absolute top-4 left-4 md:top-6 md:left-6 max-w-[44%] transition-opacity duration-200 ${
                split < 16 ? "opacity-0" : "opacity-100"
              }`}
            >
              <div className="inline-block rounded-[2px] bg-obsidian/72 backdrop-blur-md ring-1 ring-white/[0.1] px-3.5 py-2 shadow-[0_10px_30px_-10px_rgba(0,0,0,0.75)]">
                <p className="font-mono text-[10px] md:text-[11px] font-medium uppercase tracking-[0.16em] text-safety">
                  {activeProject.beforeLabel}
                </p>
                <p className="hidden sm:block text-xs text-ink-light/75 mt-0.5">
                  {activeProject.beforeSub}
                </p>
              </div>
            </div>

            <div
              className={`pointer-events-none absolute top-4 right-4 md:top-6 md:right-6 text-right max-w-[44%] transition-opacity duration-200 ${
                split > 84 ? "opacity-0" : "opacity-100"
              }`}
            >
              <div className="inline-block rounded-[2px] bg-obsidian/72 backdrop-blur-md ring-1 ring-white/[0.1] px-3.5 py-2 shadow-[0_10px_30px_-10px_rgba(0,0,0,0.75)]">
                <p className="font-mono text-[10px] md:text-[11px] font-medium uppercase tracking-[0.16em] text-amber">
                  {activeProject.afterLabel}
                </p>
                <p className="hidden sm:block text-xs text-ink-light/75 mt-0.5">
                  {activeProject.afterSub}
                </p>
              </div>
            </div>

            {/* Subtle Bottom Vernier Calibration Scale */}
            <div
              aria-hidden="true"
              className="pointer-events-none hidden sm:flex absolute bottom-0 inset-x-0 h-5 items-end justify-between px-6 pb-0 opacity-45"
            >
              {Array.from({ length: 21 }).map((_, idx) => (
                <span
                  key={idx}
                  className={`w-px ${
                    idx % 5 === 0 ? "h-3 bg-white/70" : "h-1.5 bg-white/35"
                  }`}
                />
              ))}
            </div>

            {/* Bottom Coordinate Watermark */}
            <div className="pointer-events-none hidden sm:flex absolute bottom-6 left-6 right-6 justify-between font-mono text-[10px] uppercase tracking-[0.18em] text-ink-light/80 drop-shadow-[0_1px_4px_rgba(0,0,0,0.9)]">
              <span>{activeProject.regionTag}</span>
              <span className="tabular-nums">
                {String(split).padStart(2, "0")} / {String(100 - split).padStart(2, "0")}
              </span>
            </div>

            {/* Accessible Native Range Input Overlay */}
            <input
              type="range"
              min={0}
              max={100}
              step={1}
              value={split}
              onChange={(e) => setSplit(Number(e.target.value))}
              aria-label={`Compare site preparation and completed stage for ${activeProject.name}`}
              aria-valuetext={`${split}% site preparation view, ${100 - split}% completed structure`}
              className="peer absolute inset-0 z-20 h-full w-full cursor-ew-resize opacity-0 touch-pan-y"
            />

            {/* Precision Optical Divider Line & Brushed Metal/Glass Handle */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-y-0 z-10 w-px -translate-x-1/2 bg-white/85 shadow-[0_0_12px_rgba(255,107,43,0.45),0_0_2px_rgba(0,0,0,0.9)]"
              style={{ left: `${split}%` }}
            >
              {/* Soft optical depth band */}
              <div className="absolute inset-y-0 left-1/2 -translate-x-1/2 w-5 bg-gradient-to-r from-black/25 via-transparent to-black/25" />

              {/* Safety-orange top & bottom vernier index pips */}
              <span className="absolute top-0 left-1/2 -translate-x-1/2 h-3.5 w-[3px] bg-safety shadow-[0_0_10px_rgba(255,107,43,0.8)]" />
              <span className="absolute bottom-0 left-1/2 -translate-x-1/2 h-3.5 w-[3px] bg-safety shadow-[0_0_10px_rgba(255,107,43,0.8)]" />

              {/* Brushed Metal / Glass Optical Puck */}
              <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 flex h-14 w-14 items-center justify-center rounded-full bg-[radial-gradient(circle_at_32%_28%,rgba(255,255,255,0.28)_0%,rgba(28,33,42,0.86)_52%,rgba(10,12,16,0.96)_100%)] backdrop-blur-md ring-1 ring-white/35 shadow-[0_14px_38px_rgba(0,0,0,0.72),0_0_0_1px_rgba(255,107,43,0.45),inset_0_1px_1px_rgba(255,255,255,0.45)] transition-transform duration-200">
                <div className="flex h-10 w-10 items-center justify-center rounded-full ring-1 ring-inset ring-white/15 bg-black/25 text-ink-light">
                  <svg
                    width="20"
                    height="20"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    <path d="M9.5 8l-4 4 4 4" />
                    <path d="M14.5 8l4 4-4 4" />
                  </svg>
                </div>
                <span className="absolute -left-2 top-1/2 -translate-y-1/2 h-px w-2 bg-safety" />
                <span className="absolute -right-2 top-1/2 -translate-y-1/2 h-px w-2 bg-amber" />
              </div>
            </div>

            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 z-30 opacity-0 peer-focus-visible:opacity-100 ring-2 ring-inset ring-safety rounded-[4px]"
            />
          </div>

          {/* Summary & Quick-Jump Control Row — open floating layout */}
          <div className="flex flex-col gap-5 md:flex-row md:items-center md:justify-between pt-7 pb-8 px-1">
            <p className="text-sm md:text-[0.95rem] text-ink-light-muted leading-[1.6] max-w-[62ch]">
              {activeProject.summary}
            </p>
            <div className="flex items-center gap-1.5 shrink-0 p-1 rounded-full bg-white/[0.03] ring-1 ring-white/[0.07]">
              <button
                type="button"
                onClick={() => setSplit(100)}
                className={`px-3 py-1.5 rounded-full font-mono text-[10px] uppercase tracking-[0.14em] transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-safety ${
                  split === 100
                    ? "bg-white/12 text-ink-light"
                    : "text-ink-light-muted hover:text-ink-light"
                }`}
              >
                Site Prep
              </button>
              <button
                type="button"
                onClick={() => setSplit(50)}
                className={`px-3 py-1.5 rounded-full font-mono text-[10px] uppercase tracking-[0.14em] transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-safety ${
                  split === 50
                    ? "bg-white/12 text-ink-light"
                    : "text-ink-light-muted hover:text-ink-light"
                }`}
              >
                50 / 50
              </button>
              <button
                type="button"
                onClick={() => setSplit(0)}
                className={`px-3 py-1.5 rounded-full font-mono text-[10px] uppercase tracking-[0.14em] transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-safety ${
                  split === 0
                    ? "bg-white/12 text-ink-light"
                    : "text-ink-light-muted hover:text-ink-light"
                }`}
              >
                Completed
              </button>
            </div>
          </div>

          {/* Open Architectural Metadata Strip — zero wireframe boxes */}
          <dl className="relative grid grid-cols-2 lg:grid-cols-4 gap-y-8 gap-x-8 pt-8 px-1">
            <div
              aria-hidden="true"
              className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-white/14 via-white/8 to-transparent"
            />
            {activeProject.metrics.map((metric, idx) => (
              <div key={metric.label} className="relative pl-0 lg:pl-6">
                {idx > 0 && (
                  <span
                    aria-hidden="true"
                    className="hidden lg:block absolute left-0 top-1 bottom-1 w-px bg-gradient-to-b from-white/14 via-white/6 to-transparent"
                  />
                )}
                <dt className="font-mono text-[10px] uppercase tracking-[0.18em] text-ink-light-muted">
                  {metric.label}
                </dt>
                <dd className="mt-2 font-mono text-lg md:text-xl font-medium tracking-[-0.02em] text-ink-light tabular-nums">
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
