import { z } from "@hono/zod-openapi";
import type { Database } from "@repo/db";
import { type TicketStatus, ticketMessage, ticketStatuses } from "@repo/db/schema";
import { asc, eq } from "drizzle-orm";
import { dateSchema } from "./router.ts";

export const ticketSchema = z
  .object({
    id: z.string(),
    subject: z.string(),
    status: z.enum(ticketStatuses),
    updatedAt: dateSchema,
  })
  .openapi("Ticket");

export const ticketDetailSchema = ticketSchema
  .extend({
    messages: z.array(
      z.object({
        id: z.string(),
        fromSupport: z.boolean(),
        body: z.string(),
        createdAt: dateSchema,
      }),
    ),
  })
  .openapi("TicketDetail");

export const messageBodySchema = z.object({ body: z.string().trim().min(1).max(5000) });

interface TicketRow {
  id: string;
  subject: string;
  status: TicketStatus;
  updatedAt: Date;
}

/** Turns a ticket row into its public form. */
export function toTicket({ id, subject, status, updatedAt }: TicketRow) {
  return { id, subject, status, updatedAt: updatedAt.toISOString() };
}

/** Adds the messages to a ticket. The caller must have checked the right to read the ticket. */
export async function toTicketDetail(db: Database, row: TicketRow) {
  const messages = await db
    .select()
    .from(ticketMessage)
    .where(eq(ticketMessage.ticketId, row.id))
    .orderBy(asc(ticketMessage.createdAt));
  return {
    ...toTicket(row),
    messages: messages.map(({ id, fromSupport, body, createdAt }) => ({
      id,
      fromSupport,
      body,
      createdAt: createdAt.toISOString(),
    })),
  };
}
