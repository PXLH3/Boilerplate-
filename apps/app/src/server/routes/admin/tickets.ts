import { createRoute, z } from "@hono/zod-openapi";
import { getEnvironment, getUrls } from "@repo/config/site";
import type { Database } from "@repo/db";
import { ticket, ticketMessage, ticketStatuses, user } from "@repo/db/schema";
import { desc, eq } from "drizzle-orm";
import { ticketReplyEmail } from "../../emails/ticket-reply.ts";
import { auditEntry } from "../../lib/audit.ts";
import { getUserLocale } from "../../lib/auth.ts";
import { sendEmail } from "../../lib/email.ts";
import { ApiError } from "../../lib/errors.ts";
import { createRouter, errorResponses, json, jsonBody, okSchema } from "../../lib/router.ts";
import {
  messageBodySchema,
  ticketDetailSchema,
  ticketSchema,
  toTicket,
  toTicketDetail,
} from "../../lib/tickets.ts";

const idParam = z.object({ id: z.string() });
const customerSchema = z.object({ id: z.string(), email: z.string() }).nullable();

/** Tickets of every organization, with the answers of the support team. */
export const adminTicketRoutes = createRouter()
  .openapi(
    createRoute({
      method: "get",
      path: "/",
      summary: "List the tickets of all customers",
      request: { query: z.object({ status: z.enum(ticketStatuses).default("open") }) },
      responses: {
        200: json(
          z.array(ticketSchema.extend({ customer: customerSchema })),
          "Up to 100 tickets, latest activity first",
        ),
        ...errorResponses,
      },
    }),
    async (c) => {
      const rows = await c.var.db
        .select({ ticket, customer: { id: user.id, email: user.email } })
        .from(ticket)
        .leftJoin(user, eq(user.id, ticket.createdBy))
        .where(eq(ticket.status, c.req.valid("query").status))
        .orderBy(desc(ticket.updatedAt))
        .limit(100);
      return c.json(
        rows.map((row) => ({ ...toTicket(row.ticket), customer: row.customer })),
        200,
      );
    },
  )
  .openapi(
    createRoute({
      method: "get",
      path: "/{id}",
      summary: "Read a ticket and its messages",
      request: { params: idParam },
      responses: {
        200: json(ticketDetailSchema.extend({ customer: customerSchema }), "The ticket"),
        ...errorResponses,
      },
    }),
    async (c) => {
      const row = await findTicket(c.var.db, c.req.valid("param").id);
      const customer = row.customer && { id: row.customer.id, email: row.customer.email };
      return c.json({ ...(await toTicketDetail(c.var.db, row.ticket)), customer }, 200);
    },
  )
  .openapi(
    createRoute({
      method: "post",
      path: "/{id}/messages",
      summary: "Reply to a ticket and email the customer",
      request: { params: idParam, body: jsonBody(messageBodySchema) },
      responses: { 201: json(okSchema, "The reply is saved"), ...errorResponses },
    }),
    async (c) => {
      const { db } = c.var;
      const { body } = c.req.valid("json");
      const { ticket: row, customer } = await findTicket(db, c.req.valid("param").id);
      if (row.status === "closed") throw new ApiError(409, "ticket.closed");
      await db.batch([
        db.insert(ticketMessage).values({
          ticketId: row.id,
          organizationId: row.organizationId,
          authorId: c.var.user.id,
          fromSupport: true,
          body,
        }),
        db.update(ticket).set({ updatedAt: new Date() }).where(eq(ticket.id, row.id)),
        auditEntry(db, {
          actorId: c.var.user.id,
          action: "ticket.reply",
          targetType: "ticket",
          targetId: row.id,
        }),
      ]);
      if (customer) {
        const url = `${getUrls(getEnvironment(c.env.ENVIRONMENT)).app}/support?id=${row.id}`;
        const message = ticketReplyEmail(
          getUserLocale(customer),
          { subject: row.subject, body },
          url,
        );
        // The reply is saved, so a failed email is only logged.
        c.executionCtx.waitUntil(
          sendEmail(c.env, customer.email, message).catch((error) =>
            console.error(`The reply to ticket ${row.id} was not emailed`, error),
          ),
        );
      }
      return c.json({ ok: true as const }, 201);
    },
  )
  .openapi(
    createRoute({
      method: "patch",
      path: "/{id}",
      summary: "Close or reopen a ticket",
      request: { params: idParam, body: jsonBody(z.object({ status: z.enum(ticketStatuses) })) },
      responses: { 200: json(okSchema, "The status is saved"), ...errorResponses },
    }),
    async (c) => {
      const { db } = c.var;
      const { status } = c.req.valid("json");
      const { ticket: row } = await findTicket(db, c.req.valid("param").id);
      if (row.status !== status) {
        await db.batch([
          db.update(ticket).set({ status, updatedAt: new Date() }).where(eq(ticket.id, row.id)),
          auditEntry(db, {
            actorId: c.var.user.id,
            action: status === "closed" ? "ticket.close" : "ticket.reopen",
            targetType: "ticket",
            targetId: row.id,
          }),
        ]);
      }
      return c.json({ ok: true as const }, 200);
    },
  );

/** Finds any ticket with the customer who opened it, or throws `not_found`. */
async function findTicket(db: Database, id: string) {
  const [row] = await db
    .select({ ticket, customer: user })
    .from(ticket)
    .leftJoin(user, eq(user.id, ticket.createdBy))
    .where(eq(ticket.id, id));
  if (!row) throw new ApiError(404, "not_found");
  return row;
}
