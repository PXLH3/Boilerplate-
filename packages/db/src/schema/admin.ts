import type { ActivationAction } from "@repo/config/activation";
import { index, integer, sqliteTable, text } from "drizzle-orm/sqlite-core";
import { organization } from "./auth.ts";
import { createdAt, id, timestamp } from "./columns.ts";

/** Every admin action that is written to the audit log. */
export const auditActions = [
  "user.ban",
  "user.unban",
  "user.revoke_sessions",
  "user.impersonate",
  "user.stop_impersonating",
  "free_access.grant",
  "free_access.revoke",
  "ticket.reply",
  "ticket.close",
  "ticket.reopen",
  "webhook.retry",
] as const;
export type AuditAction = (typeof auditActions)[number];

export const auditTargets = ["user", "organization", "ticket", "webhook"] as const;
export type AuditTarget = (typeof auditTargets)[number];

/**
 * Admin actions: who, what, on whom, when. Nothing edits or deletes a row, so ids are plain text
 * without foreign keys, and `details` must never hold personal data.
 */
export const auditLog = sqliteTable(
  "audit_log",
  {
    id: id(),
    actorId: text("actor_id").notNull(),
    action: text("action").$type<AuditAction>().notNull(),
    targetType: text("target_type").$type<AuditTarget>().notNull(),
    targetId: text("target_id").notNull(),
    details: text("details", { mode: "json" }).$type<Record<string, string>>(),
    createdAt: createdAt(),
  },
  (table) => [index("audit_log_created_at_idx").on(table.createdAt)],
);

/** First time an organization did the activation action of `packages/config`. */
export const activation = sqliteTable("activation", {
  organizationId: text("organization_id")
    .primaryKey()
    .references(() => organization.id, { onDelete: "cascade" }),
  action: text("action").$type<ActivationAction>().notNull(),
  createdAt: createdAt(),
});

/** One KPI snapshot per UTC day, written by the cron. Formulas are in `server/lib/metrics.ts`. */
export const kpiDaily = sqliteTable("kpi_daily", {
  /** Day as `YYYY-MM-DD`. */
  date: text("date").primaryKey(),
  mrr: integer("mrr").notNull(),
  subscribers: integer("subscribers").notNull(),
  canceled: integer("canceled").notNull(),
  signups: integer("signups").notNull(),
  activated: integer("activated").notNull(),
  createdAt: timestamp("created_at").notNull(),
});
