import { asc } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireInternal } from "@/lib/auth";
import { can } from "@/lib/permissions";
import { COST_CATEGORIES, UNITS } from "@/lib/org";
import { LAYOUTS } from "@/lib/proposal-types";
import { WORKSTREAMS } from "@/lib/scheduling";
import { addRateCardItem, toggleRateCardItem } from "@/app/actions/admin";
import { PageHead, Money, Badge, OkNote } from "@/components/ui";

export const metadata = { title: "Library" };

export default async function Library({ searchParams }: { searchParams: Promise<{ ok?: string }> }) {
  const u = await requireInternal();
  const sp = await searchParams;
  const [rates, budgets, ptpl, jtpl] = await Promise.all([
    db.select().from(schema.rateCardItems).orderBy(asc(schema.rateCardItems.category)),
    db.select().from(schema.budgetTemplates), db.select().from(schema.proposalTemplates), db.select().from(schema.projectTemplates),
  ]);
  const showCost = can(u, "costing:view");
  return (
    <>
      <PageHead kicker="Reusable" title="Library" />
      <OkNote m={sp.ok} />
      <div className="grid g3" style={{ marginBottom: 16 }}>
        {ptpl.map((t) => <div key={t.id} className="card"><div className="readout">Proposal template · {t.theme}</div><h3 style={{ margin: "6px 0" }}>{t.name}</h3><p className="muted" style={{ fontSize: 13 }}>{t.description}</p><div className="faint" style={{ fontSize: 12 }}>{t.defaultSections.map((s) => LAYOUTS[s.layout as keyof typeof LAYOUTS]).join(" · ")}</div></div>)}
      </div>
      <div className="grid g2">
        <div className="card">
          <h2 style={{ marginBottom: 12 }}>Project templates</h2>
          {jtpl.map((t) => (
            <details key={t.id} className="box" style={{ marginBottom: 8 }}>
              <summary>{t.name} <span className="faint">· {t.milestones.length} milestones · {t.tasks.length} tasks</span></summary>
              <p className="muted" style={{ fontSize: 13, margin: "8px 0" }}>{t.description}</p>
              <table className="t"><tbody>{t.tasks.map((x) => <tr key={x.key}><td>{x.title}</td><td className="faint" style={{ fontSize: 12 }}>{WORKSTREAMS.find((w) => w.key === x.workstream)?.name}</td><td className="faint nowrap" style={{ fontSize: 12 }}>{Math.abs(x.offsetDays)}d {x.offsetDays < 0 ? "before" : "after"} {x.anchor.replace(/_/g, " ")}</td></tr>)}</tbody></table>
            </details>
          ))}
        </div>
        {showCost && (
          <div className="card">
            <h2 style={{ marginBottom: 12 }}>Budget templates</h2>
            {budgets.map((b) => <details key={b.id} className="box" style={{ marginBottom: 8 }}><summary>{b.name} <span className="faint">· {b.lines.length} lines</span></summary><table className="t"><tbody>{b.lines.map((l, i) => <tr key={i}><td className="faint">{l.category}</td><td>{l.description}</td><td className="right"><Money v={l.unitCost} d={0} /></td></tr>)}</tbody></table></details>)}
          </div>
        )}
      </div>
      {showCost && (
        <div className="card" id="rates" style={{ marginTop: 16 }}>
          <h2 style={{ marginBottom: 12 }}>Internal rate card</h2>
          <table className="t"><thead><tr><th>Category</th><th>Item</th><th>Unit</th><th className="right">Cost rate</th><th className="right">Default markup</th><th /></tr></thead>
            <tbody>{rates.map((r) => <tr key={r.id} style={{ opacity: r.isActive ? 1 : .45 }}><td>{r.category}</td><td>{r.description} {r.isFee && <Badge s="violet">fee</Badge>}</td><td>{r.unit.replace("_", " ")}</td><td className="right"><Money v={r.costRate} d={2} /></td><td className="right num">{r.defaultMarkupPct}%</td><td className="right">{can(u, "library:edit") && <form action={toggleRateCardItem}><input type="hidden" name="id" value={r.id} /><button className="btn ghost sm">{r.isActive ? "Retire" : "Restore"}</button></form>}</td></tr>)}</tbody></table>
          {can(u, "library:edit") && (
            <form action={addRateCardItem} className="row" style={{ marginTop: 12 }}>
              <select name="category" style={{ width: 150 }}>{COST_CATEGORIES.map((c) => <option key={c}>{c}</option>)}</select>
              <input name="description" placeholder="Item" required style={{ flex: 1 }} />
              <select name="unit" style={{ width: 110 }}>{UNITS.map((x) => <option key={x} value={x}>{x.replace("_", " ")}</option>)}</select>
              <input name="costRate" placeholder="Cost" style={{ width: 100 }} />
              <input name="defaultMarkupPct" placeholder="Markup %" style={{ width: 90 }} />
              <label className="row" style={{ gap: 4 }}><input type="checkbox" name="isFee" />Fee</label>
              <button className="btn">Add</button>
            </form>
          )}
        </div>
      )}
    </>
  );
}
