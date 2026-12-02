import type { TemplateMilestone, TemplateTask } from "../src/db/schema";

/* ---------- Project templates: everything scheduled back from doors open ---------- */

const coreMilestones: TemplateMilestone[] = [
  { key: "supplier_award", name: "Supplier award", anchor: "doors_open", offsetDays: -35 },
  { key: "fabrication", name: "Fabrication starts", anchor: "doors_open", offsetDays: -28 },
  { key: "artwork_to_print", name: "Artwork to print", anchor: "doors_open", offsetDays: -21, clientVisible: true },
  { key: "testing", name: "Testing and pre-build", anchor: "doors_open", offsetDays: -5 },
  { key: "load_in", name: "Load-in", anchor: "doors_open", offsetDays: -2, clientVisible: true },
  { key: "rehearsal", name: "Rehearsal", anchor: "doors_open", offsetDays: -1, clientVisible: true },
  { key: "breakdown", name: "Breakdown", anchor: "doors_open", offsetDays: 1 },
  { key: "closeout", name: "Closeout", anchor: "doors_open", offsetDays: 14 },
];

const t = (key: string, title: string, workstream: string, anchor: string, offsetDays: number, extra: Partial<TemplateTask> = {}): TemplateTask =>
  ({ key, title, workstream, anchor, offsetDays, ...extra });

const coreTasks: TemplateTask[] = [
  t("kickoff", "Internal kick-off and handover from sales", "account", "supplier_award", -10, { assigneeRole: "account_manager", checklist: ["Share approved proposal and costing", "Confirm team and roles", "Agree client communication rhythm"] }),
  t("client_kickoff", "Client kick-off meeting", "account", "supplier_award", -7, { assigneeRole: "account_manager" }),
  t("contract", "Contract and deposit invoice issued", "account", "supplier_award", -7, { assigneeRole: "account_manager", priority: "high" }),
  t("design_dev", "Design development and technical drawings", "creative", "fabrication", -7, { durationDays: 10, assigneeRole: "creative" }),
  t("design_signoff", "Client sign-off on final design", "creative", "fabrication", -2, { assigneeRole: "account_manager", priority: "high" }),
  t("rfq", "Send RFQs to shortlisted suppliers", "procurement", "supplier_award", -10, { assigneeRole: "procurement" }),
  t("award", "Award suppliers and issue purchase orders", "procurement", "supplier_award", 0, { assigneeRole: "procurement", priority: "high" }),
  t("permits", "Submit event permit and venue approvals", "logistics", "doors_open", -30, { assigneeRole: "producer", priority: "high", checklist: ["Site plan", "Risk assessment", "Insurance certificate", "Structural calculations"] }),
  t("risk", "Risk assessment and method statement", "onsite", "doors_open", -21, { assigneeRole: "producer" }),
  t("fab_check", "Fabrication workshop check", "fabrication", "fabrication", 10, { assigneeRole: "producer" }),
  t("artwork_final", "Final artwork approved and released to print", "creative", "artwork_to_print", 0, { assigneeRole: "creative", priority: "high" }),
  t("print_proof", "Print proofs checked", "fabrication", "artwork_to_print", 5, { assigneeRole: "producer" }),
  t("crew_brief", "Crew and ambassador briefing pack", "onsite", "doors_open", -7, { assigneeRole: "producer" }),
  t("run_of_show", "Run of show and call sheets", "onsite", "doors_open", -5, { assigneeRole: "producer", priority: "high" }),
  t("logistics_plan", "Transport, load-in schedule and access passes", "logistics", "load_in", -7, { assigneeRole: "producer" }),
  t("tech_test", "AV and lighting test", "fabrication", "testing", 0, { assigneeRole: "producer" }),
  t("load_in", "Load-in and build", "onsite", "load_in", 0, { durationDays: 2, assigneeRole: "producer", priority: "urgent" }),
  t("rehearsal", "Rehearsal and client walkthrough", "onsite", "rehearsal", 0, { assigneeRole: "account_manager" }),
  t("doors", "Doors open: on-site delivery", "onsite", "doors_open", 0, { assigneeRole: "producer", priority: "urgent" }),
  t("breakdown", "Breakdown and venue handback", "onsite", "breakdown", 0, { assigneeRole: "producer" }),
  t("returns", "Equipment returns and damage check", "logistics", "breakdown", 3, { assigneeRole: "producer" }),
  t("reconcile", "Supplier reconciliation", "procurement", "closeout", -7, { assigneeRole: "procurement" }),
  t("report", "Post-event report to client", "account", "closeout", 0, { assigneeRole: "account_manager", checklist: ["Footfall and dwell", "Content delivered", "Leads and sampling", "Photography selects"] }),
  t("debrief", "Internal debrief and template lessons", "account", "closeout", 2, { assigneeRole: "producer" }),
];

