"use client";
import { useEffect, useId, useRef, useState } from "react";
import { SERIES, SEQ, compact } from "@/lib/chartFormat";
export { SERIES, compact };

const full = (v: number, cur = "AED") => `${cur} ${Math.round(v).toLocaleString("en-GB")}`;

function useReduced() {
  const [r, setR] = useState(false);
  useEffect(() => { setR(window.matchMedia("(prefers-reduced-motion: reduce)").matches); }, []);
  return r;
}
function useInView<T extends Element>() {
  const ref = useRef<T>(null);
  const [seen, setSeen] = useState(false);
  useEffect(() => {
    if (!ref.current) return;
    const io = new IntersectionObserver(([e]) => { if (e.isIntersecting) { setSeen(true); io.disconnect(); } }, { threshold: 0.2 });
    io.observe(ref.current); return () => io.disconnect();
  }, []);
  return [ref, seen] as const;
}

export function CountUp({ value, kind = "money", currency = "AED", decimals = 0, suffix = "" }: { value: number; kind?: "money" | "int" | "pct" | "compact"; currency?: string; decimals?: number; suffix?: string }) {
  const reduced = useReduced();
  const [ref, seen] = useInView<HTMLSpanElement>();
  const [v, setV] = useState(0);
  useEffect(() => {
    if (!seen) return;
    if (reduced) { setV(value); return; }
    let raf = 0; const t0 = performance.now(); const dur = 1300;
    const tick = (t: number) => { const p = Math.min(1, (t - t0) / dur); setV(value * (1 - Math.pow(1 - p, 3))); if (p < 1) raf = requestAnimationFrame(tick); };
    raf = requestAnimationFrame(tick); return () => cancelAnimationFrame(raf);
  }, [value, seen, reduced]);
  const text = kind === "money" ? full(v, currency) : kind === "compact" ? compact(v, currency) : kind === "pct" ? `${v.toFixed(decimals)}%` : Math.round(v).toLocaleString("en-GB");
  return <span ref={ref} className="num">{text}{suffix}</span>;
}

export function Sparkline({ values, color = SERIES[0], height = 40 }: { values: number[]; color?: string; height?: number }) {
  const w = 160, h = height, max = Math.max(1, ...values);
  const pts = values.map((v, i) => [ (i / Math.max(1, values.length - 1)) * w, h - 3 - (v / max) * (h - 8) ]);
  const d = pts.map((p, i) => `${i ? "L" : "M"}${p[0].toFixed(1)},${p[1].toFixed(1)}`).join("");
  const id = `g${useId().replace(/:/g, "")}`;
  return (
    <svg viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none" className="spark" aria-hidden="true">
      <defs><linearGradient id={id} x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor={color} stopOpacity=".35" /><stop offset="1" stopColor={color} stopOpacity="0" /></linearGradient></defs>
      <path d={`${d}L${w},${h}L0,${h}Z`} fill={`url(#${id})`} className="spark-area" />
      <path d={d} fill="none" stroke={color} strokeWidth="2" vectorEffect="non-scaling-stroke" pathLength={1} className="spark-line" />
      {pts.length > 0 && <circle cx={pts[pts.length - 1][0]} cy={pts[pts.length - 1][1]} r="3" fill={color} className="spark-dot" />}
    </svg>
  );
}

type Tip = { x: number; y: number; html: React.ReactNode } | null;
function TipBox({ tip }: { tip: Tip }) {
  if (!tip) return null;
  return <div className="chart-tip" style={{ left: tip.x, top: tip.y }}>{tip.html}</div>;
}

