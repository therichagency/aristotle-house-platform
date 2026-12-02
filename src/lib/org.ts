import "server-only";
import { cache } from "react";
import { asc } from "drizzle-orm";
import { db, schema } from "@/db";

export const getOrg = cache(async () => {
  const [o] = await db.select().from(schema.organisations).limit(1);
  if (!o) throw new Error("Organisation not seeded. Run npm run db:seed.");
  return o;
});

export const getStages = cache(async () =>
  db.select().from(schema.pipelineStages).orderBy(asc(schema.pipelineStages.sort)));

export const getInternalUsers = cache(async () =>
  (await db.select().from(schema.users)).filter((u) => u.kind === "internal" && u.isActive));

export const STALL_DAYS = 14;

/** Pegged defaults: 1 SAR = 0.9793 AED (3.75 SAR/USD), 1 USD = 3.6725 AED. Editable in Settings. */
export const DEFAULT_FX: Record<string, string> = { AED: "1", SAR: "0.9793", USD: "3.6725" };
export function fxRates(settings: { fxRates?: Record<string, string> }) {
  return { ...DEFAULT_FX, ...(settings.fxRates ?? {}) };
}

export const COST_CATEGORIES = [
  "Venue", "Creative", "Fabrication", "AV", "Lighting", "Staffing", "Talent", "Hospitality",
  "Logistics", "Travel", "Permits", "Insurance", "Agency fees",
];

export const SUPPLIER_CATEGORIES = [
  "Fabrication", "AV", "Lighting", "Screens", "Staffing", "Talent", "Catering", "Logistics", "Printing",
  "Photography", "Video", "Venue", "Permits", "Furniture rental", "Production management", "Digital",
];

export const UNITS = ["item", "day", "half_day", "hour", "sqm", "person", "lump_sum"];
