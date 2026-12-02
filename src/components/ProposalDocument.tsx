import type { ClientProposalSnapshot, SnapshotSection, SnapshotOption } from "@/lib/proposal-types";
import { imageUrl } from "@/lib/proposal-types";
import { formatMoney } from "@/lib/money";

type Resolve = (ref: string) => string | null;

/** Paragraphs separated by blank lines; lines starting with "- " become bullets. */
function Rich({ text }: { text: string | null }) {
  if (!text) return null;
  const blocks = text.trim().split(/\n\s*\n/);
  return (
    <>
      {blocks.map((b, i) => {
        const lines = b.split("\n");
        if (lines.every((l) => /^\s*[-•]\s+/.test(l))) return <ul key={i}>{lines.map((l, j) => <li key={j}>{l.replace(/^\s*[-•]\s+/, "")}</li>)}</ul>;
        return <p key={i}>{lines.map((l, j) => <span key={j}>{l}{j < lines.length - 1 && <br />}</span>)}</p>;
      })}
    </>
  );
}

const pad = (n: number) => String(n).padStart(2, "0");
const CODES = ["PRCPTN", "MMRY", "XPRNC", "NDRSTNDNG", "RSPNS", "SNSS", "PLC", "TCH"];
const fmtD = (d: string | null) => (d ? new Date(d.length === 10 ? d + "T00:00:00" : d).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "Asia/Dubai" }) : "");

function Frame({ s, n, total, snap, children, cls = "" }: { s: SnapshotSection | null; n: number; total: number; snap: ClientProposalSnapshot; children: React.ReactNode; cls?: string }) {
  return (
    <section className={`pp ${cls}`}>
      <div className="pp-top">
        <span><i className="sq" />{snap.brand.name} · {snap.ref} v{snap.version}</span>
        <span>{s?.kicker ?? ""}</span>
      </div>
      <div className="pp-body">{children}</div>
      <div className="pp-foot">
        <span>{snap.client.name}{snap.client.brand ? ` · ${snap.client.brand}` : ""} · {snap.title}</span>
        <span className="pn">{pad(n)} / {pad(total)}</span>
      </div>
    </section>
  );
}

function Img({ r, resolve, className }: { r: string; resolve: Resolve; className?: string }) {
  const src = resolve(r);
  if (!src) return null;
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={src} alt="" className={className} />;
}

function Investment({ snap }: { snap: ClientProposalSnapshot }) {
  const { pricing } = snap;
  const m = (v: string) => formatMoney(v, pricing.currency, 0);
  const several = pricing.options.length > 1;
  return (
    <div className={`inv inv-${pricing.options.length}`}>
      {pricing.options.map((o: SnapshotOption) => (
        <div key={o.key} className={`inv-opt ${o.recommended && several ? "rec" : ""}`}>
          <div className="inv-head">
            <span className="ro">{several ? `Option ${o.key}` : "Investment"}{o.recommended && several ? " · Recommended" : ""}</span>
            <h3>{o.name}</h3>
            {o.summary && <p className="inv-sum">{o.summary}</p>}
          </div>
          {pricing.display === "grouped" && (
            <table className="inv-t"><tbody>
              {o.groups.map((g) => <tr key={g.category}><td>{g.category}</td><td className="r">{m(g.amount)}</td></tr>)}
            </tbody></table>
          )}
          {pricing.display === "itemised" && (
            <table className="inv-t item"><thead><tr><th>Item</th><th className="r">Qty</th><th className="r">Amount</th></tr></thead><tbody>
              {o.items.map((it, i) => <tr key={i}><td><span className="cat">{it.category}</span>{it.description}</td><td className="r">{it.quantity}{it.days !== "1" ? ` × ${it.days}d` : ""}</td><td className="r">{m(it.amount)}</td></tr>)}
            </tbody></table>
          )}
          <table className="inv-t tot"><tbody>
            {Number(o.discount) > 0 && <tr><td>Discount</td><td className="r">-{m(o.discount)}</td></tr>}
            <tr><td>Total excluding {pricing.taxName}</td><td className="r">{m(o.sellExTax)}</td></tr>
            <tr><td>{pricing.taxName} at {Number(pricing.taxRatePct)}%</td><td className="r">{m(o.tax)}</td></tr>
            <tr className="grand"><td>Total</td><td className="r">{m(o.total)}</td></tr>
          </tbody></table>
        </div>
      ))}
    </div>
  );
}

