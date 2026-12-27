import { type Locale, site } from "@repo/config/site";
import { m } from "@repo/i18n/messages";
import { renderEmail } from "../lib/email.ts";

/** Sends the link that lets a user choose a new password. */
export function resetPasswordEmail(locale: Locale, url: string) {
  return renderEmail({
    locale,
    subject: m.email_reset_subject({ name: site.name }, { locale }),
    paragraphs: [m.email_reset_body({}, { locale })],
    action: { label: m.email_reset_action({}, { locale }), url },
  });
}
