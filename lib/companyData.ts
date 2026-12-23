export const COMPANY = {
  name: "8PEAKS Industrial Facilities Construction",
  shortName: "8PEAKS",
  tagline: "Built for field execution.",
  sectors: [
    "Civil Works",
    "Building Construction",
    "Solar PV Installation",
  ] as const,
  country: "Philippines",
  dtiNumber: "7604551",
  dtiScope: "National",
  dtiValidity: "26 Nov 2025 – 26 Nov 2030",
  registeredOwner: "Jose Romualdo Dapena Vinarao",
  deliveryFocus:
    "Field-oriented execution supported by on-site supervision, manpower coordination, material handling and construction activity documentation.",
} as const;

export interface LeadershipMember {
  initials: string;
  role: string;
  name: string;
}

export const LEADERSHIP: readonly LeadershipMember[] = [
  {
    initials: "JRV",
    role: "Owner / Proprietor",
    name: "Jose Romualdo D. Vinarao",
  },
  {
    initials: "RLA",
    role: "General Manager",
    name: "Romy Lauvenia Abril",
  },
  {
    initials: "TGG",
    role: "Site Supervisor",
    name: "Terrence G. Gocoyo",
  },
];

export interface CoreService {
  number: string;
  title: string;
  category: "Civil" | "Building" | "Solar";
  summary: string;
}

export const CORE_SERVICES: readonly CoreService[] = [
  {
    number: "01",
    title: "Civil & PCCP Works",
    category: "Civil",
    summary:
      "Roadway, drainage gutter, subbase preparation, compaction and concrete pavement activities.",
  },
  {
    number: "02",
    title: "Building Construction",
    category: "Building",
    summary:
      "Reinforced-concrete framing, steel reinforcement, metal decking, CHB masonry and plastering.",
  },
  {
    number: "03",
    title: "Rooftop Solar PV",
    category: "Solar",
    summary:
      "Mounting rails, module installation, inverter installation and associated electrical works.",
  },
  {
    number: "04",
    title: "Ground-Mounted Solar",
    category: "Solar",
    summary:
      "MSPV mounting structure assembly, alignment, bracing and module-support installation.",
  },
  {
    number: "05",
    title: "DC Cable & HDPE Works",
    category: "Solar",
    summary:
      "Trenching, HDPE conduit installation, DC cable laying, securing and connector termination.",
  },
  {
    number: "06",
    title: "Foundation Grouting",
    category: "Civil",
    summary:
      "Post preparation, positioning, grout placement and finishing for solar mounting foundations.",
  },
];

export type ProjectCategory = "Civil Works" | "Building" | "Solar PV";

export interface SelectedProject {
  code: string;
  title: string;
  location: string;
  region: "Luzon" | "Mindanao";
  dateLabel: string;
  status: "Completed" | "Ongoing" | "Scheduled / 2026";
  category: ProjectCategory;
  scope: string;
  image: string;
  highlights: readonly string[];
}

export const COMPARISON_PHOTOS = {
  mdc: {
    before: "/projects/pccp-progress.jpg",
    after: "/projects/pccp-completed.jpg",
  },
  building: {
    before: "/projects/building-rebar.jpg",
    after: "/projects/building-masonry.jpg",
  },
  mspv: {
    before: "/projects/grouting-gapan.jpg",
    after: "/projects/mspv-gapan.jpg",
  },
} as const;

