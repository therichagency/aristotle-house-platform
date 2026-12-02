import { formatMoney } from "@/lib/money";

export function PageHead({ kicker, title, children }: { kicker?: React.ReactNode; title: React.ReactNode; children?: React.ReactNode }) {
  return (
    <div className="page-head">
      <div>
        {kicker && <div className="readout"><span className="dot" />{kicker}</div>}
        <h1>{title}</h1>
      </div>
      {children && <div className="row">{children}</div>}
    </div>
  );
}

export function Money({ v, c = "AED", d = 0 }: { v: string | number | null | undefined; c?: string; d?: number }) {
  return <span className="num nowrap">{formatMoney(v ?? 0, c, d)}</span>;
}

export function Initials({ name }: { name?: string | null }) {
  const n = (name ?? "?").split(/\s+/).map((s) => s[0]).slice(0, 2).join("").toUpperCase();
  return <span className="avatar" title={name ?? ""}>{n}</span>;
}

const tone: Record<string, string> = {
  enquiry: "", qualifying: "violet", briefed: "violet", costing: "violet", proposal_sent: "pink", negotiation: "pink",
  won: "good", lost: "bad", draft: "", issued: "pink", approved: "good", superseded: "", revision_requested: "warn",
  todo: "", in_progress: "violet", blocked: "bad", done: "good", invited: "", pending: "warn", suspended: "bad",
  planning: "violet", production: "pink", live: "good", provisional: "warn", confirmed: "good", released: "",
  high: "warn", urgent: "bad", low: "", normal: "", go: "good", no_go: "bad", upcoming: "", at_risk: "warn",
  rejected: "bad",
};
export function Badge({ s, children }: { s: string; children?: React.ReactNode }) {
  return <span className={`badge ${tone[s] ?? ""}`}>{children ?? s.replace(/_/g, " ")}</span>;
}

export function Kpi({ label, value, sub, heat }: { label: string; value: React.ReactNode; sub?: React.ReactNode; heat?: boolean }) {
  return (
    <div className={`kpi ${heat ? "heat" : ""}`}>
      <div className="readout">{label}</div>
      <div className="v">{value}</div>
      {sub && <div className="s">{sub}</div>}
    </div>
  );
}

export function fmtDate(d: string | Date | null | undefined, withYear = true) {
  if (!d) return "-";
  const date = typeof d === "string" ? new Date(d.length === 10 ? d + "T00:00:00" : d) : d;
  return date.toLocaleDateString("en-GB", { day: "numeric", month: "short", ...(withYear ? { year: "numeric" } : {}), timeZone: "Asia/Dubai" });
}
export function fmtDateTime(d: string | Date | null | undefined) {
  if (!d) return "-";
  const date = typeof d === "string" ? new Date(d) : d;
  return date.toLocaleString("en-GB", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "Asia/Dubai" });
}

export function ErrorNote({ e }: { e?: string }) {
  if (!e) return null;
  return <div className="notice bad" style={{ marginBottom: 16 }}>{decodeURIComponent(e)}</div>;
}
export function OkNote({ m }: { m?: string }) {
  if (!m) return null;
  return <div className="notice good" style={{ marginBottom: 16 }}>{decodeURIComponent(m)}</div>;
}
