import { products } from "@repo/config/commerce";
import { type Locale, site } from "@repo/config/site";
import { formatDate, formatMoment } from "@repo/i18n/format";
import { m } from "@repo/i18n/messages";
import { renderEmail } from "../lib/email.ts";
import { getItemName } from "../lib/items.ts";

interface Receipt {
  item: string;
  name: string;
  email: string;
  locale: Locale;
  concludedAt: Date;
  createdAt: Date;
  refundBy: Date;
}

/** Proof of a withdrawal for the customer: what was asked, when, and when the money comes back. */
export function withdrawalReceiptEmail(receipt: Receipt) {
  const { locale, item } = receipt;
  const isPhysical = products.some(({ id, physical }) => id === item && physical);
  return renderEmail({
    locale,
    subject: m.email_withdrawal_subject({ name: site.name }, { locale }),
    paragraphs: [
      m.email_withdrawal_received({ date: formatMoment(receipt.createdAt, locale) }, { locale }),
      m.email_withdrawal_statement(
        {
          contract: `${site.name}, ${getItemName(item, locale)}`,
          date: formatDate(receipt.concludedAt, locale),
          name: receipt.name,
          email: receipt.email,
        },
        { locale },
      ),
      m.email_withdrawal_refund({ date: formatDate(receipt.refundBy, locale) }, { locale }),
      ...(isPhysical ? [m.email_withdrawal_return({}, { locale })] : []),
    ],
  });
}
