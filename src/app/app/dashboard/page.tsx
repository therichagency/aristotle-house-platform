import Link from "next/link";
import { requireInternal } from "@/lib/auth";
import { assertCan } from "@/lib/permissions";
import { salesStats, activityHeat, deliveryStats } from "@/lib/salesStats";
import { CountUp, Sparkline, RevenueChart, HBars, Heatmap, Ring } from "@/components/Charts";
import { compact, SERIES } from "@/lib/chartFormat";
import { fmtDate } from "@/components/ui";

export const metadata = { title: "Dashboard" };
export const dynamic = "force-dynamic";

export default async function Dashboard() {
  const u = await requireInternal();
  assertCan(u, "pipeline:view");
  const [s, heat, del] = await Promise.all([salesStats({ days: 365 }), activityHeat(16), deliveryStats()]);
  const t = s.totals;
  const year = new Date().getFullYear();
  const lastQ = s.wonByMonth.slice(-3).reduce((a, m) => a + m.value, 0);
  const prevQ = s.wonByMonth.slice(-6, -3).reduce((a, m) => a + m.value, 0);
  const qDelta = prevQ ? Math.round(((lastQ - prevQ) / prevQ) * 100) : null;
  const forecastTotal = s.forecast.reduce((a, m) => a + m.value, 0);
  const t0 = new Date(Date.now() + 4 * 3600e3).toISOString().slice(0, 10);
  const daysTo = (d: string | null) => (d ? Math.round((new Date(d + "T00:00:00").getTime() - new Date(t0 + "T00:00:00").getTime()) / 864e5) : null);

  return (
    <div className="dash">
      <section className="dash-hero">
        <div className="orb o1" /><div className="orb o2" /><div className="orb o3" />
        <div className="dash-hero-main">
          <div className="readout"><span className="dot" />Aristotle House · {new Date().toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", timeZone: "Asia/Dubai" })}</div>
          <div className="hero-label">Won in {year}</div>
          <div className="hero-num"><CountUp value={t.wonThisYear} kind="money" /></div>
          <div className="row" style={{ gap: 14 }}>
            {qDelta !== null && <span className={`delta ${qDelta >= 0 ? "up" : "down"}`}>{qDelta >= 0 ? "▲" : "▼"} {Math.abs(qDelta)}% last 3 months vs the 3 before</span>}
            <span className="muted" style={{ fontSize: 13 }}>{t.wonCount} deals won · {t.lostCount} lost in the last 12 months</span>
          </div>
        </div>
        <div className="dash-hero-spark"><Sparkline values={s.wonByMonth.map((m) => m.value)} height={90} color="#B3A6FF" /><div className="faint" style={{ fontSize: 11, textAlign: "right" }}>Won per month, last 12 months</div></div>
      </section>

      <div className="dash-kpis">
        <Link href="/app/pipeline" className="dk"><span className="readout">Open pipeline</span><b><CountUp value={t.openValue} kind="compact" /></b><small>{t.openCount} live deals</small><Sparkline values={s.createdByMonth.map((m) => m.value)} color={SERIES[1]} /></Link>
        <Link href="/app/pipeline?view=list" className="dk"><span className="readout">Weighted pipeline</span><b><CountUp value={t.weighted} kind="compact" /></b><small>value x probability</small><i className="dk-bar"><i style={{ width: `${t.openValue ? (t.weighted / t.openValue) * 100 : 0}%` }} /></i></Link>
        <Link href="/app/reports" className="dk"><span className="readout">Average deal</span><b><CountUp value={t.avgDeal} kind="compact" /></b><small>{t.avgDaysToClose !== null ? `${t.avgDaysToClose} days from enquiry to win` : "no wins yet"}</small></Link>
        <Link href="/app/finance" className="dk"><span className="readout">Average margin on wins</span><b>{t.avgMargin !== null ? <CountUp value={t.avgMargin} kind="pct" decimals={1} /> : "-"}</b><small>forecast gross margin</small><i className="dk-bar"><i style={{ width: `${Math.min(100, (t.avgMargin ?? 0) * 2)}%`, background: SERIES[2] }} /></i></Link>
      </div>

      <div className="dash-row r21">
        <section className="card dash-card">
          <div className="card-head"><div><h2>Revenue</h2><p className="faint" style={{ fontSize: 12.5, margin: "4px 0 0" }}>Won by month, then {compact(forecastTotal)} weighted forecast over the next six months</p></div><Link href="/app/reports" className="btn ghost sm">Reports</Link></div>
          <RevenueChart actual={s.wonByMonth} forecast={s.forecast} />
        </section>
        <section className="card dash-card center">
          <h2 style={{ alignSelf: "flex-start" }}>Win rate</h2>
          <Ring pct={t.winRate} label="of decided pitches" />
          <div className="mini-stats">
            <div><b>{t.wonCount}</b><span>won</span></div><div><b>{t.lostCount}</b><span>lost</span></div><div><b>{t.avgDaysToClose ?? "-"}</b><span>days to close</span></div>
          </div>
        </section>
      </div>

      <div className="dash-row r11">
        <section className="card dash-card">
          <div className="card-head"><h2>Pipeline by stage</h2><span className="faint" style={{ fontSize: 12 }}>{compact(t.openValue)} open</span></div>
          <HBars ramp rows={s.funnel.map((f) => ({ label: f.label, value: f.value, note: `${f.count} deal${f.count === 1 ? "" : "s"}` }))} />
        </section>
        <section className="card dash-card">
          <div className="card-head"><h2>Where wins come from</h2><span className="faint" style={{ fontSize: 12 }}>won value · win rate</span></div>
          <HBars color={SERIES[1]} rows={s.bySource.map((x) => ({ label: x.label, value: x.wonValue, note: x.winRate !== null ? `${x.winRate}% win rate` : "no decisions yet" }))} />
        </section>
      </div>

      <div className="dash-row r11">
        <section className="card dash-card">
          <div className="card-head"><h2>Team</h2><span className="faint" style={{ fontSize: 12 }}>won in the last 12 months</span></div>
          <HBars color={SERIES[2]} rows={s.byOwner.map((x) => ({ label: x.label, value: x.wonValue, note: `${x.won} won${x.winRate !== null ? `, ${x.winRate}%` : ""} · ${compact(x.openValue)} open` }))} />
        </section>
        <section className="card dash-card">
          <div className="card-head"><h2>Sales activity</h2><span className="faint" style={{ fontSize: 12 }}>{heat.total} calls, emails and meetings in 16 weeks</span></div>
          <Heatmap cells={heat.cells} />
        </section>
      </div>

      <div className="dash-row r21">
        <section className="card dash-card">
          <div className="card-head"><h2>In delivery</h2><Link href="/app/projects" className="btn ghost sm">All projects</Link></div>
          {!del.projects.length && <p className="faint">No live projects.</p>}
          <div className="proj-list">
            {del.projects.map((p) => {
              const pct = p.total ? Math.round((p.done / p.total) * 100) : 0; const d = daysTo(p.event);
              return (
                <Link key={p.id} href={`/app/projects/${p.id}`} className="proj">
                  <div style={{ minWidth: 0 }}><div style={{ fontWeight: 600 }}>{p.name}</div><div className="faint" style={{ fontSize: 12 }}>{p.ref} · {p.phase}{p.overdue ? <span style={{ color: "var(--bad)" }}> · {p.overdue} overdue</span> : ""}</div></div>
                  <div className="proj-bar"><i style={{ width: `${pct}%` }} /></div>
                  <div className="num" style={{ width: 44, textAlign: "right" }}>{pct}%</div>
                  <div className="proj-count">{d !== null ? <><b>{d < 0 ? "Done" : d}</b><span>{d < 0 ? fmtDate(p.event, false) : d === 1 ? "day to go" : "days to go"}</span></> : <span className="faint">no date</span>}</div>
                </Link>
              );
            })}
          </div>
        </section>
        <section className="card dash-card">
          <h2 style={{ marginBottom: 14 }}>Waiting on others</h2>
          <div className="ops">
            <Link href="/app/projects" className="op"><b><CountUp value={del.creative.inReview} kind="int" /></b><span>creative with clients</span></Link>
            <Link href="/app/projects" className="op"><b><CountUp value={del.creative.changes} kind="int" /></b><span>changes to make</span></Link>
            <Link href="/app/pipeline" className="op"><b><CountUp value={del.rfq.waiting} kind="int" /></b><span>quotes awaited</span></Link>
            <Link href="/app/pipeline" className="op"><b><CountUp value={del.rfq.quoted} kind="int" /></b><span>quotes to review</span></Link>
          </div>
          {s.topAccounts.length > 0 && <>
            <div className="readout" style={{ margin: "18px 0 10px" }}>Top clients this year</div>
            <ol className="top-acc">{s.topAccounts.slice(0, 5).map((a, i) => <li key={a.id}><span className="rank">{i + 1}</span><Link className="link" href={`/app/accounts/${a.id}`}>{a.label}</Link><span className="num faint" style={{ marginLeft: "auto" }}>{compact(a.value)}</span></li>)}</ol>
          </>}
        </section>
      </div>
    </div>
  );
}
