import { type Locale, site } from "@repo/config/site";
import { m } from "@repo/i18n/messages";
import { renderEmail } from "../lib/email.ts";

/** Asks a new user, or a user who changes address, to confirm an email address. */
export function verifyEmail(locale: Locale, url: string) {
  return renderEmail({
    locale,
    subject: m.email_verify_subject({ name: site.name }, { locale }),
    paragraphs: [m.email_verify_body({}, { locale })],
    action: { label: m.email_verify_action({}, { locale }), url },
  });
}
