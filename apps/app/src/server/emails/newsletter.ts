import type { Locale } from "@repo/config/site";
import { m } from "@repo/i18n/messages";
import { renderEmail } from "../lib/email.ts";

/** Asks to confirm a subscription, or welcomes with the link to leave. */
export function newsletterEmail(
  locale: Locale,
  url: string,
  kind: "confirm" | "welcome" = "confirm",
) {
  const confirm = kind === "confirm";
  const text = [{}, { locale }] as const;
  return renderEmail({
    locale,
    subject: confirm ? m.newsletter_confirm(...text) : m.newsletter_welcome(...text),
    paragraphs: [confirm ? m.newsletter_confirm_body(...text) : m.newsletter_welcome(...text)],
    action: {
      label: confirm ? m.newsletter_confirm(...text) : m.newsletter_unsubscribe(...text),
      url,
    },
  });
}