function SectionView({ s, snap, resolve, n, total }: { s: SnapshotSection; snap: ClientProposalSnapshot; resolve: Resolve; n: number; total: number }) {
  const items = s.items ?? [];
  switch (s.layout) {
    case "big_idea":
    case "statement":
      return (
        <Frame s={s} n={n} total={total} snap={snap} cls={`l-idea ${s.images.length ? "has-img" : ""}`}>
          <div className="idea-txt">
            <h2 className="mega">{s.heading}</h2>
            <div className="lede"><Rich text={s.body} /></div>
          </div>
          {s.images[0] && <div className="idea-img"><Img r={s.images[0]} resolve={resolve} /></div>}
        </Frame>
      );
    case "brief":
      return (
        <Frame s={s} n={n} total={total} snap={snap} cls="l-brief">
          <div className="col-l"><h2>{s.heading}</h2><div className="lede"><Rich text={s.body} /></div></div>
          <ol className="facts">{items.map((it, i) => <li key={i}><span className="ro">{pad(i + 1)} · {it.title}</span><div>{it.text}</div></li>)}</ol>
        </Frame>
      );
    case "audience_journey":
      return (
        <Frame s={s} n={n} total={total} snap={snap} cls="l-journey">
          <h2>{s.heading}</h2>
          {s.body && <div className="lede narrow"><Rich text={s.body} /></div>}
          <div className="journey">
            <div className="spectrum" />
            <ol>{items.map((it, i) => <li key={i}><span className="ro">{CODES[i % CODES.length]}-{pad(i + 1)}</span><h4>{it.title}</h4><p>{it.text}</p></li>)}</ol>
          </div>
        </Frame>
      );
    case "moodboard":
      return (
        <Frame s={s} n={n} total={total} snap={snap} cls="l-mood">
          <div className="mood-head"><h2>{s.heading}</h2><div className="lede"><Rich text={s.body} /></div></div>
          <div className={`mood m${Math.min(s.images.length, 6)}`}>{s.images.slice(0, 6).map((r, i) => <div key={i} className="mi"><Img r={r} resolve={resolve} /></div>)}</div>
        </Frame>
      );
    case "renders":
    case "venue_plan":
      return (
        <Frame s={s} n={n} total={total} snap={snap} cls="l-render">
          <div className="render-main">{s.images[0] && <Img r={s.images[0]} resolve={resolve} />}</div>
          <div className="render-side">
            <h2>{s.heading}</h2>
            <div className="lede"><Rich text={s.body} /></div>
            {items.length > 0 && <ul className="notes">{items.map((it, i) => <li key={i}><b>{it.title}</b>{it.text && <> · {it.text}</>}</li>)}</ul>}
            {s.images.slice(1, 3).map((r, i) => <div key={i} className="render-thumb"><Img r={r} resolve={resolve} /></div>)}
          </div>
        </Frame>
      );
    case "deliverables":
    case "production_approach":
    case "team":
      return (
        <Frame s={s} n={n} total={total} snap={snap} cls={`l-grid ${s.layout === "production_approach" ? "three" : ""}`}>
          <div className="grid-head"><h2>{s.heading}</h2><div className="lede"><Rich text={s.body} /></div></div>
          <div className="cells">{items.map((it, i) => <div key={i} className="cell"><span className="ro">{pad(i + 1)}</span><h4>{it.title}</h4>{it.text && <p>{it.text}</p>}</div>)}</div>
        </Frame>
      );
    case "timeline":
      return (
        <Frame s={s} n={n} total={total} snap={snap} cls="l-time">
          <h2>{s.heading}</h2>
          {s.body && <div className="lede narrow"><Rich text={s.body} /></div>}
          <ol className="tl">{items.map((it, i) => <li key={i}><span className="when">{it.date ? fmtD(it.date) : `Step ${i + 1}`}</span><i className="dot" /><div><h4>{it.title}</h4>{it.text && <p>{it.text}</p>}</div></li>)}</ol>
        </Frame>
      );
    case "investment":
      return (
        <Frame s={s} n={n} total={total} snap={snap} cls={`l-inv ${snap.pricing.display === "itemised" ? "itemised" : ""}`}>
          <div className="inv-intro"><h2>{s.heading}</h2><div className="lede"><Rich text={s.body} /></div></div>
          <Investment snap={snap} />
        </Frame>
      );
    case "assumptions":
    case "payment_terms": {
      const txt = s.body || (s.layout === "assumptions" ? snap.assumptions : snap.paymentTerms);
      return (
        <Frame s={s} n={n} total={total} snap={snap} cls="l-text">
          <div className="col-l"><h2>{s.heading}</h2>{s.layout === "payment_terms" && snap.validUntil && <p className="ro" style={{ marginTop: 16 }}>Valid until {fmtD(snap.validUntil)}</p>}</div>
          <div className="col-r prose"><Rich text={txt} />{items.length > 0 && <table className="inv-t"><tbody>{items.map((it, i) => <tr key={i}><td>{it.title}</td><td className="r">{it.text}</td></tr>)}</tbody></table>}</div>
        </Frame>
      );
    }
    case "closing":
      return (
        <section className="pp l-close">
          <div className="close-art"><Img r={s.images[0] ?? "lib:dusk"} resolve={resolve} /></div>
          <div className="close-txt">
            <span className="ro"><i className="sq" />{s.kicker ?? "Next"}</span>
            <h2 className="mega">{s.heading}</h2>
            <div className="lede"><Rich text={s.body} /></div>
            <div className="sig"><b>{snap.preparedBy.name}</b>{snap.preparedBy.title && <span> · {snap.preparedBy.title}</span>}<br />{snap.preparedBy.email}</div>
            <div className="ro mg">25.2048° N 55.2708° E · {snap.brand.footer}</div>
          </div>
        </section>
      );
    default:
      return (
        <Frame s={s} n={n} total={total} snap={snap} cls="l-text">
          <div className="col-l"><h2>{s.heading}</h2></div>
          <div className="col-r prose"><Rich text={s.body} /></div>
        </Frame>
      );
  }
}

