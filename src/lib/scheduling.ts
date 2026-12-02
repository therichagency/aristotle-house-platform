import type { TemplateMilestone, TemplateTask } from "@/db/schema";

/** Dates are plain YYYY-MM-DD strings in the project's time zone. */
export const addDays = (d: string, n: number) => {
  const x = new Date(d + "T12:00:00Z");
  x.setUTCDate(x.getUTCDate() + n);
  return x.toISOString().slice(0, 10);
};
export const dow = (d: string) => new Date(d + "T12:00:00Z").getUTCDay(); // 0 Sun .. 6 Sat

/** UAE working week is Monday to Friday. Work that lands on a weekend moves to the Friday before. */
export function toWorkingDay(d: string) {
  const w = dow(d);
  if (w === 6) return addDays(d, -1);
  if (w === 0) return addDays(d, -2);
  return d;
}

export type PlannedMilestone = { key: string; name: string; date: string; fixed: boolean; existing: boolean; clientVisible: boolean };
export type PlannedTask = { key: string; title: string; workstream: string; anchor: string; offsetDays: number; startDate: string; dueDate: string; assigneeRole?: string; priority: string; checklist: string[] };

/**
 * Resolve a template against a project's anchors. Existing fixed milestones (confirmed venue and
 * event dates) always win: the template never moves them.
 */
export function planTemplate(
  tpl: { milestones: TemplateMilestone[]; tasks: TemplateTask[] },
  anchors: Record<string, { date: string; fixed: boolean }>,
) {
  const resolved: Record<string, string> = Object.fromEntries(Object.entries(anchors).map(([k, v]) => [k, v.date]));
  const milestones: PlannedMilestone[] = [];
  // milestones may anchor on each other, so resolve in passes
  let pending = [...tpl.milestones];
  for (let pass = 0; pass < 5 && pending.length; pass++) {
    pending = pending.filter((m) => {
      if (anchors[m.key]) {
        milestones.push({ key: m.key, name: m.name, date: anchors[m.key].date, fixed: anchors[m.key].fixed, existing: true, clientVisible: !!m.clientVisible });
        return false;
      }
      const base = resolved[m.anchor];
      if (!base) return true;
      const date = addDays(base, m.offsetDays);
      resolved[m.key] = date;
      milestones.push({ key: m.key, name: m.name, date, fixed: false, existing: false, clientVisible: !!m.clientVisible });
      return false;
    });
  }
  const tasks: PlannedTask[] = tpl.tasks.filter((t) => resolved[t.anchor]).map((t) => {
    const due = toWorkingDay(addDays(resolved[t.anchor], t.offsetDays));
    const start = toWorkingDay(addDays(due, -Math.max(0, (t.durationDays ?? 1) - 1)));
    return { key: t.key, title: t.title, workstream: t.workstream, anchor: t.anchor, offsetDays: t.offsetDays, startDate: start, dueDate: due, assigneeRole: t.assigneeRole, priority: t.priority ?? "normal", checklist: t.checklist ?? [] };
  });
  return { milestones: milestones.sort((a, b) => a.date.localeCompare(b.date)), tasks: tasks.sort((a, b) => a.dueDate.localeCompare(b.dueDate)), unresolved: pending.map((m) => m.key) };
}

export const WORKSTREAMS: { key: string; name: string }[] = [
  { key: "account", name: "Account management" },
  { key: "creative", name: "Creative" },
  { key: "procurement", name: "Procurement" },
  { key: "fabrication", name: "Fabrication" },
  { key: "logistics", name: "Logistics" },
  { key: "onsite", name: "On-site operations" },
];