export const projectTemplates = [
  {
    key: "popup", name: "Pop-up (2 to 5 days)", kind: "pop_up",
    description: "A branded pop-up or activation with a fabricated structure, AV and crew. Eight-week lead time.",
    milestones: coreMilestones, tasks: coreTasks,
  },
  {
    key: "activation", name: "Brand activation (one day)", kind: "activation",
    description: "A single-day activation with lighter fabrication. Five-week lead time.",
    milestones: coreMilestones.map((m) => ({ ...m, offsetDays: m.offsetDays < 0 ? Math.max(m.offsetDays, Math.round(m.offsetDays * 0.6)) : m.offsetDays })),
    tasks: coreTasks.filter((x) => !["fab_check", "print_proof"].includes(x.key)),
  },
  {
    key: "exhibition", name: "Exhibition stand", kind: "exhibition",
    description: "A trade-show stand with organiser deadlines, stand approval and exhibitor manual submissions.",
    milestones: [...coreMilestones.map((m) => (m.key === "supplier_award" ? { ...m, offsetDays: -45 } : m)), { key: "organiser_approval", name: "Organiser stand approval", anchor: "doors_open", offsetDays: -30, clientVisible: true }],
    tasks: [...coreTasks, t("manual", "Exhibitor manual forms submitted", "logistics", "organiser_approval", -7, { assigneeRole: "producer", priority: "high" }), t("stand_plan", "Stand plan submitted to organiser", "creative", "organiser_approval", -5, { assigneeRole: "creative" })],
  },
  {
    key: "multicity", name: "Multi-city campaign", kind: "multi_city",
    description: "One campaign touring several cities. Schedules the master plan from the first show day; add each city as an event.",
    milestones: [...coreMilestones, { key: "tour_logistics", name: "Tour logistics locked", anchor: "doors_open", offsetDays: -14 }],
    tasks: [...coreTasks, t("tour_plan", "Tour routing, freight and travel plan", "logistics", "tour_logistics", -10, { assigneeRole: "producer", priority: "high" }), t("local_permits", "Local permits for each city", "logistics", "tour_logistics", -7, { assigneeRole: "producer" })],
  },
];

/* ---------- Proposal templates ---------- */

const generic = {
  big_idea: "Say the idea in one line, then explain in two short paragraphs why it works for this audience and this brand.",
  audience_journey: "How a guest moves through the experience, from first glimpse to the moment they share it.",
  moodboard: "The look, light and material references for this route.",
  renders: "Indicative visuals. Final design follows sign-off.",
  production_approach: "We run every job through one producer, one plan and one budget, so decisions are made once and everyone works from the same dates.",
  deliverables: "Everything included in the investment below.",
  timeline: "Key dates from approval to doors open. Confirmed venue and event dates are fixed.",
  investment: "All figures exclude VAT unless stated. Each option is fully costed and ready to go.",
  closing: "We would love to build this with you. Approve your preferred option in the portal and we'll start the same week.",
};

