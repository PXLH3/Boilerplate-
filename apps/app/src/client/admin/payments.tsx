import { formatDate, formatMoney } from "@repo/i18n/format";
import { m } from "@repo/i18n/messages";
import { getLocale } from "@repo/i18n/runtime";
import { Badge } from "@repo/ui/badge";
import { Table, Td, Th } from "@repo/ui/table";
import { useQuery } from "@tanstack/react-query";
import { Loaded, Page } from "../components/Page.tsx";
import { api, call } from "../lib/api.ts";

/** Latest subscriptions. Stripe stays the place to refund or change one. */
export function PaymentsPage() {
  const locale = getLocale();
  const subscriptions = useQuery({
    queryKey: ["admin", "subscriptions"],
    queryFn: () => call(api.admin.subscriptions.$get()),
  });
  return (
    <Page title={m.admin_nav_payments()}>
      <Loaded query={subscriptions}>
        {(rows) =>
          rows.length === 0 ? (
            <p className="text-muted-foreground">{m.payments_empty()}</p>
          ) : (
            <Table>
              <thead>
                <tr>
                  <Th>{m.nav_organization()}</Th>
                  <Th>{m.payments_plan()}</Th>
                  <Th>{m.common_status()}</Th>
                  <Th>{m.failed_payments_amount()}</Th>
                  <Th>{m.payments_renewal()}</Th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => (
                  <tr key={row.id}>
                    <Td label={m.nav_organization()}>{row.organizationName}</Td>
                    <Td label={m.payments_plan()}>
                      {row.planId} / {row.interval}
                    </Td>
                    <Td label={m.common_status()}>
                      <Badge>{row.status}</Badge>
                    </Td>
                    <Td label={m.failed_payments_amount()}>
                      {formatMoney(row.amount, row.currency, locale)}
                    </Td>
                    <Td label={m.payments_renewal()}>{formatDate(row.currentPeriodEnd, locale)}</Td>
                  </tr>
                ))}
              </tbody>
            </Table>
          )
        }
      </Loaded>
    </Page>
  );
}