/** Won revenue for the last 12 months, then the weighted forecast for the next 6. One measure, one axis. */
export function RevenueChart({ actual, forecast, currency = "AED" }: { actual: { label: string; value: number }[]; forecast: { label: string; value: number }[]; currency?: string }) {
  const [ref, seen] = useInView<HTMLDivElement>();
  const [tip, setTip] = useState<Tip>(null);
  const data = [...actual.map((d) => ({ ...d, f: false })), ...forecast.map((d) => ({ ...d, f: true }))];
  const W = 900, H = 260, L = 56, B = 26, T = 12;
  const raw = Math.max(1, ...data.map((d) => d.value));
  const step = Math.pow(10, Math.floor(Math.log10(raw))) * (raw / Math.pow(10, Math.floor(Math.log10(raw))) > 5 ? 2 : raw / Math.pow(10, Math.floor(Math.log10(raw))) > 2 ? 1 : 0.5);
  const max = Math.ceil(raw / step) * step;
  const ticks = Array.from({ length: Math.round(max / step) + 1 }, (_, i) => i * step);
  const bw = (W - L) / data.length; const gap = Math.min(10, bw * 0.28);
  const y = (v: number) => T + (H - T - B) * (1 - v / max);
  return (
    <div ref={ref} className={`chart ${seen ? "in" : ""}`} onMouseLeave={() => setTip(null)}>
      <svg viewBox={`0 0 ${W} ${H}`} className="chart-svg" role="img" aria-label="Won revenue by month and weighted forecast">
        <defs><pattern id="hatch" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="6" height="6" fill="rgba(123,102,255,.16)" /><line x1="0" y1="0" x2="0" y2="6" stroke={SERIES[0]} strokeWidth="2" strokeOpacity=".7" /></pattern></defs>
        {ticks.map((t) => <g key={t}><line x1={L} x2={W} y1={y(t)} y2={y(t)} className="grid" /><text x={L - 8} y={y(t) + 4} className="axis" textAnchor="end">{compact(t, "")}</text></g>)}
        <line x1={L + actual.length * bw} x2={L + actual.length * bw} y1={T} y2={H - B} className="today-line" />
        <text x={L + actual.length * bw + 6} y={T + 10} className="axis">forecast</text>
        {data.map((d, i) => {
          const x = L + i * bw + gap / 2, h = Math.max(d.value > 0 ? 2 : 0, H - B - y(d.value));
          return (
            <g key={i} onMouseMove={(e) => { const r = (e.currentTarget.ownerSVGElement!.parentElement as HTMLElement).getBoundingClientRect(); setTip({ x: e.clientX - r.left, y: e.clientY - r.top, html: <><div className="faint">{d.label}{d.f ? " · forecast" : ""}</div><b>{full(d.value, currency)}</b>{d.f && <div className="faint" style={{ fontSize: 11 }}>value x probability</div>}</> }); }}>
              <rect x={L + i * bw} y={T} width={bw} height={H - T - B} fill="transparent" />
              <path className="bar" style={{ animationDelay: `${i * 45}ms` }} d={roundedTop(x, H - B - h, bw - gap, h, 4)} fill={d.f ? "url(#hatch)" : SERIES[0]} stroke={d.f ? SERIES[0] : "none"} strokeOpacity=".6" />
              <text x={x + (bw - gap) / 2} y={H - 8} className="axis" textAnchor="middle">{d.label}</text>
            </g>
          );
        })}
      </svg>
      <div className="legend"><span><i style={{ background: SERIES[0] }} />Won</span><span><i className="hatch" />Weighted forecast</span></div>
      <TipBox tip={tip} />
    </div>
  );
}
function roundedTop(x: number, y: number, w: number, h: number, r: number) {
  if (h <= 0) return "";
  const rr = Math.min(r, h, w / 2);
  return `M${x},${y + h}V${y + rr}Q${x},${y} ${x + rr},${y}H${x + w - rr}Q${x + w},${y} ${x + w},${y + rr}V${y + h}Z`;
}

