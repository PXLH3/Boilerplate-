import { defaultLocale } from "@repo/config/site";
import { m } from "@repo/i18n/messages";
import { renderEmail } from "../lib/email.ts";

/** Tells the support address that a customer wrote a message. */
export function ticketNewEmail(ticket: { subject: string; body: string }, url: string) {
  const locale = defaultLocale;
  return renderEmail({
    locale,
    subject: m.email_ticket_new_subject({ subject: ticket.subject }, { locale }),
    paragraphs: [m.email_ticket_new_body({}, { locale }), ticket.body],
    action: { label: m.email_ticket_action({}, { locale }), url },
  });
}
