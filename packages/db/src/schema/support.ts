import { index, integer, sqliteTable, text } from "drizzle-orm/sqlite-core";
import { organization, user } from "./auth.ts";
import { createdAt, id, timestamp } from "./columns.ts";

export const ticketStatuses = ["open", "closed"] as const;
export type TicketStatus = (typeof ticketStatuses)[number];

/** Support ticket opened by a customer. */
export const ticket = sqliteTable(
  "ticket",
  {
    id: id(),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    /** Receives the replies by email. Empty once that account is deleted. */
    createdBy: text("created_by").references(() => user.id, { onDelete: "set null" }),
    subject: text("subject").notNull(),
    status: text("status").$type<TicketStatus>().notNull().default("open"),
    createdAt: createdAt(),
    /** Date of the last message or status change. */
    updatedAt: timestamp("updated_at").notNull(),
  },
  (table) => [
    index("ticket_organization_id_idx").on(table.organizationId, table.updatedAt),
    index("ticket_status_idx").on(table.status, table.updatedAt),
    index("ticket_created_by_idx").on(table.createdBy),
  ],
);

/** Message of a ticket, written by the customer or by the support team. */
export const ticketMessage = sqliteTable(
  "ticket_message",
  {
    id: id(),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    ticketId: text("ticket_id")
      .notNull()
      .references(() => ticket.id, { onDelete: "cascade" }),
    authorId: text("author_id").references(() => user.id, { onDelete: "set null" }),
    fromSupport: integer("from_support", { mode: "boolean" }).notNull(),
    body: text("body").notNull(),
    createdAt: createdAt(),
  },
  (table) => [
    index("ticket_message_ticket_id_idx").on(table.ticketId, table.createdAt),
    // Read by the database itself when an organization is deleted.
    index("ticket_message_organization_id_idx").on(table.organizationId),
    index("ticket_message_author_id_idx").on(table.authorId),
  ],
);
