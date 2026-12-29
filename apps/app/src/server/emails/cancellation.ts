import type { PaidPlanId } from "@repo/config/plans";
import { type Locale, site } from "@repo/config/site";
import { formatDate, formatMoment } from "@repo/i18n/format";
import { m } from "@repo/i18n/messages";
import { planNames } from "@repo/i18n/names";
import { renderEmail } from "../lib/email.ts";

interface Cancellation {
  planId: PaidPlanId;
  receivedAt: Date;
  endsAt: Date;
  /** Billing page of the app. */
  url: string;
}

/** Confirms a cancellation: when it was received, and when the plan ends. */
export function cancellationEmail(
  locale: Locale,
  { planId, receivedAt, endsAt, url }: Cancellation,
) {
  return renderEmail({
    locale,
    subject: m.email_cancel_subject({ name: site.name }, { locale }),
    paragraphs: [
      m.email_cancel_body(
        {
          plan: planNames[planId]({}, { locale }),
          receivedAt: formatMoment(receivedAt, locale),
          endsAt: formatDate(endsAt, locale),
        },
        { locale },
      ),
    ],
    action: { label: m.email_cancel_action({}, { locale }), url },
  });
}
