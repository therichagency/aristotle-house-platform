/**
 * Seeds one Aristotle House organisation with fictional demo data and a complete sample job.
 * Run with: npm run db:seed   (uses tsx --conditions=react-server so server-only modules load)
 * All people, companies and numbers here are fictional.
 */
import { eq } from "drizzle-orm";
import { db, schema, pool } from "../src/db";
import { hashPassword } from "../src/lib/auth-hash";
import { buildSnapshot } from "../src/lib/proposals";
import { loadEstimate } from "../src/lib/estimates";
import { createProjectFromVersion, applyTemplateToProject } from "../src/lib/projects";
import { lineTotals } from "../src/lib/money";
import { putFile } from "../src/lib/storage";
import fs from "node:fs";
import { ensureDemoHistory } from "./demo-history";
import { projectTemplates, proposalTemplates, budgetTemplates, rateCard } from "./templates";

export const DEMO_PASSWORD = "Aristotle2027!";

async function main() {
  if (process.env.VERCEL && process.env.SEED_DEMO !== "1") { console.log("Skipping demo seed (set SEED_DEMO=1 to load demo data)."); return; }
  const [existing] = await db.select().from(schema.organisations).limit(1);
  if (existing) {
    console.log("Already seeded. Run npm run db:reset to start again.");
    if (process.env.DEMO_HISTORY !== "0") await ensureDemoHistory(db);
    return;
  }

  await db.insert(schema.organisations).values({
    name: "Aristotle House",
    settings: {
      currency: "AED", currencies: ["AED", "SAR", "USD", "EUR"], taxName: "VAT", taxRatePct: "5", timezone: "Asia/Dubai",
      lowMarginPct: "20", maxDiscountPct: "10", numbering: { proposal: "AH-P-", project: "AH-J-" },
      brand: { name: "Aristotle House", wordmark: "Aristotle House®", displayFont: "Zalando Sans Expanded", textFont: "Inter", proposalFooter: "EST. 2027 · DXB · Human first",
        colours: { ink: "#0B0A0F", charcoal: "#2E2E31", bone: "#F2EFE8", violet: "#4B2EF5", lilac: "#C7B8FF", signal: "#FF4FB4" } },
    },
  });
  await db.insert(schema.pipelineStages).values([
    { key: "enquiry", name: "Enquiry", sort: 0, defaultProbability: 10 },
    { key: "qualifying", name: "Qualifying", sort: 1, defaultProbability: 20 },
    { key: "briefed", name: "Briefed", sort: 2, defaultProbability: 30 },
    { key: "costing", name: "Costing", sort: 3, defaultProbability: 40 },
    { key: "proposal_sent", name: "Proposal sent", sort: 4, defaultProbability: 60 },
    { key: "negotiation", name: "Negotiation", sort: 5, defaultProbability: 75 },
    { key: "won", name: "Won", sort: 6, defaultProbability: 100, isWon: true },
    { key: "lost", name: "Lost", sort: 7, defaultProbability: 0, isLost: true },
  ]);

  const pw = await hashPassword(DEMO_PASSWORD);
  const mk = async (email: string, name: string, role: typeof schema.users.$inferInsert.role, title: string, kind: "internal" | "client" | "supplier" = "internal") =>
    (await db.insert(schema.users).values({ email, name, role: kind === "internal" ? role : null, title, kind, passwordHash: pw }).returning())[0];
  const nadia = await mk("nadia@aristotlehouse.demo", "Nadia Karam", "admin", "Managing Director");
  const omar = await mk("omar@aristotlehouse.demo", "Omar Saleh", "sales", "Head of Business Development");
  const leila = await mk("leila@aristotlehouse.demo", "Leila Haddad", "account_manager", "Account Director");
  const sami = await mk("sami@aristotlehouse.demo", "Sami Aziz", "creative", "Creative Director");
  const rania = await mk("rania@aristotlehouse.demo", "Rania Fares", "producer", "Senior Producer");
  const karim = await mk("karim@aristotlehouse.demo", "Karim Nasser", "producer", "Producer");
  const hana = await mk("hana@aristotlehouse.demo", "Hana Yousef", "procurement", "Procurement Lead");
  const daniel = await mk("daniel@aristotlehouse.demo", "Daniel Mendes", "finance", "Finance Manager");

  /* ---------- library ---------- */
  await db.insert(schema.rateCardItems).values(rateCard);
  await db.insert(schema.budgetTemplates).values(budgetTemplates);
  await db.insert(schema.proposalTemplates).values(proposalTemplates);
  await db.insert(schema.projectTemplates).values(projectTemplates);
  await db.insert(schema.venues).values([
    { name: "Dubai Design District, The Plaza", city: "Dubai", capacity: 1500, loadingAccess: "Service road from Building 7, 4.5 m clearance", notes: "Power: 3 x 125A. Curfew 23:00." },
    { name: "Expo City Dubai, Al Wasl Plaza", city: "Dubai", capacity: 6000, loadingAccess: "Gate 4 logistics entrance" },
    { name: "Dubai World Trade Centre, Hall 6", city: "Dubai", capacity: 4000, loadingAccess: "Loading bay B" },
    { name: "Kite Beach activation zone", city: "Dubai", capacity: 800, notes: "Municipality beach permit required" },
    { name: "Riyadh Boulevard City, Plaza 2", city: "Riyadh", capacity: 3000 },
  ]);

  /* ---------- accounts ---------- */
  const acc = async (v: typeof schema.accounts.$inferInsert) => (await db.insert(schema.accounts).values(v).returning())[0];
  const soleaGroup = await acc({ name: "Solea Group Holding", kind: "client", industry: "Food and beverage", city: "Dubai", country: "UAE", ownerId: leila.id, leadSource: "Referral" });
  const solea = await acc({ name: "Solea Beverages", kind: "client", parentAccountId: soleaGroup.id, industry: "Beverages", city: "Dubai", country: "UAE", website: "solea.demo", ownerId: leila.id, leadSource: "Referral" });
  const orbit = await acc({ name: "Orbit Telecom", kind: "prospect", industry: "Telecommunications", city: "Dubai", country: "UAE", ownerId: omar.id, leadSource: "Inbound" });
  const dune = await acc({ name: "Dune Motors", kind: "prospect", industry: "Automotive", city: "Riyadh", country: "KSA", ownerId: omar.id, leadSource: "Tender" });
  const atlas = await acc({ name: "Atlas Mall Group", kind: "client", industry: "Retail real estate", city: "Dubai", country: "UAE", ownerId: leila.id });
  const [soleaBrand] = await db.insert(schema.brands).values({ accountId: solea.id, name: "Solea Sparkling" }).returning();
  await db.insert(schema.brands).values({ accountId: solea.id, name: "Solea Cold Brew" });
  await db.insert(schema.billingEntities).values({ accountId: solea.id, legalName: "Solea Beverages Trading LLC", trn: "100000000000003", address: "Dubai Investments Park, Dubai", paymentTermsDays: 30 });

  const contact = async (v: typeof schema.contacts.$inferInsert) => (await db.insert(schema.contacts).values(v).returning())[0];
  const mayaUser = await mk("maya@solea.demo", "Maya Rahman", null, "Brand Manager", "client");
  const maya = await contact({ accountId: solea.id, userId: mayaUser.id, name: "Maya Rahman", email: "maya@solea.demo", title: "Brand Manager, Solea Sparkling", isDecisionMaker: true });
  const tariq = await contact({ accountId: solea.id, name: "Tariq Aziz", email: "tariq@solea.demo", title: "Procurement Manager", isProcurement: true });
  const jamesUser = await mk("james@orbit.demo", "James Cole", null, "Head of Brand Experience", "client");
  await contact({ accountId: orbit.id, userId: jamesUser.id, name: "James Cole", email: "james@orbit.demo", title: "Head of Brand Experience", isDecisionMaker: true });
  await contact({ accountId: dune.id, name: "Faisal Al Harbi", email: "faisal@dunemotors.demo", title: "Marketing Director", isDecisionMaker: true });
  await contact({ accountId: atlas.id, name: "Sophie Laurent", email: "sophie@atlasmalls.demo", title: "Group Marketing Manager", isDecisionMaker: true });

  /* ---------- suppliers ---------- */
  const sup = async (v: typeof schema.suppliers.$inferInsert, rates: Omit<typeof schema.supplierRates.$inferInsert, "supplierId">[]) => {
    const [s] = await db.insert(schema.suppliers).values(v).returning();
    if (rates.length) await db.insert(schema.supplierRates).values(rates.map((r) => ({ ...r, supplierId: s.id })));
    return s;
  };
  const kinetic = await sup({ name: "Kinetic Fabrication LLC", status: "approved", categories: ["Fabrication", "Printing"], coverage: ["Dubai", "Abu Dhabi", "Sharjah"], capabilities: "4,000 sqm workshop in Al Quoz. CNC, metal, joinery and large-format print. Crews of up to 30.", email: "ops@kinetic.demo", phone: "+971 4 000 0101", tradeLicenceNo: "DED-778812", tradeLicenceExpiry: "2027-09-30", insuranceProvider: "Gulf Mutual (demo)", insuranceExpiry: "2027-06-30", performanceScore: "8.6", approvedAt: new Date(), approvedBy: hana.id, onboardingSubmittedAt: new Date() }, [
    { category: "Fabrication", description: "Pavilion structure, design-and-build (per sqm)", unit: "sqm", rate: "1650", validTo: "2027-06-30" },
    { category: "Fabrication", description: "Branded graphics, print and install", unit: "lump_sum", rate: "28000", validTo: "2027-06-30" },
    { category: "Fabrication", description: "Install crew", unit: "day", rate: "4200", validTo: "2027-06-30" },
  ]);
  const lumen = await sup({ name: "Lumen AV Rentals", status: "approved", categories: ["AV", "Lighting", "Screens"], coverage: ["Dubai", "Abu Dhabi", "Riyadh"], capabilities: "LED walls up to 60 sqm, line-array audio, DMX lighting and show control.", email: "bookings@lumen.demo", tradeLicenceNo: "DED-552190", tradeLicenceExpiry: "2027-03-31", insuranceProvider: "Emirates Cover (demo)", insuranceExpiry: "2027-01-15", performanceScore: "9.1", approvedAt: new Date(), approvedBy: hana.id }, [
    { category: "AV", description: "LED wall 4 x 2.5 m with processor and operator", unit: "day", rate: "9500", validTo: "2027-12-31" },
    { category: "AV", description: "Sound system and DJ booth", unit: "day", rate: "6800", validTo: "2027-12-31" },
    { category: "Lighting", description: "Architectural and show lighting package", unit: "day", rate: "7200", validTo: "2027-12-31" },
  ]);
  const pulse = await sup({ name: "Pulse Screens & Sound", status: "approved", categories: ["AV", "Screens"], coverage: ["Dubai"], capabilities: "Compact LED and audio packages for pop-ups.", email: "hello@pulse.demo", tradeLicenceNo: "DED-661023", tradeLicenceExpiry: "2027-05-31", insuranceExpiry: "2027-05-31", performanceScore: "7.8", approvedAt: new Date() }, [
    { category: "AV", description: "LED wall 4 x 2.5 m with operator", unit: "day", rate: "10400", validTo: "2027-12-31" },
    { category: "AV", description: "Sound system, compact", unit: "day", rate: "5200", validTo: "2027-12-31" },
  ]);
  const crew = await sup({ name: "Crew & Co Staffing", status: "approved", categories: ["Staffing", "Talent"], coverage: ["Dubai", "Abu Dhabi", "Riyadh", "Jeddah"], capabilities: "Bilingual brand ambassadors, hosts and crew. Arabic, English, French.", email: "book@crewandco.demo", tradeLicenceNo: "DED-330978", tradeLicenceExpiry: "2027-11-30", insuranceExpiry: "2027-08-31", performanceScore: "8.2", approvedAt: new Date() }, [
    { category: "Staffing", description: "Brand ambassador, 10-hour day", unit: "person", rate: "650", validTo: "2027-12-31" },
    { category: "Staffing", description: "Team leader, 10-hour day", unit: "person", rate: "950", validTo: "2027-12-31" },
  ]);
  const mirage = await sup({ name: "Mirage Event Logistics", status: "approved", categories: ["Logistics", "Furniture rental"], coverage: ["Dubai", "Abu Dhabi"], capabilities: "Trucks with tail-lifts, climate-controlled storage, furniture hire.", email: "ops@mirage.demo", tradeLicenceNo: "DED-901144", tradeLicenceExpiry: "2027-04-30", insuranceExpiry: "2027-04-30", performanceScore: "8.0", approvedAt: new Date() }, [
    { category: "Logistics", description: "Transport, load-in, load-out and storage (pop-up)", unit: "lump_sum", rate: "22000", validTo: "2027-12-31" },
  ]);
  const northlight = await db.insert(schema.suppliers).values({ name: "Northlight Studios", status: "pending", categories: ["Photography", "Video"], coverage: ["Dubai"], email: "studio@northlight.demo", capabilities: "Event photography and same-day social edits.", onboardingSubmittedAt: new Date() }).returning();
  const kineticUser = await mk("ops@kinetic.demo", "Rashid Khan", null, "Operations Manager", "supplier");
  await db.insert(schema.supplierUsers).values({ supplierId: kinetic.id, userId: kineticUser.id });
  const lumenUser = await mk("bookings@lumen.demo", "Elena Petrova", null, "Bookings", "supplier");
  await db.insert(schema.supplierUsers).values({ supplierId: lumen.id, userId: lumenUser.id });
  void northlight; void pulse;

  /* ---------- pipeline ---------- */
  let n = 0;
  const opp = async (v: Omit<typeof schema.opportunities.$inferInsert, "ref">) => {
    n++;
    const [o] = await db.insert(schema.opportunities).values({ ...v, ref: `AH-O-${String(n).padStart(4, "0")}` }).returning();
    await db.insert(schema.briefs).values({ opportunityId: o.id });
    return o;
  };
  const sample = await opp({ title: "Solea Summer Sound pop-up", accountId: solea.id, brandId: soleaBrand.id, primaryContactId: maya.id, ownerId: leila.id, stageKey: "costing", source: "referral", value: "0", probability: 40, eventDate: "2027-02-18", pitchDeadline: "2026-12-10", expectedCloseDate: "2026-12-18", nextAction: "Issue proposal to Maya", nextActionDue: "2026-12-08", goNoGo: "go", goNoGoNote: "Strong fit, repeat client, budget confirmed" });
  await opp({ title: "Orbit 5G Night Garden", accountId: orbit.id, ownerId: omar.id, stageKey: "briefed", source: "inbound", value: "650000", probability: 30, eventDate: "2027-03-12", pitchDeadline: "2026-12-15", nextAction: "Creative workshop with Sami", nextActionDue: "2026-12-04", goNoGo: "go" });
  await opp({ title: "Dune EV launch roadshow (Riyadh, Jeddah, Dubai)", accountId: dune.id, ownerId: omar.id, stageKey: "enquiry", source: "tender", value: "1800000", probability: 10, eventDate: "2027-04-20", pitchDeadline: "2027-01-08", goNoGo: "pending", lastActivityAt: new Date(Date.now() - 20 * 864e5) });
  await opp({ title: "Atlas Ramadan Nights Market", accountId: atlas.id, ownerId: leila.id, stageKey: "negotiation", source: "outbound", value: "420000", probability: 75, eventDate: "2027-02-25", nextAction: "Revised option with smaller footprint", nextActionDue: "2026-11-28", goNoGo: "go" });
  await opp({ title: "Solea Winter Lights", accountId: solea.id, ownerId: leila.id, stageKey: "lost", source: "referral", value: "310000", probability: 0, winLossReason: "Budget moved to digital for Q1", goNoGo: "go" });

  await db.update(schema.briefs).set({
    objectives: "Launch Solea Sparkling's summer flavours to Dubai's 20 to 35 crowd and turn sampling into social content.\nTarget 9,000 visitors over three evenings and 2,500 sampled.",
    audience: "Dubai residents aged 20 to 35, design and music crowd, high social sharing.",
    eventFormat: "Three-night pop-up with a sound-led pavilion, sampling bar and DJ programme.",
    dates: "18 to 20 February 2027, 17:00 to 23:00. Build 15 to 17 February.",
    venues: "Dubai Design District, The Plaza",
    budget: "AED 650,000 to 750,000 ex VAT",
    scope: "Concept, design, fabrication, AV and lighting, DJ programme, sampling crew, permits, logistics, content capture and post-event report.",
    deliverables: "Sound pavilion, about 120 sqm\nSampling bar with chilled display\nLED wall content loop\nThree-night DJ programme\n12 brand ambassadors per night\nPhoto and same-day social edits\nPost-event report",
    brandGuidelines: "Solea Sparkling 2027 guidelines (shared drive). Logo clearance 1x cap height.",
    clientDependencies: "Product supply (4,000 cans), brand assets by 20 January, alcohol-free sampling permit letter.",
    successMeasures: "Footfall 9,000; dwell over 12 minutes; 2,500 samples; 1,200 UGC posts; 600 newsletter sign-ups.",
  }).where(eq(schema.briefs.opportunityId, sample.id));
  await db.insert(schema.creativeConcepts).values([
    { opportunityId: sample.id, title: "Listen to the fizz", summary: "A pavilion that turns the sound of a can opening into a live, room-sized light and sound piece. Every pour plays the room." },
    { opportunityId: sample.id, title: "Summer on loop", summary: "A circular bar and DJ booth where the queue is the show." },
  ]);
  await db.insert(schema.activities).values([
    { entityType: "opportunity", entityId: sample.id, kind: "meeting", body: "Briefing with Maya and Tariq at Solea HQ. Budget confirmed, D3 plaza preferred.", authorId: leila.id, occurredAt: new Date(Date.now() - 9 * 864e5) },
    { entityType: "opportunity", entityId: sample.id, kind: "call", body: "D3 confirmed plaza availability for 15 to 21 Feb. Provisional hold placed.", authorId: rania.id, occurredAt: new Date(Date.now() - 6 * 864e5) },
  ]);

  /* ---------- sample job costing: two options ---------- */
  const { estimate } = await loadEstimate(sample.id);
  const [optA] = await db.select().from(schema.estimateOptions).where(eq(schema.estimateOptions.estimateId, estimate.id));
  await db.update(schema.estimateOptions).set({ name: "Signature pavilion", summary: "The full sound pavilion: 120 sqm, LED wall, three-night DJ programme.", isRecommended: true }).where(eq(schema.estimateOptions.id, optA.id));
  const [optB] = await db.insert(schema.estimateOptions).values({ estimateId: estimate.id, key: "B", name: "Compact pop-up", summary: "A 60 sqm version with the sampling bar and DJ booth, no LED wall.", sort: 1 }).returning();
  const [venueRate] = await db.select().from(schema.supplierRates).where(eq(schema.supplierRates.supplierId, kinetic.id));
  const rates = await db.select().from(schema.supplierRates);
  const r = (d: string) => rates.find((x) => x.description.startsWith(d))!;
  void venueRate;
  type L = Omit<typeof schema.estimateLines.$inferInsert, "optionId">;
  const A: L[] = [
    { category: "Venue", description: "D3 Plaza hire, 3 show days and 3 build days", unit: "day", quantity: "1", days: "6", unitCost: "12500", markupPct: "0", isPassThrough: true },
    { category: "Permits", description: "DET event permit, civil defence and municipality approvals", unit: "lump_sum", quantity: "1", days: "1", unitCost: "8500", markupPct: "0", isPassThrough: true },
    { category: "Creative", description: "Concept, design development and technical drawings", unit: "lump_sum", quantity: "1", days: "1", unitCost: "65000", markupPct: "0", isFee: true },
    { category: "Fabrication", description: "Sound pavilion structure, 120 sqm", supplierId: kinetic.id, supplierRateId: r("Pavilion").id, unit: "sqm", quantity: "120", days: "1", unitCost: "1650", markupPct: "25" },
    { category: "Fabrication", description: "Branded graphics, print and install", supplierId: kinetic.id, supplierRateId: r("Branded graphics").id, unit: "lump_sum", quantity: "1", days: "1", unitCost: "28000", markupPct: "25" },
    { category: "AV", description: "LED wall 4 x 2.5 m with operator", supplierId: lumen.id, supplierRateId: r("LED wall 4 x 2.5 m with processor").id, unit: "day", quantity: "1", days: "3", unitCost: "9500", markupPct: "25" },
    { category: "AV", description: "Sound system and DJ booth", supplierId: lumen.id, supplierRateId: r("Sound system and DJ booth").id, unit: "day", quantity: "1", days: "3", unitCost: "6800", markupPct: "25" },
    { category: "Lighting", description: "Architectural and show lighting", supplierId: lumen.id, supplierRateId: r("Architectural").id, unit: "day", quantity: "1", days: "3", unitCost: "7200", markupPct: "25" },
    { category: "Talent", description: "DJ programme, three nights", unit: "day", quantity: "1", days: "3", unitCost: "12000", markupPct: "15" },
    { category: "Staffing", description: "Brand ambassadors", supplierId: crew.id, supplierRateId: r("Brand ambassador").id, unit: "person", quantity: "12", days: "3", unitCost: "650", markupPct: "30" },
    { category: "Staffing", description: "Event manager", unit: "day", quantity: "1", days: "6", unitCost: "2200", markupPct: "30" },
    { category: "Hospitality", description: "Sampling bar, chillers and product handling", unit: "lump_sum", quantity: "1", days: "1", unitCost: "18000", markupPct: "25" },
    { category: "Logistics", description: "Transport, load-in, load-out and storage", supplierId: mirage.id, supplierRateId: r("Transport").id, unit: "lump_sum", quantity: "1", days: "1", unitCost: "22000", markupPct: "25" },
    { category: "Insurance", description: "Public liability insurance", unit: "lump_sum", quantity: "1", days: "1", unitCost: "6500", markupPct: "0", isPassThrough: true },
    { category: "Agency fees", description: "Production management and post-event report", unit: "lump_sum", quantity: "1", days: "1", unitCost: "48000", markupPct: "0", isFee: true },
  ];
  const B: L[] = A.filter((l) => !l.description.startsWith("LED wall")).map((l) =>
    l.description.startsWith("Sound pavilion") ? { ...l, description: "Compact pavilion structure, 60 sqm", quantity: "60" }
      : l.description === "Brand ambassadors" ? { ...l, quantity: "8" }
        : l.category === "Creative" ? { ...l, unitCost: "45000" }
          : l.category === "Agency fees" ? { ...l, unitCost: "38000" } : l);
  await db.insert(schema.estimateLines).values(A.map((l, i) => ({ ...l, optionId: optA.id, sort: i })));
  await db.insert(schema.estimateLines).values(B.map((l, i) => ({ ...l, optionId: optB.id, sort: i })));
  await db.update(schema.estimates).set({ revision: 4, contingencyPct: "3", updatedBy: rania.id }).where(eq(schema.estimates.id, estimate.id));
  await db.insert(schema.estimateChanges).values([
    { estimateId: estimate.id, userId: rania.id, summary: "Applied budget template \"Pop-up activation (3 days)\" and replaced lines with supplier rates" },
    { estimateId: estimate.id, userId: rania.id, summary: "Added Option B (compact pop-up)" },
    { estimateId: estimate.id, userId: hana.id, summary: "Option A: switched LED wall to Lumen AV (lower rate than Pulse)" },
  ]);
  const loaded = await loadEstimate(sample.id);
  for (const o of loaded.options) console.log(`  Option ${o.key}: cost ${o.totals.cost}, sell ${o.totals.sell}, GP ${o.totals.grossProfit}, margin ${o.totals.marginPct}%`);
  const recSell = loaded.options.find((o) => o.isRecommended)!.totals;
  await db.update(schema.opportunities).set({ value: recSell.sell, forecastMarginPct: recSell.marginPct }).where(eq(schema.opportunities.id, sample.id));

  /* ---------- sample job proposal: issued and approved ---------- */
  const tpl = (await db.select().from(schema.proposalTemplates)).find((t) => t.name.startsWith("Heatmap · Full"))!;
  const [prop] = await db.insert(schema.proposals).values({
    ref: "AH-P-0001", opportunityId: sample.id, templateId: tpl.id, title: "Solea Summer Sound", subtitle: "A pavilion that plays the room. Three nights at Dubai Design District.", theme: "ink", pricingDisplay: "grouped", validUntil: "2027-01-15", createdBy: leila.id,
    paymentTerms: "- 50% on approval, to secure the venue, suppliers and crew\n- 40% fourteen days before load-in\n- 10% on delivery of the post-event report\n\nInvoices are payable within 14 days. All prices exclude VAT at 5%.",
    assumptions: "- D3 Plaza is available for build from 15 February 2027\n- Solea supplies 4,000 cans of product and the sampling permit letter\n- Brand assets arrive by 20 January 2027\n- One round of revisions at concept, design and artwork stages\n- Changes after design sign-off are handled through a priced change order",
  }).returning();
  await db.insert(schema.counters).values([{ key: "proposal", value: 1 }, { key: "opportunity", value: n }]);
  const S = (layout: string, heading: string, kicker: string | null, body: string | null, items: { title: string; text?: string; date?: string }[] = [], images: string[] = []) => ({ layout, heading, kicker, body, items, imageFileIds: images });
  const secs = [
    S("cover", "Summer, heard before it's seen.", "Proposal", "Three nights at Dubai Design District where every pour of Solea Sparkling plays the room.", [], ["lib:heat-crowd-wide"]),
    S("big_idea", "Listen to the fizz.", "The big idea", "We capture the sound of a Solea can opening and turn it into the pavilion's soundtrack and lighting. Every pour at the bar triggers a ripple of light across the room and a note in the DJ's mix.\n\nThe queue becomes part of the show, the product becomes the instrument, and every guest leaves with a clip worth sharing.", [], ["lib:heat-portrait"]),
    S("brief", "What we heard", "The brief", "Launch Solea Sparkling's summer flavours to Dubai's 20 to 35 crowd and turn sampling into social content.", [
      { title: "Audience", text: "Dubai residents aged 20 to 35, design and music crowd." }, { title: "Format", text: "Three-night pop-up with a sound-led pavilion." },
      { title: "Dates and venue", text: "18 to 20 February 2027 · D3 Plaza" }, { title: "Success", text: "9,000 visitors, 2,500 samples, 1,200 UGC posts." }]),
    S("audience_journey", "The audience journey", "Experience", "Built around how people actually move through D3 on a Thursday night.", [
      { title: "Hear it", text: "A low, fizzing pulse carries across the plaza before the pavilion is in view." }, { title: "Step in", text: "Temperature drops, light softens, the sound wraps around you." },
      { title: "Pour", text: "Every can opened at the bar sends light across the ceiling and a note into the mix." }, { title: "Take it home", text: "A ten-second clip of your pour, ready to share before you leave." }]),
    S("moodboard", "Cool light, warm crowd", "Mood", "Heat-read photography, chilled violet light, bone surfaces and a single signal-pink accent.", [], ["lib:heat-crowd", "lib:isotherm-violet", "lib:heat-hands-bone", "lib:photo-pavilion", "lib:field-glow"]),
    S("renders", "The pavilion", "Renders", "A 120 sqm translucent pavilion with the sampling bar at its centre and the DJ booth facing the plaza.", [
      { title: "Footprint", text: "12 x 10 m on The Plaza" }, { title: "Capacity", text: "180 guests at once" }, { title: "Build", text: "Three days, 15 to 17 February" }], ["lib:photo-pavilion", "lib:heat-gallery"]),
    S("deliverables", "What you get", "Deliverables", "Everything below is included in the investment.", [
      { title: "Sound pavilion", text: "120 sqm, designed, built and installed" }, { title: "Sampling bar", text: "Chilled display and product handling" }, { title: "LED wall", text: "4 x 2.5 m with a content loop" },
      { title: "DJ programme", text: "Three nights, curated line-up" }, { title: "Crew", text: "12 bilingual brand ambassadors per night" }, { title: "Content", text: "Photography and same-day social edits" },
      { title: "Permits", text: "DET, civil defence and municipality" }, { title: "Report", text: "Footfall, dwell, sampling and social results" }]),
    S("timeline", "From yes to doors open", "Timeline", "Confirmed venue and event dates are fixed. Everything else is scheduled back from them.", [
      { title: "Approval and kick-off", date: "2026-12-18" }, { title: "Design sign-off", date: "2027-01-14" }, { title: "Artwork to print", date: "2027-01-28" }, { title: "Load-in", date: "2027-02-16" }, { title: "Doors open", date: "2027-02-18" }]),
    S("production_approach", "How we deliver", "Production", "One producer, one plan and one budget, so decisions are made once.", [
      { title: "One producer", text: "Rania Fares owns the plan, the suppliers and the budget from kick-off to closeout." }, { title: "Read the room", text: "Footfall and dwell sensors let us adjust the experience on night two." },
      { title: "No surprises", text: "Any change to scope reaches you as a priced change order before we act on it." }]),
    S("investment", "Investment", "Investment", "Two fully costed options. Figures exclude VAT unless stated."),
    S("assumptions", "Assumptions", "Assumptions", null),
    S("payment_terms", "Payment terms", "Terms", null),
    S("closing", "Feel first.", "Next", "Approve your preferred option in the portal and we start the same week. We would love to build this with you.", [], ["lib:dusk"]),
  ];
  await db.insert(schema.proposalSections).values(secs.map((s, i) => ({ ...s, proposalId: prop.id, sort: i })));
  const issuedAt = new Date(Date.now() - 3 * 864e5);
  const snap = await buildSnapshot(prop.id, { optionKeys: ["A", "B"], version: 1, issuedAt, recipientContactIds: [maya.id, tariq.id] });
  const internalSnapshot = { options: loaded.options.map((x) => ({ key: x.key, name: x.name, totals: x.totals, lines: x.lines.map((l) => { const t = lineTotals(l); return { category: l.category, description: l.description, supplierId: l.supplierId, cost: t.cost.toFixed(2), sell: t.sell.toFixed(2), isPassThrough: l.isPassThrough, isFee: l.isFee }; }).concat(Number(x.totals.contingency) > 0 ? [{ category: "Contingency", description: "Production contingency", supplierId: null, cost: x.totals.contingency, sell: x.totals.contingency, isPassThrough: false, isFee: false }] : []) })) };
  const [v1] = await db.insert(schema.proposalVersions).values({ proposalId: prop.id, number: 1, status: "approved", snapshot: snap, internalSnapshot, estimateRevision: 4, issuedBy: leila.id, issuedAt }).returning();
  await db.insert(schema.proposalRecipients).values([{ versionId: v1.id, contactId: maya.id, canApprove: true, firstViewedAt: new Date(Date.now() - 2.9 * 864e5) }, { versionId: v1.id, contactId: tariq.id, canApprove: false }]);
  await db.insert(schema.proposalApprovals).values({ versionId: v1.id, optionKey: "A", contactId: maya.id, userId: mayaUser.id, approverName: "Maya Rahman", comment: "Love it. Option A please. Can the DJ booth face the canal side?", ip: "203.0.113.24", userAgent: "Seed", approvedAt: new Date(Date.now() - 1 * 864e5) });
  await db.insert(schema.proposalComments).values({ versionId: v1.id, userId: mayaUser.id, body: "Love it. Option A please. Can the DJ booth face the canal side?" });
  await db.update(schema.proposals).set({ status: "approved", currentVersionId: v1.id }).where(eq(schema.proposals.id, prop.id));
  await db.update(schema.opportunities).set({ stageKey: "won", probability: 100, winLossReason: "Client approved AH-P-0001 v1 option A" }).where(eq(schema.opportunities.id, sample.id));
  await db.insert(schema.auditLog).values([
    { actorId: leila.id, action: "proposal.issued", entityType: "proposal_version", entityId: v1.id, summary: "Issued AH-P-0001 v1 (options A, B) to Maya Rahman, Tariq Aziz", at: issuedAt },
    { actorId: mayaUser.id, action: "proposal.approved", entityType: "proposal_version", entityId: v1.id, summary: "Maya Rahman approved AH-P-0001 v1 option A", at: new Date(Date.now() - 864e5) },
  ]);

  /* ---------- sample job project, with the pop-up template applied ---------- */
  const conv = await createProjectFromVersion(v1.id, { id: rania.id, role: "producer" });
  if (!conv.ok) throw new Error(conv.error);
  for (const [userId, role] of [[sami.id, "creative"], [hana.id, "procurement"], [karim.id, "producer"], [daniel.id, "finance"]] as const) {
    await db.insert(schema.projectMembers).values({ projectId: conv.projectId, userId, role }).onConflictDoNothing();
  }
  const popup = (await db.select().from(schema.projectTemplates)).find((t) => t.key === "popup")!;
  const applied = await applyTemplateToProject(conv.projectId, popup.id, { id: rania.id, role: "producer" });
  if (!applied.ok) throw new Error(applied.error);
  const tasks = await db.select().from(schema.tasks).where(eq(schema.tasks.projectId, conv.projectId));
  const today = new Date(Date.now() + 4 * 3600e3).toISOString().slice(0, 10);
  for (const t of tasks) if (t.dueDate && t.dueDate < today) await db.update(schema.tasks).set({ status: "done", completedAt: new Date() }).where(eq(schema.tasks.id, t.id));
  const kickoff = tasks.find((t) => t.templateTaskKey === "popup:client_kickoff");
  if (kickoff) await db.update(schema.tasks).set({ status: "in_progress" }).where(eq(schema.tasks.id, kickoff.id));
  const [venue] = await db.select().from(schema.venues).limit(1);
  await db.insert(schema.calendarItems).values([
    { projectId: conv.projectId, venueId: venue.id, kind: "venue_hold", title: "D3 Plaza, build and show", status: "confirmed", startAt: new Date("2027-02-15T00:00:00+04:00"), endAt: new Date("2027-02-21T23:59:00+04:00"), allDay: true },
    { venueId: venue.id, kind: "venue_hold", title: "D3 Plaza (Orbit pitch)", status: "provisional", startAt: new Date("2027-03-10T00:00:00+04:00"), endAt: new Date("2027-03-13T23:59:00+04:00"), allDay: true, holdExpiresAt: new Date("2026-12-20T23:59:00+04:00") },
    { kind: "venue_hold", title: "Expo City Al Wasl (Dune roadshow)", status: "provisional", startAt: new Date("2027-04-20T00:00:00+04:00"), endAt: new Date("2027-04-21T23:59:00+04:00"), allDay: true, holdExpiresAt: new Date("2026-11-30T23:59:00+04:00") },
  ]);
  /* ---------- creative review on the sample job ---------- */
  const ago = (days: number) => new Date(Date.now() - days * 864e5);
  const fileRow = async (assetId: string, path: string, name: string, contentType: string) => {
    const data = fs.readFileSync(path);
    const key = await putFile(name, contentType, data);
    return (await db.insert(schema.files).values({ ownerType: "creative_asset", ownerId: assetId, name, contentType, size: data.length, storageKey: key, visibility: "client", uploadedBy: sami.id }).returning())[0];
  };
  const pid = conv.projectId;
  // 1. backdrop: v1 changes requested with pinned comments, v2 shared and waiting
  const [bd] = await db.insert(schema.creativeAssets).values({ projectId: pid, title: "Main stage backdrop", kind: "design", category: "Backdrop", status: "in_review", dueDate: "2026-12-07", createdBy: sami.id, createdAt: ago(6) }).returning();
  const bf1 = await fileRow(bd.id, "scripts/demo-assets/backdrop-v1.jpg", "backdrop-v1.jpg", "image/jpeg");
  const [bv1] = await db.insert(schema.creativeVersions).values({ assetId: bd.id, number: 1, fileId: bf1.id, note: "First pass at the 12 x 5 m stage backdrop.", status: "changes_requested", uploadedBy: sami.id, sharedAt: ago(5), sharedBy: sami.id, createdAt: ago(5) }).returning();
  await db.insert(schema.creativeComments).values([
    { versionId: bv1.id, userId: mayaUser.id, body: "Logo needs to be bigger and sit higher, it disappears behind the DJ booth.", x: "92.500", y: "16.000", createdAt: ago(4), resolvedAt: ago(2), resolvedBy: sami.id },
    { versionId: bv1.id, userId: mayaUser.id, body: "Can we try a warmer palette? This reads a bit cold for summer.", x: "35.000", y: "40.000", createdAt: ago(4), resolvedAt: ago(2), resolvedBy: sami.id },
    { versionId: bv1.id, userId: sami.id, body: "Will do. Warmer field and a larger lock-up in v2.", createdAt: ago(4) },
    { versionId: bv1.id, userId: rania.id, body: "Check the printer's bleed spec before v2 goes out.", isInternal: true, createdAt: ago(3) },
  ]);
  await db.insert(schema.creativeDecisions).values({ versionId: bv1.id, userId: mayaUser.id, contactId: maya.id, decision: "changes_requested", note: "See my two comments.", createdAt: ago(4) });
  const bf2 = await fileRow(bd.id, "scripts/demo-assets/backdrop-v2.jpg", "backdrop-v2.jpg", "image/jpeg");
  const [bv2] = await db.insert(schema.creativeVersions).values({ assetId: bd.id, number: 2, fileId: bf2.id, note: "Warmer palette, logo larger and moved up (comments 1 and 2).", status: "in_review", uploadedBy: sami.id, sharedAt: ago(1), sharedBy: sami.id, createdAt: ago(1) }).returning();
  await db.update(schema.creativeAssets).set({ currentVersionId: bv2.id }).where(eq(schema.creativeAssets.id, bd.id));
  // 2. teaser video with a timestamped comment
  const [tv] = await db.insert(schema.creativeAssets).values({ projectId: pid, title: "Launch teaser, 12 seconds", kind: "video", category: "Video edit", status: "in_review", dueDate: "2026-12-09", createdBy: sami.id, createdAt: ago(2) }).returning();
  const tf = await fileRow(tv.id, "scripts/demo-assets/teaser-v1.mp4", "teaser-v1.mp4", "video/mp4");
  const [tv1] = await db.insert(schema.creativeVersions).values({ assetId: tv.id, number: 1, fileId: tf.id, note: "Rough cut, music to follow.", status: "in_review", uploadedBy: sami.id, sharedAt: ago(2), sharedBy: sami.id, createdAt: ago(2) }).returning();
  await db.update(schema.creativeAssets).set({ currentVersionId: tv1.id }).where(eq(schema.creativeAssets.id, tv.id));
  await db.insert(schema.creativeComments).values({ versionId: tv1.id, userId: mayaUser.id, body: "Hold on the face for a second longer before the cut.", x: "55.000", y: "38.000", timeSeconds: "4.200", createdAt: ago(1) });
  // 3. stand design: approved
  const [sd] = await db.insert(schema.creativeAssets).values({ projectId: pid, title: "Pavilion exterior", kind: "design", category: "Stand design", status: "approved", createdBy: sami.id, createdAt: ago(7) }).returning();
  const sf = await fileRow(sd.id, "scripts/demo-assets/stand-v1.jpg", "pavilion-exterior.jpg", "image/jpeg");
  const [sv1] = await db.insert(schema.creativeVersions).values({ assetId: sd.id, number: 1, fileId: sf.id, note: "Exterior render, translucent skin.", status: "approved", uploadedBy: sami.id, sharedAt: ago(6), sharedBy: sami.id, createdAt: ago(6) }).returning();
  await db.update(schema.creativeAssets).set({ currentVersionId: sv1.id }).where(eq(schema.creativeAssets.id, sd.id));
  await db.insert(schema.creativeDecisions).values({ versionId: sv1.id, userId: mayaUser.id, contactId: maya.id, decision: "approved", note: "Perfect.", createdAt: ago(5) });

  if (process.env.DEMO_HISTORY !== "0") await ensureDemoHistory(db);
  console.log("Seeded Aristotle House demo data. Sample job project:", conv.projectId, `(${applied.tasks} tasks)`);
  console.log(`Demo password for every account: ${DEMO_PASSWORD}`);
}

main().then(() => pool.end()).catch(async (e) => { console.error(e); await pool.end(); process.exit(1); });
