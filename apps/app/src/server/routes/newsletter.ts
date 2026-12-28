import { createRoute, z } from "@hono/zod-openapi";
import { features } from "@repo/config/features";
import { getEnvironment, getUrls, type Locale, locales, site } from "@repo/config/site";
import { newsletterSubscriber } from "@repo/db/schema";
import { m } from "@repo/i18n/messages";
import { eq } from "drizzle-orm";
import { createMiddleware } from "hono/factory";
import { newsletterEmail } from "../emails/newsletter.ts";
import { escapeHtml, sendEmail } from "../lib/email.ts";
import { ApiError } from "../lib/errors.ts";
import { type AppEnv, createRouter, errorResponses, json, okSchema } from "../lib/router.ts";
import { rateLimit } from "../middleware/rate-limit.ts";

const requireFeature = createMiddleware<AppEnv>(async (_c, next) => {
  if (!features.newsletter) throw new ApiError(404, "not_found");
  await next();
});

const tokenQuery = z.object({ token: z.string().min(1).max(100) });
const actions = ["confirm", "unsubscribe"] as const;

/**
 * Page with one button. A link alone would not do: mail scanners follow links, and would confirm
 * or cancel in place of the person.
 */
function actionPage(locale: Locale, title: string, action?: string): string {
  const button = action
    ? `<form method="post" action="${escapeHtml(action)}"><button style="padding:10px 16px">${escapeHtml(title)}</button></form>`
    : "";
  return `<!doctype html><html lang="${locale}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex"><title>${escapeHtml(title)}</title></head><body style="font-family:sans-serif;max-width:480px;margin:48px auto;padding:16px"><h1 style="font-size:1.25rem">${escapeHtml(title)} · ${escapeHtml(site.name)}</h1>${button}</body></html>`;
}

/** Newsletter with double opt-in. The public site posts the address from another origin. */
export const newsletterRoutes = createRouter()
  .openapi(
    createRoute({
      method: "post",
      path: "/subscribe",
      summary: "Ask to receive the newsletter",
      middleware: [requireFeature, rateLimit("AUTH_RATE_LIMIT")] as const,
      responses: { 200: json(okSchema, "A confirmation may be sent"), ...errorResponses },
    }),
    async (c) => {
      const web = getUrls(getEnvironment(c.env.ENVIRONMENT)).web;
      if (c.req.header("origin") !== web) throw new ApiError(403, "auth.forbidden");
      c.header("access-control-allow-origin", web);
      const input = z
        .object({ email: z.email().max(200), locale: z.enum(locales) })
        .safeParse(await c.req.parseBody());
      if (!input.success) throw new ApiError(400, "request.invalid");
      const email = input.data.email.toLowerCase();
      const token = crypto.randomUUID();
      // Only a new address gets an email, so that nobody can be flooded with confirmations.
      const created = await c.var.db
        .insert(newsletterSubscriber)
        .values({ email, locale: input.data.locale, token })
        .onConflictDoNothing()
        .returning();
      if (created.length > 0) {
        const app = getUrls(getEnvironment(c.env.ENVIRONMENT)).app;
        await sendEmail(
          c.env,
          email,
          newsletterEmail(input.data.locale, `${app}/api/newsletter/confirm?token=${token}`),
        );
      }
      // The same answer either way: it does not tell who is subscribed.
      return c.json({ ok: true as const }, 200);
    },
  )
  .on(["GET", "POST"], "/:action", requireFeature, async (c) => {
    const action = actions.find((known) => known === c.req.param("action"));
    const query = tokenQuery.safeParse(c.req.query());
    if (!action || !query.success) throw new ApiError(404, "not_found");
    const where = eq(newsletterSubscriber.token, query.data.token);
    const [subscriber] = await c.var.db.select().from(newsletterSubscriber).where(where);
    if (!subscriber) throw new ApiError(404, "not_found");
    const { locale } = subscriber;
    const title =
      action === "confirm"
        ? m.newsletter_confirm({}, { locale })
        : m.newsletter_unsubscribe({}, { locale });
    if (c.req.method === "GET") return c.html(actionPage(locale, title, c.req.url));

    if (action === "confirm") {
      await c.var.db.update(newsletterSubscriber).set({ confirmedAt: new Date() }).where(where);
      const url = c.req.url.replace("/confirm?", "/unsubscribe?");
      await sendEmail(c.env, subscriber.email, newsletterEmail(locale, url, "welcome"));
    } else {
      await c.var.db.delete(newsletterSubscriber).where(where);
    }
    return c.html(actionPage(locale, m.newsletter_done({}, { locale })));
  });
