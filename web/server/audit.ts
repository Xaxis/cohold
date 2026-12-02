import { pg } from "./db";
import type { Sql } from "./sql";

export interface AuditEntry {
  actor: string | null;
  action: string;
  detail?: Record<string, unknown>;
}

/**
 * Records who did what. Never throws on its own: an audit failure must not block the action it
 * describes. Given the action's transaction, it is written in it instead, and fails with it.
 */
export async function audit(entry: AuditEntry, tx?: Sql): Promise<void> {
  if (tx) {
    await tx`
      insert into cohold.audit_log (actor, action, detail)
      values (${entry.actor}, ${entry.action}, ${entry.detail ? tx.json(entry.detail) : null})`;
    return;
  }
  try {
    await pg()`
      insert into cohold.audit_log (actor, action, detail)
      values (${entry.actor}, ${entry.action}, ${entry.detail ? pg().json(entry.detail) : null})`;
  } catch (e) {
    console.error("audit failed", entry.action, e instanceof Error ? e.message : e);
  }
}
