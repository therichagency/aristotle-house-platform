"use client";
import { useState } from "react";

/**
 * File field for creative uploads. When NEXT_PUBLIC_DIRECT_UPLOAD=1 (Vercel), large files go straight
 * from the browser to the private Blob store, avoiding the 4.5 MB function request limit; the form
 * then submits only the stored pathname. Locally the file is posted with the form.
 */
export function CreativeUploadField({ projectId, name = "file" }: { projectId: string; name?: string }) {
  const direct = process.env.NEXT_PUBLIC_DIRECT_UPLOAD === "1";
  const [state, setState] = useState<{ pathname: string; name: string; type: string; size: number } | null>(null);
  const [progress, setProgress] = useState<number | null>(null);
  const [err, setErr] = useState<string | null>(null);
  if (!direct) return <input type="file" name={name} accept="image/*,video/*,application/pdf" required />;
  return (
    <div>
      <input type="file" accept="image/*,video/*,application/pdf" required={!state} onChange={async (e) => {
        const f = e.target.files?.[0]; if (!f) return;
        setErr(null); setProgress(0);
        try {
          const { upload } = await import("@vercel/blob/client");
          const res = await upload(`creative/${projectId}/${Date.now()}-${f.name.replace(/[^\w.\-]+/g, "_")}`, f, {
            access: "private", handleUploadUrl: "/api/creative/upload", clientPayload: projectId, multipart: f.size > 20 * 1024 * 1024,
            onUploadProgress: (p) => setProgress(Math.round(p.percentage)),
          });
          setState({ pathname: res.pathname, name: f.name, type: f.type, size: f.size });
        } catch (x) { setErr((x as Error).message); setProgress(null); }
      }} />
      {progress !== null && !state && <div className="bar" style={{ marginTop: 6 }}><i style={{ width: `${progress}%` }} /></div>}
      {state && <div className="hint">Uploaded {state.name}</div>}
      {err && <div className="notice bad">{err}</div>}
      {state && <><input type="hidden" name="blobPathname" value={state.pathname} /><input type="hidden" name="blobName" value={state.name} /><input type="hidden" name="blobContentType" value={state.type} /><input type="hidden" name="blobSize" value={state.size} /></>}
    </div>
  );
}
