import Link from "next/link";
import { requireInternal } from "@/lib/auth";
import { assertCan, can } from "@/lib/permissions";
import { getStages } from "@/lib/org";
import { pipelineRows } from "@/lib/queries";
import { D, formatMoney } from "@/lib/money";
import { PageHead, Money, Badge, Kpi, fmtDate, OkNote } from "@/components/ui";
import { PipelineBoard } from "@/components/PipelineBoard";

export const metadata = { title: "Pipeline" };

export default async function Pipeline({ searchParams }: { searchParams: Promise<{ view?: string; owner?: string; ok?: string }> }) {
  const u = await requireInternal();
  assertCan(u, "pipeline:view");
  const sp = await searchParams;
  const stages = await getStages();
  let rows = await pipelineRows();
  if (sp.owner === "me") rows = rows.filter((r) => r.o.ownerId === u.id);
  const open = rows.filter((r) => !["won", "lost"].includes(r.o.stageKey));
  const won = rows.filter((r) => r.o.stageKey === "won");
  const lost = rows.filter((r) => r.o.stageKey === "lost");
  const sum = (xs: typeof rows, f: (r: (typeof rows)[number]) => string) => xs.reduce((a, r) => a.add(D(f(r))), D(0));
  const weighted = sum(open, (r) => r.weighted);
  const forecastGp = open.reduce((a, r) => a.add(D(r.weighted).mul(D(r.o.forecastMarginPct ?? 25)).div(100)), D(0));
  const decided = won.length + lost.length;
  const view = sp.view === "list" ? "list" : "board";
  const editable = can(u, "pipeline:edit");

  return (
    <>
      <PageHead kicker="Sales" title="Pipeline">
        <div className="seg">
          <Link className={`btn ${view === "board" ? "on" : ""}`} href={`/app/pipeline?view=board${sp.owner ? "&owner=" + sp.owner : ""}`}>Board</Link>
          <Link className={`btn ${view === "list" ? "on" : ""}`} href={`/app/pipeline?view=list${sp.owner ? "&owner=" + sp.owner : ""}`}>List</Link>
        </div>
        <div className="seg">
          <Link className={`btn ${sp.owner !== "me" ? "on" : ""}`} href={`/app/pipeline?view=${view}`}>Everyone</Link>
          <Link className={`btn ${sp.owner === "me" ? "on" : ""}`} href={`/app/pipeline?view=${view}&owner=me`}>Mine</Link>
        </div>
        {can(u, "pipeline:export") && <a className="btn" href="/api/export/opportunities">Export CSV</a>}
        {editable && <Link className="btn primary" href="/app/pipeline/new">Log enquiry</Link>}
      </PageHead>
      <OkNote m={sp.ok} />
      <div className="grid g4" style={{ marginBottom: 20 }}>
        <Kpi heat label="Open pipeline" value={formatMoney(sum(open, (r) => r.o.value))} sub={`${open.length} opportunities`} />
        <Kpi label="Weighted pipeline" value={formatMoney(weighted)} sub="Value x probability" />
        <Kpi label="Forecast gross profit" value={formatMoney(forecastGp)} sub="Weighted, at forecast margin (25% default)" />
        <Kpi label="Pitch conversion" value={decided ? `${Math.round((won.length / decided) * 100)}%` : "-"} sub={`${won.length} won · ${lost.length} lost`} />
      </div>
      {view === "board" ? (
        <PipelineBoard editable={editable} max={Math.max(1, ...stages.map((s) => rows.filter((r) => r.o.stageKey === s.key).reduce((a, r) => a + Number(r.o.value), 0)))}
          stages={stages.map((s) => ({ key: s.key, name: s.name, isWon: s.isWon, isLost: s.isLost }))}
          cards={rows.map((r) => ({ id: r.o.id, title: r.o.title, account: r.a.name, value: String(r.o.value), valueLabel: formatMoney(r.o.value), eventLabel: r.o.eventDate ? fmtDate(r.o.eventDate, false) : undefined, owner: r.owner?.name, stageKey: r.o.stageKey, nextAction: r.o.nextAction, overdue: !!r.overdue, noNextAction: !!r.noNextAction, stalled: !!r.stalled }))} />
      ) : (
        <div className="card" style={{ padding: 0 }}>
          <table className="t">
            <thead><tr><th>Ref</th><th>Opportunity</th><th>Account</th><th>Stage</th><th>Owner</th><th className="right">Value</th><th className="right">Prob.</th><th>Pitch</th><th>Event</th><th>Next action</th></tr></thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.o.id}>
                  <td className="mono faint">{r.o.ref}</td>
                  <td><Link className="link" href={`/app/opportunities/${r.o.id}`}>{r.o.title}</Link>{r.stalled && <> <Badge s="at_risk">stalled</Badge></>}</td>
                  <td>{r.a.name}</td>
                  <td><Badge s={r.o.stageKey}>{stages.find((s) => s.key === r.o.stageKey)?.name}</Badge></td>
                  <td>{r.owner?.name ?? "-"}</td>
                  <td className="right"><Money v={r.o.value} /></td>
                  <td className="right num">{r.o.probability}%</td>
                  <td className="nowrap">{fmtDate(r.o.pitchDeadline, false)}</td>
                  <td className="nowrap">{fmtDate(r.o.eventDate, false)}</td>
                  <td className={r.overdue ? "" : "muted"}>{r.o.nextAction ?? <span style={{ color: "var(--warn)" }}>None</span>}{r.o.nextActionDue && <span className="faint"> · {fmtDate(r.o.nextActionDue, false)}</span>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
