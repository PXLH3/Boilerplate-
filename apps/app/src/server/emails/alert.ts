import { type Locale, site } from "@repo/config/site";
import { m } from "@repo/i18n/messages";
import { renderEmail } from "../lib/email.ts";

/** Something that failed, without any personal data, and how many times. */
export interface Problem {
  what: string;
  times: number;
}

/** Lines shown in one email. The admin panel shows the rest. */
const maxLines = 10;

/** Tells an admin what went wrong since the last alert. */
export function alertEmail(locale: Locale, problems: Problem[], url: string) {
  const total = problems.reduce((sum, { times }) => sum + times, 0);
  const lines = problems.slice(0, maxLines).map(({ what, times }) => `${times} × ${what}`);
  return renderEmail({
    locale,
    subject: m.email_alert_subject({ name: site.name, count: total }, { locale }),
    paragraphs: [
      m.email_alert_body({}, { locale }),
      [...lines, ...(problems.length > maxLines ? ["…"] : [])].join("\n"),
    ],
    action: { label: m.email_alert_action({}, { locale }), url },
  });
}
