"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { convertToProject } from "@/app/actions/projects";

export function ConvertButton({ versionId }: { versionId: string }) {
  const [pending, start] = useTransition();
  const [err, setErr] = useState<string | null>(null);
  const router = useRouter();
  return (
    <span className="row">
      <button className="btn primary sm" disabled={pending} onClick={() => start(async () => {
        const r = await convertToProject(versionId);
        if (r.ok) router.push(`/app/projects/${r.projectId}?ok=${encodeURIComponent(r.created ? "Project created from the approved proposal" : "This proposal was already converted. Opened the existing project.")}`);
        else setErr(r.error);
      })}>{pending ? "Creating project…" : "Convert to project"}</button>
      {err && <span style={{ color: "var(--bad)", fontSize: 12 }}>{err}</span>}
    </span>
  );
}