/** Horizontal bars, one hue. Used for the stage funnel, sources, owners, loss reasons. */
export function HBars({ rows, kind = "money", currency = "AED", color = SERIES[0], ramp = false }: { rows: { label: string; value: number; note?: string; href?: string }[]; kind?: "money" | "int"; currency?: string; color?: string; ramp?: boolean }) {
  const [ref, seen] = useInView<HTMLDivElement>();
  const max = Math.max(1, ...rows.map((r) => r.value));
  return (
    <div ref={ref} className={`hbars ${seen ? "in" : ""}`}>
      {rows.map((r, i) => (
        <div key={r.label} className="hb-row" title={`${r.label}: ${kind === "money" ? full(r.value, currency) : r.value}`}>
          <div className="hb-label">{r.href ? <a className="link" href={r.href}>{r.label}</a> : r.label}{r.note && <span className="faint"> · {r.note}</span>}</div>
          <div className="hb-track"><i style={{ width: `${(r.value / max) * 100}%`, background: ramp ? SEQ[Math.min(SEQ.length - 1, 1 + Math.floor((i / Math.max(1, rows.length - 1)) * (SEQ.length - 2)))] : color, animationDelay: `${i * 70}ms` }} /></div>
          <div className="hb-val num">{kind === "money" ? compact(r.value, currency) : r.value}</div>
        </div>
      ))}
    </div>
  );
}

/** Activity per day for the last N weeks. Sequential violet; darker means busier. */
export function Heatmap({ cells }: { cells: { date: string; count: number; future: boolean }[] }) {
  const [ref, seen] = useInView<HTMLDivElement>();
  const [tip, setTip] = useState<Tip>(null);
  const max = Math.max(1, ...cells.map((c) => c.count));
  const weeks = Math.ceil(cells.length / 7);
  const level = (n: number) => (n === 0 ? -1 : Math.min(4, Math.floor((n / max) * 4.999)));
  return (
    <div ref={ref} className={`heat ${seen ? "in" : ""}`} onMouseLeave={() => setTip(null)}>
      <div className="heat-days">{["Mon", "", "Wed", "", "Fri", "", "Sun"].map((d, i) => <span key={i}>{d}</span>)}</div>
      <div className="heat-grid" style={{ gridTemplateColumns: `repeat(${weeks}, 1fr)` }}>
        {Array.from({ length: weeks }).map((_, w) => (
          <div key={w} className="heat-col">
            {cells.slice(w * 7, w * 7 + 7).map((c, d) => {
              const l = level(c.count);
              return <i key={c.date} className={c.future ? "future" : ""} style={{ background: c.future ? "transparent" : l < 0 ? "rgba(255,255,255,.045)" : SEQ[l], animationDelay: `${(w * 7 + d) * 6}ms` }}
                onMouseMove={(e) => { const r = (e.currentTarget.closest(".heat") as HTMLElement).getBoundingClientRect(); setTip({ x: e.clientX - r.left, y: e.clientY - r.top, html: <><div className="faint">{new Date(c.date + "T00:00:00").toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" })}</div><b>{c.count} logged</b></> }); }} />;
            })}
          </div>
        ))}
      </div>
      <div className="heat-key faint"><span>Quiet</span>{[-1, 0, 1, 2, 3, 4].map((l) => <i key={l} style={{ background: l < 0 ? "rgba(255,255,255,.045)" : SEQ[l] }} />)}<span>Busy</span></div>
      <TipBox tip={tip} />
    </div>
  );
}

export function Ring({ pct, label, color = SERIES[1] }: { pct: number | null; label: string; color?: string }) {
  const [ref, seen] = useInView<HTMLDivElement>();
  const r = 42, c = 2 * Math.PI * r, p = Math.max(0, Math.min(100, pct ?? 0));
  return (
    <div ref={ref} className={`ring ${seen ? "in" : ""}`}>
      <svg viewBox="0 0 100 100"><circle cx="50" cy="50" r={r} className="ring-bg" /><circle cx="50" cy="50" r={r} className="ring-fg" stroke={color} strokeDasharray={c} style={{ ["--off" as string]: c * (1 - p / 100), strokeDashoffset: seen ? c * (1 - p / 100) : c }} /></svg>
      <div className="ring-c"><b>{pct === null ? "-" : <CountUp value={p} kind="pct" />}</b><span>{label}</span></div>
    </div>
  );
}
