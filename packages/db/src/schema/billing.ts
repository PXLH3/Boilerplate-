import type { Interval, PaidPlanId } from "@repo/config/plans";
import { index, integer, sqliteTable, text } from "drizzle-orm/sqlite-core";
import { organization } from "./auth.ts";
import { createdAt, id, timestamp } from "./columns.ts";

/** Links an organization to its Stripe customer. */
export const billingCustomer = sqliteTable("billing_customer", {
  organizationId: text("organization_id")
    .primaryKey()
    .references(() => organization.id, { onDelete: "cascade" }),
  stripeCustomerId: text("stripe_customer_id").notNull().unique(),
  createdAt: createdAt(),
});

/** Statuses of a Stripe subscription. */
export const subscriptionStatuses = [
  "active",
  "canceled",
  "incomplete",
  "incomplete_expired",
  "past_due",
  "paused",
  "trialing",
  "unpaid",
] as const;
export type SubscriptionStatus = (typeof subscriptionStatuses)[number];

/** Copy of a Stripe subscription, written only by `syncSubscription`. */
export const subscription = sqliteTable(
  "subscription",
  {
    /** Stripe subscription id. */
    id: text("id").primaryKey(),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    planId: text("plan_id").$type<PaidPlanId>().notNull(),
    status: text("status").$type<SubscriptionStatus>().notNull(),
    interval: text("interval").$type<Interval>().notNull(),
    /** Amount of one billing period, in cents, before discounts and tax. */
    amount: integer("amount").notNull(),
    currency: text("currency").notNull(),
    currentPeriodEnd: timestamp("current_period_end").notNull(),
    cancelAtPeriodEnd: integer("cancel_at_period_end", { mode: "boolean" }).notNull(),
    startedAt: timestamp("started_at").notNull(),
    endedAt: timestamp("ended_at"),
  },
  (table) => [
    index("subscription_organization_id_idx").on(table.organizationId),
    index("subscription_status_idx").on(table.status),
    index("subscription_ended_at_idx").on(table.endedAt),
    index("subscription_started_at_idx").on(table.startedAt),
  ],
);

/** Paid plan offered by an admin. It always ends, and it never counts as revenue. */
export const freeAccess = sqliteTable(
  "free_access",
  {
    id: id(),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    planId: text("plan_id").$type<PaidPlanId>().notNull(),
    reason: text("reason").notNull(),
    endsAt: timestamp("ends_at").notNull(),
    revokedAt: timestamp("revoked_at"),
    grantedBy: text("granted_by").notNull(),
    createdAt: createdAt(),
  },
  (table) => [index("free_access_organization_id_idx").on(table.organizationId)],
);

/**
 * Organization that uses the free plan or a trial: one per person. The keys are keyed hashes of its
 * owner, which only `server/lib/free-use.ts` compares. No foreign key: the row outlives a deleted
 * organization for 30 days, so that a new account gives nothing more.
 */
export const freeClaim = sqliteTable(
  "free_claim",
  {
    organizationId: text("organization_id").primaryKey(),
    userKey: text("user_key").notNull(),
    emailKey: text("email_key").notNull(),
    /** Forgotten after 30 days. */
    networkKey: text("network_key"),
    /** Last month of free use, as `YYYY-MM`. */
    month: text("month").notNull(),
    createdAt: createdAt(),
    /** When the daily job saw that the organization is deleted. */
    releasedAt: timestamp("released_at"),
  },
  (table) => [
    index("free_claim_user_key_idx").on(table.userKey),
    index("free_claim_email_key_idx").on(table.emailKey),
    index("free_claim_network_key_idx").on(table.networkKey),
    index("free_claim_month_idx").on(table.month),
  ],
);

/** Invoice that Stripe failed to collect. `resolvedAt` is set once it is paid or voided. */
export const failedPayment = sqliteTable(
  "failed_payment",
  {
    /** Stripe invoice id. */
    id: text("id").primaryKey(),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    amount: integer("amount").notNull(),
    currency: text("currency").notNull(),
    failedAt: timestamp("failed_at").notNull(),
    resolvedAt: timestamp("resolved_at"),
  },
  (table) => [
    index("failed_payment_resolved_at_idx").on(table.resolvedAt),
    index("failed_payment_organization_id_idx").on(table.organizationId),
  ],
);

export const stripeEventStatuses = ["processing", "processed", "failed"] as const;
export type StripeEventStatus = (typeof stripeEventStatuses)[number];

/**
 * Stripe events already received. The primary key blocks duplicates and `status` lets a failed
 * event run again. The payload is not stored: a retry reads it again from Stripe.
 */
export const stripeEvent = sqliteTable(
  "stripe_event",
  {
    /** Stripe event id. */
    id: text("id").primaryKey(),
    type: text("type").notNull(),
    status: text("status").$type<StripeEventStatus>().notNull(),
    error: text("error"),
    createdAt: createdAt(),
    updatedAt: timestamp("updated_at").notNull(),
  },
  (table) => [index("stripe_event_status_idx").on(table.status)],
);