export function ProposalDocument({ snap, resolve = imageUrl, mode = "web", draft = false }: { snap: ClientProposalSnapshot; resolve?: Resolve; mode?: "web" | "print"; draft?: boolean }) {
  const cover = snap.sections.find((s) => s.layout === "cover");
  const rest = snap.sections.filter((s) => s.layout !== "cover");
  const total = rest.length + 1;
  return (
    <div className={`proposal theme-${snap.theme} mode-${mode}`}>
      {draft && <div className="draft-band">Draft preview · not issued</div>}
      <section className="pp l-cover">
        <div className="cover-txt">
          <div className="lockup"><img src="/brand/AH_gaze_for_dark.svg" alt="" className="gaze dark" /><img src="/brand/AH_gaze_for_light.svg" alt="" className="gaze light" /><span>{snap.brand.name}<sup>®</sup></span></div>
          <div>
            <span className="ro"><i className="sq" />{cover?.kicker ?? "Proposal"} · {snap.ref} · Version {snap.version}</span>
            <h1>{cover?.heading || snap.title}</h1>
            {(cover?.body || snap.subtitle) && <p className="cover-sub">{cover?.body || snap.subtitle}</p>}
          </div>
          <div className="cover-meta">
            <div><span className="ro">Prepared for</span><b>{snap.client.name}{snap.client.brand ? ` · ${snap.client.brand}` : ""}</b>{snap.client.contactNames.length > 0 && <span>{snap.client.contactNames.join(", ")}</span>}</div>
            <div><span className="ro">Issued</span><b>{fmtD(snap.issuedAt)}</b>{snap.validUntil && <span>Valid until {fmtD(snap.validUntil)}</span>}</div>
            <div><span className="ro">Prepared by</span><b>{snap.preparedBy.name}</b>{snap.preparedBy.title && <span>{snap.preparedBy.title}</span>}</div>
          </div>
        </div>
        <div className="cover-art"><Img r={cover?.images[0] ?? snap.hero ?? "lib:heat-bust-profile"} resolve={resolve} /><span className="ro live">● {snap.ref}</span></div>
      </section>
      {rest.map((s, i) => <SectionView key={i} s={s} snap={snap} resolve={resolve} n={i + 2} total={total} />)}
    </div>
  );
}
