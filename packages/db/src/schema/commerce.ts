import type { Locale } from "@repo/config/site";
import { index, integer, sqliteTable, text } from "drizzle-orm/sqlite-core";
import { organization } from "./auth.ts";
import { createdAt, id, timestamp } from "./columns.ts";

export const accountTypes = ["individual", "company"] as const;
export type AccountType = (typeof accountTypes)[number];

/** Who an organization is for invoices: a person or a company. */
export const billingProfile = sqliteTable("billing_profile", {
  organizationId: text("organization_id")
    .primaryKey()
    .references(() => organization.id, { onDelete: "cascade" }),
  type: text("type").$type<AccountType>().notNull(),
  legalName: text("legal_name").notNull().default(""),
  address: text("address").notNull().default(""),
  postalCode: text("postal_code").notNull().default(""),
  city: text("city").notNull().default(""),
  /** ISO 3166-1 alpha-2 code, or empty. */
  country: text("country").notNull().default(""),
  vatNumber: text("vat_number").notNull().default(""),
  registrationNumber: text("registration_number").notNull().default(""),
});

export const orderStatuses = ["paid", "partially_refunded", "refunded"] as const;
export type OrderStatus = (typeof orderStatuses)[number];
export const orderKinds = ["one_time", "subscription"] as const;
export type OrderKind = (typeof orderKinds)[number];

/**
 * State of a payment contested by the buyer at the bank. An `inquiry` only asks for information.
 * `closed` means that the seller lost nothing to the dispute.
 */
export const disputeStatuses = ["inquiry", "open", "lost", "closed"] as const;
export type DisputeStatus = (typeof disputeStatuses)[number];

/**
 * One sale, written by the webhook. It has no foreign key on purpose: accounting law keeps it
 * after the account is deleted.
 */
export const salesOrder = sqliteTable(
  "sales_order",
  {
    id: id(),
    organizationId: text("organization_id").notNull(),
    kind: text("kind").$type<OrderKind>().notNull(),
    /** Stripe Checkout session or invoice, so that a repeated event records nothing twice. */
    stripeId: text("stripe_id").notNull().unique(),
    paymentIntentId: text("payment_intent_id"),
    /** Stripe subscription that the sale pays for, `null` for a product paid once. */
    subscriptionId: text("subscription_id"),
    /** Product or plan id. */
    item: text("item").notNull(),
    /** Paid amount and its tax, in cents. */
    amount: integer("amount").notNull(),
    tax: integer("tax").notNull(),
    refunded: integer("refunded").notNull().default(0),
    currency: text("currency").notNull(),
    status: text("status").$type<OrderStatus>().notNull().default("paid"),
    /** `null` when the payment was never disputed. */
    disputeStatus: text("dispute_status").$type<DisputeStatus>(),
    /** Last moment to answer the dispute in Stripe, `null` when no answer is expected. */
    disputeDueAt: timestamp("dispute_due_at"),
    buyerName: text("buyer_name").notNull(),
    buyerEmail: text("buyer_email").notNull(),
    invoiceUrl: text("invoice_url"),
    /** Postal address of a physical product, `null` for anything else. */
    shippingAddress: text("shipping_address"),
    shippedAt: timestamp("shipped_at"),
    trackingNumber: text("tracking_number"),
    createdAt: createdAt(),
  },
  (table) => [
    index("sales_order_organization_id_idx").on(table.organizationId, table.createdAt),
    index("sales_order_created_at_idx").on(table.createdAt),
    index("sales_order_payment_intent_idx").on(table.paymentIntentId),
    index("sales_order_subscription_id_idx").on(table.subscriptionId),
  ],
);

/**
 * A consumer who used the 14 days to change their mind. Like a sale, it has no foreign key and
 * outlives the account: it proves what was asked and when.
 */
export const withdrawal = sqliteTable(
  "withdrawal",
  {
    id: id(),
    organizationId: text("organization_id").notNull(),
    /** Stripe subscription, or `sales_order` of a product paid once. It is withdrawn only once. */
    contractId: text("contract_id").notNull().unique(),
    /** Product or plan id. */
    item: text("item").notNull(),
    concludedAt: timestamp("concluded_at").notNull(),
    /** Name and address given with the request. */
    name: text("name").notNull(),
    email: text("email").notNull(),
    locale: text("locale").$type<Locale>().notNull(),
    /** `null` until the emails of the customer and of the support team have left. */
    acknowledgedAt: timestamp("acknowledged_at"),
    /** When the support team was reminded that the refund is still due. */
    remindedAt: timestamp("reminded_at"),
    createdAt: createdAt(),
  },
  (table) => [
    index("withdrawal_organization_id_idx").on(table.organizationId),
    index("withdrawal_created_at_idx").on(table.createdAt),
  ],
);

/** Address that asked for the newsletter. Not sent anything before `confirmedAt`. */
export const newsletterSubscriber = sqliteTable(
  "newsletter_subscriber",
  {
    email: text("email").primaryKey(),
    locale: text("locale").$type<Locale>().notNull(),
    /** Secret of the confirmation and unsubscribe links. */
    token: text("token").notNull().unique(),
    confirmedAt: timestamp("confirmed_at"),
    createdAt: createdAt(),
  },
  (table) => [
    index("newsletter_subscriber_created_at_idx").on(table.createdAt),
    index("newsletter_subscriber_confirmed_at_idx").on(table.confirmedAt),
  ],
);
