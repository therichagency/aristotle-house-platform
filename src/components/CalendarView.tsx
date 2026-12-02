import Link from "next/link";
import type { CalItem } from "@/lib/calendar";
import { addDays, dow } from "@/lib/scheduling";

export type CalView = "month" | "week" | "day" | "agenda";

export function calRange(view: CalView, d: string) {
  if (view === "day") return { from: d, to: d };
  if (view === "week") { const start = addDays(d, -((dow(d) + 6) % 7)); return { from: start, to: addDays(start, 6) }; }
  if (view === "agenda") return { from: d, to: addDays(d, 41) };
  const first = d.slice(0, 8) + "01";
  const gridStart = addDays(first, -((dow(first) + 6) % 7));
  return { from: gridStart, to: addDays(gridStart, 41), first };
}

const label = (d: string, opts: Intl.DateTimeFormatOptions) => new Date(d + "T12:00:00Z").toLocaleDateString("en-GB", { ...opts, timeZone: "UTC" });
const todayDubai = () => new Date(Date.now() + 4 * 3600e3).toISOString().slice(0, 10);

function Ev({ i }: { i: CalItem }) {
  const cls = `ev ${i.kind === "booking" ? "hold" : i.kind} ${i.done ? "done" : ""} ${i.expired ? "expired" : ""} ${i.kind === "hold" && i.status === "confirmed" ? "event" : ""}`;
  return <Link className={cls} href={i.href} title={`${i.title}${i.projectRef ? " · " + i.projectRef : ""}${i.who ? " · " + i.who : ""}${i.time ? " · " + i.time : ""}`}>{i.time && i.kind === "event" ? "" : ""}{i.title}{i.projectRef && i.kind !== "event" ? <span style={{ opacity: .6 }}> · {i.projectRef}</span> : null}</Link>;
}

export function CalendarView({ items, view, d, href }: { items: CalItem[]; view: CalView; d: string; href: (p: Record<string, string>) => string }) {
  const r = calRange(view, d);
  const on = (day: string) => items.filter((i) => i.start <= day && i.end >= day);
  const step = view === "month" ? (dir: number) => { const x = new Date(d + "T12:00:00Z"); x.setUTCMonth(x.getUTCMonth() + dir, 1); return x.toISOString().slice(0, 10); }
    : (dir: number) => addDays(d, dir * (view === "week" ? 7 : view === "day" ? 1 : 42));
  const title = view === "month" ? label(d, { month: "long", year: "numeric" }) : view === "day" ? label(d, { weekday: "long", day: "numeric", month: "long", year: "numeric" }) : `${label(r.from, { day: "numeric", month: "short" })} – ${label(r.to, { day: "numeric", month: "short", year: "numeric" })}`;
  const today = todayDubai();
  const days: string[] = []; for (let x = r.from; x <= r.to; x = addDays(x, 1)) days.push(x);

  return (
    <div>
      <div className="row between" style={{ marginBottom: 12 }}>
        <div className="row">
          <Link className="btn sm" href={href({ d: step(-1) })} aria-label="Previous">←</Link>
          <Link className="btn sm" href={href({ d: today })}>Today</Link>
          <Link className="btn sm" href={href({ d: step(1) })} aria-label="Next">→</Link>
          <h2 style={{ marginLeft: 8 }}>{title}</h2>
        </div>
        <div className="row" style={{ gap: 4 }}>
          {(["day", "week", "month", "agenda"] as CalView[]).map((v) => <Link key={v} className={`btn sm ${v === view ? "bone" : ""}`} href={href({ view: v })}>{v[0].toUpperCase() + v.slice(1)}</Link>)}
        </div>
      </div>
      <div className="row" style={{ gap: 14, marginBottom: 12, fontSize: 12 }}>
        <span className="row" style={{ gap: 6 }}><span className="ev event" style={{ margin: 0 }}>Event</span></span>
        <span className="ev milestone" style={{ margin: 0 }}>Milestone (◆ confirmed)</span>
        <span className="ev task" style={{ margin: 0 }}>Task</span>
        <span className="ev hold" style={{ margin: 0 }}>Provisional hold</span>
        <span className="ev pitch" style={{ margin: 0 }}>Pitch deadline</span>
      </div>
      {view === "month" && (
        <div className="cal">
          {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((x) => <div key={x} className="dh">{x}</div>)}
          {days.map((day) => {
            const its = on(day);
            return (
              <div key={day} className={`day ${day.slice(0, 7) !== d.slice(0, 7) ? "out" : ""} ${day === today ? "today" : ""}`}>
                <Link href={href({ view: "day", d: day })} className="dn">{Number(day.slice(8))}</Link>
                {its.slice(0, 4).map((i) => <Ev key={i.id + day} i={i} />)}
                {its.length > 4 && <Link href={href({ view: "day", d: day })} className="faint" style={{ fontSize: 11 }}>+{its.length - 4} more</Link>}
              </div>
            );
          })}
        </div>
      )}
      {view === "week" && (
        <div className="cal">
          {days.map((day) => <div key={day} className="dh">{label(day, { weekday: "short", day: "numeric" })}</div>)}
          {days.map((day) => <div key={day} className={`day ${day === today ? "today" : ""}`} style={{ minHeight: 320 }}>{on(day).map((i) => <Ev key={i.id + day} i={i} />)}</div>)}
        </div>
      )}
      {(view === "day" || view === "agenda") && (
        <div className="card" style={{ padding: 0 }}>
          <table className="t">
            <tbody>
              {days.filter((day) => on(day).length || view === "day").map((day) => (
                <tr key={day}>
                  <td style={{ width: 150, verticalAlign: "top" }} className={day === today ? "" : "muted"}><b>{label(day, { weekday: "short", day: "numeric", month: "short" })}</b></td>
                  <td>
                    {!on(day).length && <span className="faint">Nothing scheduled.</span>}
                    {on(day).map((i) => (
                      <div key={i.id + day} className="row between" style={{ padding: "4px 0" }}>
                        <span className="row" style={{ gap: 8 }}><span className={`ev ${i.kind === "booking" ? "hold" : i.kind}`} style={{ margin: 0, minWidth: 70, textAlign: "center" }}>{i.kind}</span><Link className="link" href={i.href}>{i.title}</Link>{i.projectRef && <span className="faint">{i.projectRef}</span>}</span>
                        <span className="faint" style={{ fontSize: 12 }}>{[i.time, i.who, i.status?.replace("_", " ")].filter(Boolean).join(" · ")}</span>
                      </div>
                    ))}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {view === "agenda" && !items.length && <div className="empty">Nothing in the next six weeks.</div>}
        </div>
      )}
    </div>
  );
}
