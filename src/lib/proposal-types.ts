/**
 * The client-safe proposal snapshot. This type deliberately has no cost, supplier,
 * markup, margin or internal-note fields: client pages, PDFs and API responses are
 * built only from this shape, so internal numbers cannot leak through them.
 */
export type ClientProposalSnapshot = {
  schema: 1;
  ref: string;
  version: number;
  issuedAt: string;
  validUntil: string | null;
  title: string;
  subtitle: string | null;
  theme: "ink" | "bone";
  hero: string | null;
  client: { name: string; brand: string | null; contactNames: string[] };
  preparedBy: { name: string; title: string | null; email: string };
  sections: SnapshotSection[];
  pricing: {
    display: "single" | "grouped" | "itemised";
    currency: string;
    taxName: string;
    taxRatePct: string;
    options: SnapshotOption[];
  };
  paymentTerms: string | null;
  assumptions: string | null;
  brand: { name: string; footer: string };
};

export type SnapshotSection = {
  layout: Layout;
  kicker: string | null;
  heading: string;
  body: string | null;
  items: { title: string; text?: string; date?: string }[];
  images: string[];
};

export type SnapshotOption = {
  key: string;
  name: string;
  summary: string | null;
  recommended: boolean;
  sellExTax: string;
  discount: string;
  tax: string;
  total: string;
  groups: { category: string; amount: string }[];
  items: { category: string; description: string; quantity: string; unit: string; days: string; amount: string }[];
};

export const LAYOUTS = {
  cover: "Cover",
  big_idea: "The big idea",
  brief: "The brief",
  audience_journey: "Audience journey",
  moodboard: "Moodboard",
  renders: "Renders",
  venue_plan: "Venue plan",
  deliverables: "Deliverables",
  timeline: "Timeline",
  production_approach: "Production approach",
  statement: "Statement",
  team: "Team",
  investment: "Investment",
  assumptions: "Assumptions",
  payment_terms: "Payment terms",
  closing: "Closing",
} as const;
export type Layout = keyof typeof LAYOUTS;

export const LIBRARY_IMAGES = [
  "heat-bust-profile", "heat-bust-front", "heat-portrait", "heat-crowd", "heat-crowd-wide", "heat-hands-bone",
  "heat-gallery", "isotherm-violet", "isotherm-pink", "isotherm-points", "isotherm-tall", "field-glow", "dusk",
  "photo-portrait", "photo-pavilion", "bust-marble",
];

/** "lib:heat-crowd" -> public brand imagery; a uuid -> private file served after a permission check */
export function imageUrl(ref: string) {
  if (ref.startsWith("lib:")) return `/brand/imagery/${ref.slice(4)}.jpg`;
  if (/^[0-9a-f-]{36}$/.test(ref)) return `/api/files/${ref}`;
  return null;
}
