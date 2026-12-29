import { defaultLocale } from "@repo/config/site";
import { formatDate } from "@repo/i18n/format";
import { m } from "@repo/i18n/messages";
import { renderEmail } from "../lib/email.ts";
import { getItemName } from "../lib/items.ts";

interface Notice {
  item: string;
  name: string;
  email: string;
  createdAt: Date;
  refundBy: Date;
  /** Sales of the admin panel, where the refund is made. */
  url: string;
}

/** Tells the support address that a withdrawn purchase must be refunded, at first then again. */
export function withdrawalNoticeEmail(notice: Notice, kind: "new" | "reminder") {
  const locale = defaultLocale;
  const date = formatDate(notice.refundBy, locale);
  const subject = kind === "new" ? m.email_withdrawal_new : m.email_withdrawal_reminder;
  return renderEmail({
    locale,
    subject: subject({ date }, { locale }),
    paragraphs: [
      m.email_withdrawal_notice(
        {
          name: notice.name,
          email: notice.email,
          item: getItemName(notice.item, locale),
          receivedAt: formatDate(notice.createdAt, locale),
          date,
        },
        { locale },
      ),
    ],
    action: { label: m.email_withdrawal_action({}, { locale }), url: notice.url },
  });
}