export const proposalTemplates = [
  {
    name: "Heatmap · Full pitch", theme: "ink",
    description: "The full Route 02 pitch: big idea, audience journey, moodboard, renders, production approach and investment.",
    defaultSections: [
      { layout: "cover", heading: "" },
      { layout: "big_idea", heading: "The big idea", body: generic.big_idea },
      { layout: "brief", heading: "What we heard" },
      { layout: "audience_journey", heading: "The audience journey", body: generic.audience_journey, items: [{ title: "Notice", text: "The first glimpse from the street or the hall." }, { title: "Enter", text: "The threshold moment that changes the senses." }, { title: "Feel", text: "The hero experience, built around how people move and linger." }, { title: "Take home", text: "Something to keep, share or come back for." }] },
      { layout: "moodboard", heading: "Mood", body: generic.moodboard },
      { layout: "renders", heading: "How it looks", body: generic.renders },
      { layout: "deliverables", heading: "What you get", body: generic.deliverables },
      { layout: "timeline", heading: "From yes to doors open", body: generic.timeline, items: [{ title: "Approval and kick-off" }, { title: "Design sign-off" }, { title: "Artwork to print" }, { title: "Load-in" }, { title: "Doors open" }] },
      { layout: "production_approach", heading: "How we deliver", body: generic.production_approach, items: [{ title: "One producer", text: "A single senior producer owns the plan, the suppliers and the budget." }, { title: "Read the room", text: "We measure footfall and dwell, and adjust the experience while it's live." }, { title: "No surprises", text: "Any change to scope comes to you as a priced change order before we act on it." }] },
      { layout: "investment", heading: "Investment", body: generic.investment },
      { layout: "assumptions", heading: "Assumptions" },
      { layout: "payment_terms", heading: "Payment terms" },
      { layout: "closing", heading: "Feel first.", kicker: "Next", body: generic.closing },
    ],
  },
  {
    name: "Bone · Concise", theme: "bone",
    description: "A short, light-ground proposal for repeat clients and smaller activations.",
    defaultSections: [
      { layout: "cover", heading: "" },
      { layout: "brief", heading: "The brief" },
      { layout: "big_idea", heading: "Our answer", body: generic.big_idea },
      { layout: "deliverables", heading: "What's included", body: generic.deliverables },
      { layout: "timeline", heading: "Timeline", body: generic.timeline, items: [{ title: "Approval" }, { title: "Artwork to print" }, { title: "Event day" }] },
      { layout: "investment", heading: "Investment", body: generic.investment },
      { layout: "payment_terms", heading: "Terms" },
      { layout: "closing", heading: "Ready when you are.", kicker: "Next", body: generic.closing },
    ],
  },
  {
    name: "Heatmap · Multi-city tour", theme: "ink",
    description: "For campaigns across several cities or show days, with a venue page and a tour timeline.",
    defaultSections: [
      { layout: "cover", heading: "" },
      { layout: "big_idea", heading: "One idea, many cities", body: generic.big_idea },
      { layout: "brief", heading: "What we heard" },
      { layout: "venue_plan", heading: "Where it lands", body: "The route, venues and footprint in each city." },
      { layout: "audience_journey", heading: "The audience journey", body: generic.audience_journey, items: [{ title: "Notice" }, { title: "Enter" }, { title: "Feel" }, { title: "Share" }] },
      { layout: "timeline", heading: "Tour timeline", body: generic.timeline, items: [{ title: "Approval" }, { title: "City one" }, { title: "City two" }, { title: "City three" }] },
      { layout: "production_approach", heading: "How we tour", body: generic.production_approach, items: [{ title: "One kit, built to travel" }, { title: "Local crews, one producer" }, { title: "Measured in every city" }] },
      { layout: "investment", heading: "Investment", body: generic.investment },
      { layout: "assumptions", heading: "Assumptions" },
      { layout: "payment_terms", heading: "Payment terms" },
      { layout: "closing", heading: "Let's go on tour.", kicker: "Next", body: generic.closing },
    ],
  },
];

