"use client";
import Link from "next/link";
import { useOptimistic, useState, useTransition } from "react";
import { moveStage } from "@/app/actions/crm";
import { formatMoney } from "@/lib/money";

export type BoardCard = {
  id: string; title: string; account: string; value: string; valueLabel: string; eventLabel?: string; owner?: string;
  stageKey: string; nextAction?: string | null; overdue: boolean; noNextAction: boolean; stalled: boolean;
};
export type BoardStage = { key: string; name: string; isWon: boolean; isLost: boolean };

const initials = (n?: string) => (n ?? "?").split(/\s+/).map((s) => s[0]).slice(0, 2).join("").toUpperCase();

export function PipelineBoard({ stages, cards, editable, max }: { stages: BoardStage[]; cards: BoardCard[]; editable: boolean; max: number }) {
  const [optimistic, setOptimistic] = useOptimistic(cards, (state, m: { id: string; stageKey: string }) => state.map((c) => (c.id === m.id ? { ...c, stageKey: m.stageKey } : c)));
  const [over, setOver] = useState<string | null>(null);
  const [dragId, setDragId] = useState<string | null>(null);
  const [, start] = useTransition();
  const targetable = (s: BoardStage) => !s.isLost;

  function move(id: string, stageKey: string) {
    const card = optimistic.find((c) => c.id === id);
    if (!card || card.stageKey === stageKey) return;
    start(async () => {
      setOptimistic({ id, stageKey });
      const fd = new FormData(); fd.set("id", id); fd.set("stageKey", stageKey);
      await moveStage(fd);
    });
  }

  return (
    <div className="kanban">
      {stages.map((s) => {
        const col = optimistic.filter((c) => c.stageKey === s.key);
        const sum = col.reduce((a, c) => a + Number(c.value), 0);
        return (
          <div key={s.key} className={`kcol ${over === s.key ? "over" : ""}`}
            onDragOver={(e) => { if (editable && targetable(s)) { e.preventDefault(); setOver(s.key); } }}
            onDragLeave={() => setOver((o) => (o === s.key ? null : o))}
            onDrop={(e) => { e.preventDefault(); setOver(null); const id = e.dataTransfer.getData("text/plain"); if (id && targetable(s)) move(id, s.key); }}>
            <h4><span>{s.name}<span className="cnt">{col.length}</span></span><span className="faint num" style={{ fontWeight: 500 }}>{col.length ? formatMoney(sum) : ""}</span></h4>
            <div className="kbar"><i style={{ width: `${max ? Math.min(100, (sum / max) * 100) : 0}%` }} /></div>
            {col.map((c) => {
              const locked = !editable || stages.find((x) => x.key === c.stageKey)?.isLost || stages.find((x) => x.key === c.stageKey)?.isWon;
              return (
                <div key={c.id} className={`kcard ${c.stalled ? "stalled" : ""} ${dragId === c.id ? "dragging" : ""}`} draggable={!locked}
                  onDragStart={(e) => { e.dataTransfer.setData("text/plain", c.id); e.dataTransfer.effectAllowed = "move"; setDragId(c.id); }}
                  onDragEnd={() => setDragId(null)}>
                  <Link href={`/app/opportunities/${c.id}`} draggable={false}>
                    <div className="t1">{c.title}</div>
                    <div className="faint" style={{ fontSize: 12 }}>{c.account}</div>
                    <div className="row between" style={{ marginTop: 10 }}>
                      <span className="num" style={{ fontWeight: 600 }}>{c.valueLabel}</span>
                      <span className="row" style={{ gap: 8 }}>{c.eventLabel && <span className="faint" style={{ fontSize: 11 }}>{c.eventLabel}</span>}<span className="avatar" title={c.owner}>{initials(c.owner)}</span></span>
                    </div>
                    {c.nextAction && <div style={{ fontSize: 12, marginTop: 8, color: c.overdue ? "var(--bad)" : "var(--text-2)" }}>{c.overdue ? "Overdue: " : "Next: "}{c.nextAction}</div>}
                    {c.noNextAction && <div style={{ fontSize: 12, marginTop: 8, color: "var(--warn)" }}>No next action set</div>}
                  </Link>
                  {!locked && (
                    <select className="kmove" aria-label="Move to stage" value={c.stageKey} onChange={(e) => move(c.id, e.target.value)}>
                      {stages.filter(targetable).map((x) => <option key={x.key} value={x.key}>{x.name}</option>)}
                    </select>
                  )}
                </div>
              );
            })}
            {!col.length && <div className="faint" style={{ fontSize: 12, padding: "18px 6px", textAlign: "center" }}>{editable && targetable(s) ? "Drop a deal here" : "Nothing here"}</div>}
          </div>
        );
      })}
    </div>
  );
}
