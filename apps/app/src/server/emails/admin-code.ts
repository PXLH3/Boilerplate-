import type { Locale } from "@repo/config/site";
import { m } from "@repo/i18n/messages";
import { renderEmail } from "../lib/email.ts";

/** Code of the second factor of the admin panel. It is never in the subject, which is logged. */
export function adminCodeEmail(locale: Locale, code: string) {
  return renderEmail({
    locale,
    subject: m.email_admin_code_subject({}, { locale }),
    paragraphs: [m.email_admin_code_body({ code }, { locale })],
  });
}