export const SELECTED_PROJECTS: readonly SelectedProject[] = [
  {
    code: "01",
    title: "PCCP Drainage Gutter Project — MDC Cross Road",
    location: "Plaridel, Bulacan",
    region: "Luzon",
    dateLabel: "August 2025",
    status: "Completed",
    category: "Civil Works",
    scope:
      "Full civil roadway and drainage gutter delivery covering structural formwork, compacted subbase, and Portland Cement Concrete Pavement finishing.",
    image: "/projects/pccp-completed.jpg",
    highlights: [
      "PCCP roadway construction",
      "Drainage gutter & structural works",
      "Reinforcement & formwork",
      "Subbase placement, grading & compaction",
      "Concrete pavement finishing",
    ],
  },
  {
    code: "02",
    title: "Three-Storey Building Construction",
    location: "Congressional Road, General Mariano Alvarez, Cavite",
    region: "Luzon",
    dateLabel: "Ongoing",
    status: "Ongoing",
    category: "Building",
    scope:
      "Multi-storey reinforced-concrete building execution with structural steel reinforcement, composite metal-deck slabs, CHB masonry walls, and plastering.",
    image: "/projects/building-masonry.jpg",
    highlights: [
      "RC structural framing",
      "Steel reinforcement",
      "Metal-deck slab preparation",
      "CHB masonry",
      "Scaffolding & plastering",
    ],
  },
  {
    code: "03",
    title: "Rooftop Solar PV — Digos City",
    location: "Digos City, Davao del Sur",
    region: "Mindanao",
    dateLabel: "August 2026",
    status: "Completed",
    category: "Solar PV",
    scope:
      "Commercial rooftop photovoltaic array installation including panel placement, fastening, and array alignment in Davao del Sur.",
    image: "/projects/solar-digos.jpg",
    highlights: [
      "Rooftop PV array layout",
      "Module installation & clamping",
      "Field quality verification",
    ],
  },
  {
    code: "04",
    title: "Rooftop Solar PV — Kidapawan City",
    location: "Quezon Boulevard, Kidapawan City, Cotabato",
    region: "Mindanao",
    dateLabel: "August 2026",
    status: "Completed",
    category: "Solar PV",
    scope:
      "End-to-end rooftop solar PV mechanical and electrical installation featuring mounting rail setup, module placement, and inverter integration.",
    image: "/projects/solar-kidapawan.jpg",
    highlights: [
      "PV module installation",
      "Mounting rail setup",
      "Inverter / electrical works",
    ],
  },
  {
    code: "05",
    title: "MSPV Installation — Gamu",
    location: "Linglingay, Gamu, Isabela",
    region: "Luzon",
    dateLabel: "Ongoing",
    status: "Ongoing",
    category: "Solar PV",
    scope:
      "Ground-mounted solar farm mounting structure assembly, structural alignment, cross-bracing, and module-support framing.",
    image: "/projects/mspv-gamu.jpg",
    highlights: [
      "Mounting structure assembly",
      "Structural alignment & bracing",
      "Module-support installation",
      "Solar-field construction",
    ],
  },
  {
    code: "06",
    title: "Solar Farm DC Cable & HDPE Works",
    location: "Barangay Callos, Peñaranda, Nueva Ecija",
    region: "Luzon",
    dateLabel: "September 2026",
    status: "Completed",
    category: "Solar PV",
    scope:
      "Underground solar farm electrical civil works spanning trench excavation, HDPE conduit runs, DC cable laying, and inverter-side connector termination.",
    image: "/projects/dc-trench-penaranda.jpg",
    highlights: [
      "HDPE pipe installation",
      "Earth excavation & backfilling",
      "DC cable laying & securing",
      "PV-module & inverter-side connector termination",
    ],
  },
  {
    code: "07",
    title: "Foundation Grouting Works",
    location: "Macabaclay, Gapan City, Nueva Ecija",
    region: "Luzon",
    dateLabel: "October 2026",
    status: "Completed",
    category: "Solar PV",
    scope:
      "Precision foundation post preparation, structural positioning, high-strength grout placement, and collar finishing for ground-mounted solar arrays.",
    image: "/projects/grouting-gapan.jpg",
    highlights: [
      "Foundation & post preparation",
      "Positioning & alignment",
      "Grout / concrete placement",
      "Finishing of grouted foundations",
    ],
  },
  {
    code: "08",
    title: "MSPV Installation — Gapan City",
    location: "Gapan City, Nueva Ecija",
    region: "Luzon",
    dateLabel: "October 2026",
    status: "Completed",
    category: "Solar PV",
    scope:
      "Field-executed MSPV mounting structure buildout with braced structural frames and aligned module supports across the solar site.",
    image: "/projects/mspv-gapan.jpg",
    highlights: [
      "Mounting structure progress",
      "Structural bracing detail",
      "Solar-field execution",
    ],
  },
];
