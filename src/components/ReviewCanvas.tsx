"use client";
import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { addCreativeComment, setCommentResolved } from "@/app/actions/creative";

export type ReviewComment = {
  id: string; n: number; body: string; x: number | null; y: number | null; t: number | null;
  author: string; fromClient: boolean; isInternal: boolean; resolved: boolean; createdAt: string;
};

const fmtT = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;

export function ReviewCanvas({ versionId, kind, src, comments, canComment, canResolve, canInternal, lockedReason }: {
  versionId: string; kind: "design" | "video" | "document"; src: string; comments: ReviewComment[];
  canComment: boolean; canResolve: boolean; canInternal: boolean; lockedReason?: string;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [draft, setDraft] = useState<{ x: number | null; y: number | null; t: number | null } | null>(null);
  const [body, setBody] = useState("");
  const [internal, setInternal] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [now, setNow] = useState(0);
  const [showResolved, setShowResolved] = useState(false);
  const [active, setActive] = useState<string | null>(null);
  const video = useRef<HTMLVideoElement>(null);
  const stage = useRef<HTMLDivElement>(null);

  useEffect(() => { setDraft(null); setBody(""); }, [versionId]);

  function place(e: React.MouseEvent) {
    if (!canComment || kind === "document") return;
    const r = stage.current!.getBoundingClientRect();
    const x = Math.min(100, Math.max(0, ((e.clientX - r.left) / r.width) * 100));
    const y = Math.min(100, Math.max(0, ((e.clientY - r.top) / r.height) * 100));
    let t: number | null = null;
    if (kind === "video" && video.current) { video.current.pause(); t = video.current.currentTime; }
    setDraft({ x, y, t }); setErr(null);
  }

  function save() {
    const d = draft ?? { x: null, y: null, t: kind === "video" && video.current ? video.current.currentTime : null };
    start(async () => {
      const r = await addCreativeComment({ versionId, body, x: d.x, y: d.y, timeSeconds: d.t, isInternal: internal });
      if (!r.ok) { setErr(r.error); return; }
      setDraft(null); setBody(""); setInternal(false); router.refresh();
    });
  }

  function jump(c: ReviewComment) {
    setActive(c.id);
    if (kind === "video" && video.current && c.t != null) { video.current.currentTime = c.t; video.current.pause(); }
  }

  const visible = comments.filter((c) => showResolved || !c.resolved);
  const pins = visible.filter((c) => c.x != null && c.y != null && (kind !== "video" || c.t == null || Math.abs(now - c.t) < 1.2 || active === c.id));

  return (
    <div className="review">
      <div className="review-stage-wrap">
        <div ref={stage} className={`review-stage ${canComment && kind !== "document" ? "can-pin" : ""}`} onClick={kind === "design" ? place : undefined}>
          {kind === "design" && <img src={src} alt="" draggable={false} />}
          {kind === "video" && (
            <>
              <video ref={video} src={src} controls playsInline preload="metadata" onTimeUpdate={(e) => setNow(e.currentTarget.currentTime)} />
              {canComment && <div className="video-catch" onClick={place} title="Click the frame to pause and pin a comment here" />}
            </>
          )}
          {kind === "document" && <iframe src={src} title="Document" />}
          {pins.map((c) => (
            <button key={c.id} type="button" className={`pin ${c.fromClient ? "client" : "team"} ${c.resolved ? "resolved" : ""} ${active === c.id ? "on" : ""}`}
              style={{ left: `${c.x}%`, top: `${c.y}%` }} onClick={(e) => { e.stopPropagation(); setActive(c.id); }} aria-label={`Comment ${c.n}`}>{c.n}</button>
          ))}
          {draft?.x != null && <span className="pin draft" style={{ left: `${draft.x}%`, top: `${draft.y}%` }}>+</span>}
        </div>
        {kind === "video" && canComment && <p className="hint">Click the video frame to pause and pin a comment at that moment, or use the box to comment on the current time.</p>}
        {kind === "design" && canComment && <p className="hint">Click anywhere on the design to pin a comment to that spot.</p>}
      </div>
      <div className="review-side">
        {canComment ? (
          <div className="card stack" style={{ margin: 0 }}>
            <div className="readout">{draft?.x != null ? `Pinned comment${draft.t != null ? " at " + fmtT(draft.t) : ""}` : kind === "video" ? `Comment at ${fmtT(now)}` : "General comment"}</div>
            <textarea value={body} onChange={(e) => setBody(e.target.value)} placeholder={draft?.x != null ? "What should change here?" : "Your comment"} style={{ minHeight: 70 }} aria-label="Comment" />
            {canInternal && <label className="row" style={{ gap: 6, fontSize: 12 }}><input type="checkbox" checked={internal} onChange={(e) => setInternal(e.target.checked)} />Internal note (hidden from the client)</label>}
            <div className="row">
              <button type="button" className="btn primary sm" onClick={save} disabled={pending || !body.trim()}>{pending ? "Saving…" : "Post comment"}</button>
              {draft && <button type="button" className="btn ghost sm" onClick={() => setDraft(null)}>Remove pin</button>}
            </div>
            {err && <div className="notice bad">{err}</div>}
          </div>
        ) : lockedReason ? <div className="notice">{lockedReason}</div> : null}
        <div className="row between" style={{ margin: "14px 0 6px" }}>
          <span className="readout">{comments.filter((c) => !c.resolved).length} open · {comments.filter((c) => c.resolved).length} resolved</span>
          {comments.some((c) => c.resolved) && <button type="button" className="btn ghost sm" onClick={() => setShowResolved((s) => !s)}>{showResolved ? "Hide resolved" : "Show resolved"}</button>}
        </div>
        <ol className="review-comments">
          {visible.map((c) => (
            <li key={c.id} className={`${active === c.id ? "on" : ""} ${c.resolved ? "resolved" : ""} ${c.isInternal ? "internal" : ""}`} onClick={() => jump(c)}>
              <div className="row between">
                <span className="row" style={{ gap: 6 }}>
                  <span className={`pin-n ${c.fromClient ? "client" : "team"}`}>{c.n}</span>
                  <b style={{ fontSize: 13 }}>{c.author}</b>
                  {c.t != null && <span className="badge violet">{fmtT(c.t)}</span>}
                  {c.isInternal && <span className="badge warn">internal</span>}
                </span>
                <span className="faint" style={{ fontSize: 11 }}>{new Date(c.createdAt).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Asia/Dubai" })}</span>
              </div>
              <div style={{ fontSize: 13.5, marginTop: 4, whiteSpace: "pre-wrap" }}>{c.body}</div>
              {canResolve && (
                <button type="button" className="btn ghost sm" style={{ marginTop: 4 }} onClick={(e) => { e.stopPropagation(); start(async () => { await setCommentResolved(c.id, !c.resolved); router.refresh(); }); }}>
                  {c.resolved ? "Reopen" : "Mark resolved"}
                </button>
              )}
            </li>
          ))}
          {!visible.length && <li className="faint" style={{ cursor: "default" }}>No comments yet.</li>}
        </ol>
      </div>
    </div>
  );
}
