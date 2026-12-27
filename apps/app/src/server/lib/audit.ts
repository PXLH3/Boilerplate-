import type { Database } from "@repo/db";
import { type AuditAction, type AuditTarget, auditLog } from "@repo/db/schema";

interface AuditEntry {
  actorId: string;
  action: AuditAction;
  targetType: AuditTarget;
  targetId: string;
  /** Extra facts, such as a plan or an end date. Never personal data. */
  details?: Record<string, string>;
}

/**
 * Prepares the audit log entry of an admin action. Put it in the same `db.batch` as the change,
 * or await it before a change made outside D1, so that no action can happen without a trace.
 */
export function auditEntry(db: Database, entry: AuditEntry) {
  return db.insert(auditLog).values(entry);
}
