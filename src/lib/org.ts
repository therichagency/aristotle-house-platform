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

export const COST_CATEGORIES = [
  "Venue", "Creative", "Fabrication", "AV", "Lighting", "Staffing", "Talent", "Hospitality",
  "Logistics", "Travel", "Permits", "Insurance", "Agency fees",
];

export const SUPPLIER_CATEGORIES = [
  "Fabrication", "AV", "Lighting", "Screens", "Staffing", "Talent", "Catering", "Logistics", "Printing",
  "Photography", "Video", "Venue", "Permits", "Furniture rental", "Production management", "Digital",
];

export const UNITS = ["item", "day", "half_day", "hour", "sqm", "person", "lump_sum"];
