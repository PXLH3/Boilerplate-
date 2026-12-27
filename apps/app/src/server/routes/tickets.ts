import { createRoute, z } from "@hono/zod-openapi";
import { getEnvironment, getUrls, site } from "@repo/config/site";
import type { Database } from "@repo/db";
import { ticket, ticketMessage } from "@repo/db/schema";
import { and, desc, eq } from "drizzle-orm";
import { ticketNewEmail } from "../emails/ticket-new.ts";
import { sendEmail } from "../lib/email.ts";
import { ApiError } from "../lib/errors.ts";
import { recordActivation } from "../lib/metrics.ts";
import { createRouter, errorResponses, json, jsonBody, okSchema } from "../lib/router.ts";
import {
  messageBodySchema,
  ticketDetailSchema,
  ticketSchema,
  toTicket,
  toTicketDetail,
} from "../lib/tickets.ts";
import { requireMember, requireSession } from "../middleware/auth.ts";

const idParam = z.object({ id: z.string() });

/** Support tickets of the active organization, seen by all its members. */
export const ticketRoutes = createRouter()
  .openapi(
    createRoute({
      method: "get",
      path: "/",
      summary: "List the tickets of the active organization",
      middleware: [requireSession, requireMember] as const,
      responses: {
        200: json(z.array(ticketSchema), "Up to 100 tickets, latest activity first"),
        ...errorResponses,
      },
    }),
    async (c) => {
      const rows = await c.var.db
        .select()
        .from(ticket)
        .where(eq(ticket.organizationId, c.var.membership.organizationId))
        .orderBy(desc(ticket.updatedAt))
        .limit(100);
      return c.json(rows.map(toTicket), 200);
    },
  )
  .openapi(
    createRoute({
      method: "post",
      path: "/",
      summary: "Open a ticket and email the support address",
      middleware: [requireSession, requireMember] as const,
      request: {
        body: jsonBody(messageBodySchema.extend({ subject: z.string().trim().min(1).max(150) })),
      },
      responses: {
        201: json(z.object({ id: z.string() }), "The ticket is open"),
        ...errorResponses,
      },
    }),
    async (c) => {
      const { db, user } = c.var;
      const { organizationId } = c.var.membership;
      const { subject, body } = c.req.valid("json");
      const id = crypto.randomUUID();
      await db.batch([
        db
          .insert(ticket)
          .values({ id, organizationId, createdBy: user.id, subject, updatedAt: new Date() }),
        db
          .insert(ticketMessage)
          .values({ ticketId: id, organizationId, authorId: user.id, fromSupport: false, body }),
      ]);
      notifySupport(c.executionCtx, c.env, { id, subject, body });
      await recordActivation(db, organizationId, "ticket.created");
      return c.json({ id }, 201);
    },
  )
  .openapi(
    createRoute({
      method: "get",
      path: "/{id}",
      summary: "Read a ticket and its messages",
      middleware: [requireSession, requireMember] as const,
      request: { params: idParam },
      responses: { 200: json(ticketDetailSchema, "The ticket"), ...errorResponses },
    }),
    async (c) => {
      const row = await findTicket(
        c.var.db,
        c.var.membership.organizationId,
        c.req.valid("param").id,
      );
      return c.json(await toTicketDetail(c.var.db, row), 200);
    },
  )
  .openapi(
    createRoute({
      method: "post",
      path: "/{id}/messages",
      summary: "Add a message to an open ticket and email the support address",
      middleware: [requireSession, requireMember] as const,
      request: { params: idParam, body: jsonBody(messageBodySchema) },
      responses: { 201: json(okSchema, "The message is added"), ...errorResponses },
    }),
    async (c) => {
      const { db, user } = c.var;
      const { organizationId } = c.var.membership;
      const { body } = c.req.valid("json");
      const row = await findTicket(db, organizationId, c.req.valid("param").id);
      if (row.status === "closed") throw new ApiError(409, "ticket.closed");
      await db.batch([
        db.insert(ticketMessage).values({
          ticketId: row.id,
          organizationId,
          authorId: user.id,
          fromSupport: false,
          body,
        }),
        db.update(ticket).set({ updatedAt: new Date() }).where(eq(ticket.id, row.id)),
      ]);
      notifySupport(c.executionCtx, c.env, { id: row.id, subject: row.subject, body });
      return c.json({ ok: true as const }, 201);
    },
  );

/** Finds a ticket of an organization, or throws `not_found`, even when another one owns it. */
async function findTicket(db: Database, organizationId: string, id: string) {
  const [row] = await db
    .select()
    .from(ticket)
    .where(and(eq(ticket.id, id), eq(ticket.organizationId, organizationId)));
  if (!row) throw new ApiError(404, "not_found");
  return row;
}

/** Emails the support address after the response. A failure is logged: the message is saved anyway. */
function notifySupport(
  ctx: { waitUntil: (promise: Promise<unknown>) => void },
  env: Env,
  message: { id: string; subject: string; body: string },
): void {
  const url = `${getUrls(getEnvironment(env.ENVIRONMENT)).app}/admin/tickets?id=${message.id}`;
  ctx.waitUntil(
    sendEmail(env, site.supportEmail, ticketNewEmail(message, url)).catch((error) =>
      console.error(`The email about ticket ${message.id} was not sent`, error),
    ),
  );
}
