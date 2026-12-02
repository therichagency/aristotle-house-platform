import "server-only";
import { db, schema, type Tx } from "@/db";

export async function audit(
  tx: Tx | typeof db,
  actorId: string | null,
  action: string,
  entityType: string,
  entityId: string | null,
  summary: string,
  data?: unknown,
) {
  await tx.insert(schema.auditLog).values({ actorId, action, entityType, entityId, summary, data: data as object });
}
