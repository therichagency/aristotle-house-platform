import { requireInternal } from "@/lib/auth";
import { calendarItems } from "@/lib/calendar";
import { CalendarView, calRange, type CalView } from "@/components/CalendarView";
import { projectBundle } from "@/lib/projectData";

export default async function ProjectCalendar({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ view?: string; d?: string }> }) {
  await requireInternal();
  const { id } = await params; const sp = await searchParams;
  const { events, milestones } = await projectBundle(id);
  const view = (["month", "week", "day", "agenda"].includes(sp.view ?? "") ? sp.view : "month") as CalView;
  const anchor = events[0] ? new Date(events[0].startAt.getTime() + 4 * 3600e3).toISOString().slice(0, 10) : milestones[0]?.date;
  const d = sp.d && /^\d{4}-\d{2}-\d{2}$/.test(sp.d) ? sp.d : anchor ?? new Date().toISOString().slice(0, 10);
  const r = calRange(view, d);
  const items = await calendarItems({ from: r.from, to: r.to, projectId: id });
  const href = (p: Record<string, string>) => `/app/projects/${id}/calendar?` + new URLSearchParams({ view, d, ...p }).toString();
  return <CalendarView items={items} view={view} d={d} href={href} />;
}
