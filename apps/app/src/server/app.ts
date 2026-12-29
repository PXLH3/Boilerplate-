import { createDatabase } from "@repo/db";
import { csrf } from "hono/csrf";
import { routePath } from "hono/route";
import { secureHeaders } from "hono/secure-headers";
import { saasRoutes } from "../saas/routes.ts";
import { reportError } from "./lib/alerts.ts";
import { createAuth } from "./lib/auth.ts";
import { ApiError } from "./lib/errors.ts";
import { createRouter } from "./lib/router.ts";
import { requireAccess, requireAdmin, requireAdminCode } from "./middleware/admin.ts";
import { requireSession } from "./middleware/auth.ts";
import { rateLimit } from "./middleware/rate-limit.ts";
import { accountRoutes } from "./routes/account.ts";
import { adminAuditLogRoutes } from "./routes/admin/audit-log.ts";
import { adminCustomerRoutes } from "./routes/admin/customers.ts";
import { adminExperimentRoutes } from "./routes/admin/experiments.ts";
import { adminKpiRoutes } from "./routes/admin/kpis.ts";
import { adminOrderRoutes } from "./routes/admin/orders.ts";
import { adminSystemRoutes } from "./routes/admin/system.ts";
import { adminTicketRoutes } from "./routes/admin/tickets.ts";
import { adminVerificationRoutes } from "./routes/admin/verification.ts";
import { adminWebhookRoutes } from "./routes/admin/webhooks.ts";
import { authRoutes } from "./routes/auth.ts";
import { billingRoutes } from "./routes/billing.ts";
import { experimentRoutes } from "./routes/experiments.ts";
import { fileRoutes } from "./routes/files.ts";
import { healthRoutes } from "./routes/health.ts";
import { newsletterRoutes } from "./routes/newsletter.ts";
import { organizationRoutes } from "./routes/organization.ts";
import { sessionRoutes } from "./routes/sessions.ts";
import { ticketRoutes } from "./routes/tickets.ts";
import { webhookRoutes } from "./routes/webhooks.ts";
import { withdrawalRoutes } from "./routes/withdrawals.ts";

const app = createRouter();

// Answers hold private data, so no cache may keep them.
app.use("/api/*", secureHeaders(), async (c, next) => {
  const db = createDatabase(c.env.DB);
  c.set("db", db);
  c.set(
    "auth",
    createAuth({ env: c.env, db, waitUntil: (promise) => c.executionCtx.waitUntil(promise) }),
  );
  await next();
  if (!c.res.headers.has("cache-control")) c.header("cache-control", "no-store");
});

// Stripe calls from its own servers: its signature replaces these two checks.
// The public site calls the A/B test and the newsletter from another origin: they check it.
app.use("/api/*", async (c, next) => {
  const isExempt = ["/api/webhooks/", "/api/experiments/", "/api/newsletter/subscribe"].some(
    (path) => c.req.path.startsWith(path),
  );
  if (isExempt) return next();
  return csrf()(c, next);
});
app.use("/api/*", async (c, next) => {
  if (c.req.path.startsWith("/api/webhooks/")) return next();
  return rateLimit("API_RATE_LIMIT")(c, next);
});

// Every lock of the admin panel, for every admin route, present or future.
app.use("/api/admin/*", requireAccess, requireSession, requireAdmin, requireAdminCode);

const routes = app
  .route("/api/health", healthRoutes)
  .route("/api/auth", authRoutes)
  .route("/api/account", accountRoutes)
  .route("/api/account/sessions", sessionRoutes)
  .route("/api/billing", billingRoutes)
  .route("/api/withdrawals", withdrawalRoutes)
  .route("/api/organization", organizationRoutes)
  .route("/api/files", fileRoutes)
  .route("/api/tickets", ticketRoutes)
  .route("/api/webhooks", webhookRoutes)
  .route("/api/experiments", experimentRoutes)
  .route("/api/newsletter", newsletterRoutes)
  .route("/api/saas", saasRoutes)
  .route("/api/admin/orders", adminOrderRoutes)
  .route("/api/admin/verification", adminVerificationRoutes)
  .route("/api/admin", adminSystemRoutes)
  .route("/api/admin/experiments", adminExperimentRoutes)
  .route("/api/admin/kpis", adminKpiRoutes)
  .route("/api/admin/customers", adminCustomerRoutes)
  .route("/api/admin/tickets", adminTicketRoutes)
  .route("/api/admin/webhooks", adminWebhookRoutes)
  .route("/api/admin/audit-log", adminAuditLogRoutes);

app.notFound((c) => c.json({ code: "not_found" }, 404));

/** Turns every error into a stable code. An unexpected one is logged and stays hidden. */
app.onError((error, c) => {
  if (error instanceof ApiError) return c.json({ code: error.code }, error.status);
  // Refusals of Hono itself, such as a cross-site form or a malformed JSON body.
  if ("getResponse" in error) {
    const { status } = error as { status?: number };
    return status === 403
      ? c.json({ code: "auth.forbidden" }, 403)
      : c.json({ code: "request.invalid" }, 400);
  }
  c.executionCtx.waitUntil(
    reportError(createDatabase(c.env.DB), error, {
      method: c.req.method,
      route: routePath(c, -1),
    }),
  );
  return c.json({ code: "internal" }, 500);
});

export { app };

/** Routes of the API, read by the typed client of the front end. */
export type AppType = typeof routes;
