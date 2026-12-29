import type { ActivationAction } from "@repo/config/activation";
import { index, integer, primaryKey, real, sqliteTable, text } from "drizzle-orm/sqlite-core";
import { organization, session } from "./auth.ts";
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
  "admin.sign_in",
  "experiment.start",
  "experiment.stop",
  "order.refund",
  "order.ship",
] as const;
export type AuditAction = (typeof auditActions)[number];

export const auditTargets = [
  "user",
  "organization",
  "ticket",
  "webhook",
  "experiment",
  "order",
] as const;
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

/** Code sent by email to an admin, the second factor. One row per session, gone with it. */
export const adminVerification = sqliteTable("admin_verification", {
  sessionId: text("session_id")
    .primaryKey()
    .references(() => session.id, { onDelete: "cascade" }),
  userId: text("user_id").notNull(),
  /** SHA-256 of the code, bound to the session. Empty once used. */
  codeHash: text("code_hash"),
  expiresAt: timestamp("expires_at").notNull(),
  attempts: integer("attempts").notNull(),
  /** Codes sent since `windowStartedAt`, to limit how many can be guessed. */
  sends: integer("sends").notNull(),
  windowStartedAt: timestamp("window_started_at").notNull(),
  sentAt: timestamp("sent_at").notNull(),
  /** The panel is open for this session until this date. */
  verifiedUntil: timestamp("verified_until"),
});

export const emailStatuses = ["sent", "stored", "failed"] as const;
export type EmailStatus = (typeof emailStatuses)[number];

/** Every email the app tried to send. Personal data: exported, deleted and purged. */
export const emailLog = sqliteTable(
  "email_log",
  {
    id: id(),
    recipient: text("recipient").notNull(),
    subject: text("subject").notNull(),
    status: text("status").$type<EmailStatus>().notNull(),
    createdAt: createdAt(),
  },
  (table) => [
    index("email_log_created_at_idx").on(table.createdAt),
    index("email_log_recipient_idx").on(table.recipient),
  ],
);

/** Unexpected error of the API or of a job. Holds no message, which could contain personal data. */
export const errorLog = sqliteTable(
  "error_log",
  {
    id: id(),
    /** HTTP method, or the kind of a job such as `CRON` and `WORKFLOW`. */
    method: text("method").notNull(),
    /** Pattern of the route, such as `/api/files/:id`, never the real address. Name of a job. */
    route: text("route").notNull(),
    name: text("name").notNull(),
    createdAt: createdAt(),
  },
  (table) => [index("error_log_created_at_idx").on(table.createdAt)],
);

/** Alert emailed to the admins. The next one tells what happened after it. */
export const alert = sqliteTable("alert", { id: id(), createdAt: createdAt() }, (table) => [
  index("alert_created_at_idx").on(table.createdAt),
]);

/** Backup of the files that reached its end, one row per day. */
export const backupRun = sqliteTable("backup_run", {
  /** Day it started, as `YYYY-MM-DD`. */
  day: text("day").primaryKey(),
  /** Files saved in total and their size, then the ones copied this time. */
  files: integer("files").notNull(),
  bytes: integer("bytes").notNull(),
  copied: integer("copied").notNull(),
  finishedAt: timestamp("finished_at").notNull(),
});

/** Texts of one version of the home page. */
export interface VariantTexts {
  title: string;
  subtitle: string;
  cta: string;
}

/** A/B test of the home page in one language. At most one runs at a time. */
export const experiment = sqliteTable("experiment", {
  id: id(),
  name: text("name").notNull(),
  locale: text("locale").notNull(),
  /** The first one is A, the texts of the site when the test started. */
  variants: text("variants", { mode: "json" }).$type<VariantTexts[]>().notNull(),
  /** Click rate expected from A, between 0 and 1. */
  baseRate: real("base_rate").notNull(),
  /** Views that each version needs before a winner is named. */
  target: integer("target").notNull(),
  startedAt: createdAt(),
  stoppedAt: timestamp("stopped_at"),
  /** Totals kept when the test stops, then its visitors are deleted. */
  results: text("results", { mode: "json" }).$type<{ views: number; clicks: number }[]>(),
});

/** One visitor of a running test, known only by a keyed hash. */
export const experimentVisitor = sqliteTable(
  "experiment_visitor",
  {
    experimentId: text("experiment_id")
      .notNull()
      .references(() => experiment.id, { onDelete: "cascade" }),
    visitor: text("visitor").notNull(),
    variant: integer("variant").notNull(),
    /** Day of the first visit, as `YYYY-MM-DD`. */
    day: text("day").notNull(),
    clicked: integer("clicked", { mode: "boolean" }).notNull().default(false),
  },
  (table) => [primaryKey({ columns: [table.experimentId, table.visitor] })],
);
