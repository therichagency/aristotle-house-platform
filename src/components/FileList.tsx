import { and, desc, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { fmtDate } from "./ui";

export async function FileList({ ownerType, ownerId }: { ownerType: string; ownerId: string }) {
  const files = await db.select().from(schema.files).where(and(eq(schema.files.ownerType, ownerType), eq(schema.files.ownerId, ownerId))).orderBy(desc(schema.files.createdAt));
  if (!files.length) return <div className="faint" style={{ fontSize: 13 }}>No files yet.</div>;
  return (
    <ul className="list-plain">
      {files.map((f) => (
        <li key={f.id} className="row between">
          <a className="link" href={`/api/files/${f.id}`} target="_blank">{f.name}</a>
          <span className="faint" style={{ fontSize: 12 }}>{Math.max(1, Math.round(f.size / 1024))} KB · {fmtDate(f.createdAt, false)}</span>
        </li>
      ))}
    </ul>
  );
}
