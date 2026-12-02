import Link from "next/link";
import { requireInternal } from "@/lib/auth";
import { assertCan, can } from "@/lib/permissions";
import { salesStats } from "@/lib/salesStats";
import { PageHead } from "@/components/ui";
import { HBars, RevenueChart } from "@/components/Charts";
import { compact, SERIES } from "@/lib/chartFormat";

export const metadata = { title: "Sales reports" };
export const dynamic = "force-dynamic";

const PERIODS = [{ k: "90", label: "Last 90 days", days: 90 }, { k: "365", label: "Last 12 months", days: 365 }, { k: "all", label: "All time", days: 0 }];

export default async function Reports({ searchParams }: { searchParams: Promise<{ p?: string }> }) {
  const u = await requireInternal();
  assertCan(u, "pipeline:view");
  const sp = await searchParams;
  const period = PERIODS.find((x) => x.k === sp.p) ?? PERIODS[1];
  const s = await salesStats({ days: period.days || undefined });
  const t = s.totals;
  const pct = (n: number | null) => (n === null ? "-" : `${n}%`);
  return (
    <>
      <PageHead kicker="Sales" title="Sales reports">
        <div className="seg">{PERIODS.map((x) => <Link key={x.k} href={`/app/reports?p=${x.k}`} className={`btn ${x.k === period.k ? "on" : ""}`}>{x.label}</Link>)}</div>
        {can(u, "pipeline:export") && <a className="btn" href="/api/export/opportunities">Export deals CSV</a>}
      </PageHead>
      <div className="grid g4" style={{ marginBottom: 16 }}>
        <div className="kpi heat"><div className="readout">Won</div><div className="v">{compact(t.wonValue)}</div><div className="s">{t.wonCount} deals · {period.label.toLowerCase()}</div></div>
        <div className="kpi"><div className="readout">Win rate</div><div className="v">{pct(t.winRate)}</div><div className="s">{t.wonCount} won, {t.lostCount} lost</div></div>
        <div className="kpi"><div className="readout">Average deal won</div><div className="v">{compact(t.avgDeal)}</div><div className="s">{t.avgMargin !== null ? `${t.avgMargin.toFixed(1)}% average forecast margin` : ""}</div></div>
        <div className="kpi"><div className="readout">Time to close</div><div className="v">{t.avgDaysToClose ?? "-"} days</div><div className="s">enquiry logged to won</div></div>
      </div>
      <div className="card" style={{ marginBottom: 16 }}>
        <div className="card-head"><h2>Won by month and forecast</h2><span className="faint" style={{ fontSize: 12 }}>{compact(s.undated)} weighted pipeline has no expected decision date</span></div>
        <RevenueChart actual={s.wonByMonth} forecast={s.forecast} />
      </div>
      <div className="grid g2" style={{ marginBottom: 16 }}>
        <div className="card">
          <h2 style={{ marginBottom: 14 }}>By owner</h2>
          <table className="t">
            <thead><tr><th>Owner</th><th className="right">Won</th><th className="right">Win rate</th><th className="right">Avg deal</th><th className="right">Open</th></tr></thead>
            <tbody>{s.byOwner.map((x) => <tr key={x.key}><td>{x.label}</td><td className="right num">{compact(x.wonValue)} <span className="faint">({x.won})</span></td><td className="right num">{pct(x.winRate)}</td><td className="right num">{compact(x.avgDeal)}</td><td className="right num">{compact(x.openValue)} <span className="faint">({x.openCount})</span></td></tr>)}</tbody>
          </table>
        </div>
        <div className="card">
          <h2 style={{ marginBottom: 14 }}>By source</h2>
          <table className="t">
            <thead><tr><th>Source</th><th className="right">Won</th><th className="right">Win rate</th><th className="right">Decided</th><th className="right">Open</th></tr></thead>
            <tbody>{s.bySource.map((x) => <tr key={x.key}><td>{x.label}</td><td className="right num">{compact(x.wonValue)}</td><td className="right num">{pct(x.winRate)}</td><td className="right num">{x.won + x.lost}</td><td className="right num">{compact(x.open)}</td></tr>)}</tbody>
          </table>
        </div>
      </div>
      <div className="grid g2">
        <div className="card">
          <div className="card-head"><h2>Why we lose</h2><span className="faint" style={{ fontSize: 12 }}>{t.lostCount} lost deals</span></div>
          {s.lossReasons.length ? <HBars kind="int" color={SERIES[1]} rows={s.lossReasons.map((r) => ({ label: r.label, value: r.count }))} /> : <p className="faint">No lost deals in this period.</p>}
        </div>
        <div className="card">
          <div className="card-head"><h2>New enquiries per month</h2><span className="faint" style={{ fontSize: 12 }}>last 12 months</span></div>
          <HBars kind="int" color={SERIES[3]} rows={s.createdByMonth.map((m) => ({ label: `${m.label} ${m.key.slice(0, 4)}`, value: m.value }))} />
        </div>
      </div>
      <div className="grid g2" style={{ marginTop: 16 }}>
        <div className="card">
          <div className="card-head"><h2>Top clients</h2><span className="faint" style={{ fontSize: 12 }}>won value</span></div>
          {s.topAccounts.length ? <HBars color={SERIES[2]} rows={s.topAccounts.map((a) => ({ label: a.label, value: a.value, note: `${a.deals} deal${a.deals > 1 ? "s" : ""}`, href: `/app/accounts/${a.id}` }))} /> : <p className="faint">No wins in this period.</p>}
        </div>
        <div className="card">
          <div className="card-head"><h2>Open pipeline by stage</h2></div>
          <HBars ramp rows={s.funnel.map((f) => ({ label: f.label, value: f.value, note: `${f.count}` }))} />
        </div>
      </div>
    </>
  );
}
