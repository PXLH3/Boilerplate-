import { createRoute, z } from "@hono/zod-openapi";
import { isVerified, sendCode, verifyCode } from "../../lib/admin-code.ts";
import { auditEntry } from "../../lib/audit.ts";
import { getUserLocale } from "../../lib/auth.ts";
import { createRouter, errorResponses, json, jsonBody, okSchema } from "../../lib/router.ts";
import { rateLimit } from "../../middleware/rate-limit.ts";

/** The second factor of the admin panel: a code sent by email. */
export const adminVerificationRoutes = createRouter()
  .openapi(
    createRoute({
      method: "get",
      path: "/",
      summary: "Tell if this session already gave its code",
      responses: {
        200: json(z.object({ verified: z.boolean(), email: z.string() }), "State of the session"),
        ...errorResponses,
      },
    }),
    async (c) =>
      c.json(
        { verified: await isVerified(c.var.db, c.var.session.id), email: c.var.user.email },
        200,
      ),
  )
  .openapi(
    createRoute({
      method: "post",
      path: "/send",
      summary: "Email a code to the signed-in admin",
      middleware: [rateLimit("AUTH_RATE_LIMIT")] as const,
      responses: { 200: json(okSchema, "The code is sent"), ...errorResponses },
    }),
    async (c) => {
      const { id, email } = c.var.user;
      await sendCode(c.env, c.var.db, {
        sessionId: c.var.session.id,
        userId: id,
        email,
        locale: getUserLocale(c.var.user),
      });
      return c.json({ ok: true as const }, 200);
    },
  )
  .openapi(
    createRoute({
      method: "post",
      path: "/check",
      summary: "Open the panel with the code received by email",
      middleware: [rateLimit("AUTH_RATE_LIMIT")] as const,
      request: { body: jsonBody(z.object({ code: z.string().regex(/^\d{6}$/) })) },
      responses: { 200: json(okSchema, "The panel is open"), ...errorResponses },
    }),
    async (c) => {
      await verifyCode(c.var.db, c.var.session.id, c.req.valid("json").code);
      await auditEntry(c.var.db, {
        actorId: c.var.user.id,
        action: "admin.sign_in",
        targetType: "user",
        targetId: c.var.user.id,
      });
      return c.json({ ok: true as const }, 200);
    },
  );