export const budgetTemplates = [
  {
    name: "Pop-up activation (3 days)",
    lines: [
      { category: "Venue", description: "Venue hire", unit: "day", quantity: "1", days: "3", unitCost: "20000", markupPct: "0", isPassThrough: true },
      { category: "Permits", description: "Event permit and approvals", unit: "lump_sum", quantity: "1", days: "1", unitCost: "8500", markupPct: "0", isPassThrough: true },
      { category: "Creative", description: "Concept and design development", unit: "lump_sum", quantity: "1", days: "1", unitCost: "45000", markupPct: "0", isFee: true },
      { category: "Fabrication", description: "Structure build and install", unit: "lump_sum", quantity: "1", days: "1", unitCost: "90000", markupPct: "25" },
      { category: "AV", description: "LED screen and sound", unit: "day", quantity: "1", days: "3", unitCost: "12000", markupPct: "25" },
      { category: "Lighting", description: "Lighting package", unit: "day", quantity: "1", days: "3", unitCost: "6000", markupPct: "25" },
      { category: "Staffing", description: "Brand ambassadors", unit: "person", quantity: "8", days: "3", unitCost: "650", markupPct: "30" },
      { category: "Logistics", description: "Transport, load-in and storage", unit: "lump_sum", quantity: "1", days: "1", unitCost: "15000", markupPct: "25" },
      { category: "Insurance", description: "Public liability insurance", unit: "lump_sum", quantity: "1", days: "1", unitCost: "5000", markupPct: "0", isPassThrough: true },
      { category: "Agency fees", description: "Production management", unit: "lump_sum", quantity: "1", days: "1", unitCost: "35000", markupPct: "0", isFee: true },
    ],
  },
  {
    name: "Exhibition stand (36 sqm)",
    lines: [
      { category: "Venue", description: "Space-only stand fee", unit: "sqm", quantity: "36", days: "1", unitCost: "1450", markupPct: "0", isPassThrough: true },
      { category: "Fabrication", description: "Custom stand build", unit: "sqm", quantity: "36", days: "1", unitCost: "2600", markupPct: "25" },
      { category: "AV", description: "Screens and media playback", unit: "day", quantity: "1", days: "4", unitCost: "4500", markupPct: "25" },
      { category: "Staffing", description: "Stand hosts", unit: "person", quantity: "4", days: "4", unitCost: "700", markupPct: "30" },
      { category: "Logistics", description: "Freight and storage", unit: "lump_sum", quantity: "1", days: "1", unitCost: "9000", markupPct: "25" },
      { category: "Agency fees", description: "Project management", unit: "lump_sum", quantity: "1", days: "1", unitCost: "25000", markupPct: "0", isFee: true },
    ],
  },
];

export const rateCard = [
  { category: "Creative", description: "Creative director", unit: "day", costRate: "4500", defaultMarkupPct: "0", isFee: true },
  { category: "Creative", description: "3D designer", unit: "day", costRate: "2800", defaultMarkupPct: "0", isFee: true },
  { category: "Creative", description: "Graphic designer", unit: "day", costRate: "2000", defaultMarkupPct: "0", isFee: true },
  { category: "Staffing", description: "Senior producer", unit: "day", costRate: "2600", defaultMarkupPct: "30", isFee: false },
  { category: "Staffing", description: "Event manager", unit: "day", costRate: "2200", defaultMarkupPct: "30", isFee: false },
  { category: "Staffing", description: "Production assistant", unit: "day", costRate: "900", defaultMarkupPct: "30", isFee: false },
  { category: "Agency fees", description: "Project management fee", unit: "lump_sum", costRate: "35000", defaultMarkupPct: "0", isFee: true },
  { category: "Agency fees", description: "Strategy and insight", unit: "day", costRate: "5000", defaultMarkupPct: "0", isFee: true },
];
