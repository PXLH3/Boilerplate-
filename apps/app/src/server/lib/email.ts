import { type Locale, site } from "@repo/config/site";
import { m } from "@repo/i18n/messages";

/** Content of an email, already translated. */
export interface EmailMessage {
  subject: string;
  text: string;
  html: string;
}

interface EmailContent {
  locale: Locale;
  subject: string;
  paragraphs: string[];
  action?: { label: string; url: string };
}

/** Escapes text that may come from a user before it goes into HTML. */
export function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

/** Builds the text and HTML versions of an email. Every value is escaped here. */
export function renderEmail({ locale, subject, paragraphs, action }: EmailContent): EmailMessage {
  const footer = m.email_footer({ name: site.name }, { locale });
  const text = [...paragraphs, ...(action ? [`${action.label}: ${action.url}`] : []), footer].join(
    "\n\n",
  );
  const body = paragraphs
    .map((p) => `<p style="margin:0 0 16px">${escapeHtml(p).replaceAll("\n", "<br>")}</p>`)
    .join("");
  const button = action
    ? `<p style="margin:24px 0"><a href="${escapeHtml(action.url)}" style="background:#18181b;color:#fff;padding:10px 16px;border-radius:6px;text-decoration:none">${escapeHtml(action.label)}</a></p>`
    : "";
  const html = `<!doctype html><html lang="${locale}"><body style="font-family:sans-serif;color:#18181b;max-width:560px;margin:0 auto;padding:24px">${body}${button}<p style="color:#71717a;font-size:13px">${escapeHtml(footer)}</p></body></html>`;
  // A line break in a subject could be read as another email header.
  return { subject: subject.replace(/[\r\n]+/g, " "), text, html };
}

/**
 * Sends an email in production. Elsewhere it sends nothing and stores the message in R2 under
 * `outbox/`, where a developer or a test can read it. Throws when the email service refuses it.
 */
export async function sendEmail(env: Env, to: string, message: EmailMessage): Promise<void> {
  if (env.ENVIRONMENT !== "production") {
    const key = `outbox/${new Date().toISOString()}-${crypto.randomUUID()}.json`;
    await env.FILES.put(key, JSON.stringify({ to, ...message }, null, 2));
    return;
  }
  await env.EMAIL.send({ from: { name: site.name, email: site.senderEmail }, to, ...message });
}
