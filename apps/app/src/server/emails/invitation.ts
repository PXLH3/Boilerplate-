import { type Locale, site } from "@repo/config/site";
import { m } from "@repo/i18n/messages";
import { renderEmail } from "../lib/email.ts";

/** Invites someone to an organization. The guest may have no account, so the inviter's language is used. */
export function invitationEmail(locale: Locale, organization: string, url: string) {
  return renderEmail({
    locale,
    subject: m.email_invitation_subject({ organization, name: site.name }, { locale }),
    paragraphs: [m.email_invitation_body({ organization, name: site.name }, { locale })],
    action: { label: m.email_invitation_action({}, { locale }), url },
  });
}
