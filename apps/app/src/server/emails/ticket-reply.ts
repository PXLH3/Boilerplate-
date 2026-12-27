import type { Locale } from "@repo/config/site";
import { m } from "@repo/i18n/messages";
import { renderEmail } from "../lib/email.ts";

/** Sends the reply of the support team to the customer who opened the ticket. */
export function ticketReplyEmail(
  locale: Locale,
  ticket: { subject: string; body: string },
  url: string,
) {
  return renderEmail({
    locale,
    subject: m.email_ticket_reply_subject({ subject: ticket.subject }, { locale }),
    paragraphs: [m.email_ticket_reply_body({}, { locale }), ticket.body],
    action: { label: m.email_ticket_action({}, { locale }), url },
  });
}
