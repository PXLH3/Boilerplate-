import { products } from "@repo/config/commerce";
import { features } from "@repo/config/features";
import { site } from "@repo/config/site";
import { formatDate, formatMoney } from "@repo/i18n/format";
import { m } from "@repo/i18n/messages";
import { getLocale } from "@repo/i18n/runtime";
import { Badge } from "@repo/ui/badge";
import { Button } from "@repo/ui/button";
import { Card, CardTitle } from "@repo/ui/card";
import { Table, Td, Th } from "@repo/ui/table";
import { useMutation, useQuery } from "@tanstack/react-query";
import { api, call } from "../lib/api.ts";
import { getItemName, orderStatusNames } from "../lib/orders.ts";
import { ErrorAlert } from "./ErrorAlert.tsx";
import { Loaded } from "./Page.tsx";
import { WithdrawLink } from "./WithdrawLink.tsx";

/** Products paid once. A product that gives a plan is hidden once the plan is active. */
export function Products({ plan }: { plan: string }) {
  const locale = getLocale();
  const buy = useMutation({
    mutationFn: (productId: (typeof products)[number]["id"]) =>
      call(api.billing.purchase.$post({ json: { productId } })),
    onSuccess: ({ url }) => window.location.assign(url),
  });
  const offered = products.filter(
    (product) => product.plan !== plan && (!product.physical || features.shipping),
  );
  if (!features.oneTimePurchases || offered.length === 0) return null;
  return (
    <Card>
      <CardTitle>{m.billing_once()}</CardTitle>
      <ErrorAlert error={buy.error} />
      <ul className="space-y-3">
        {offered.map(({ id, price }) => (
          <li key={id} className="flex flex-wrap items-center justify-between gap-2">
            <span>{getItemName(id)}</span>
            <Button variant="outline" disabled={buy.isPending} onClick={() => buy.mutate(id)}>
              {m.billing_buy({ price: formatMoney(price, site.currency, locale) })}
            </Button>
          </li>
        ))}
      </ul>
      <p className="mt-3 text-sm text-muted-foreground">{m.pricing_withdrawal()}</p>
    </Card>
  );
}

/** Sales of the organization, with their invoices and parcels. */
export function Orders() {
  const locale = getLocale();
  const orders = useQuery({
    queryKey: ["billing", "orders"],
    queryFn: () => call(api.billing.orders.$get()),
  });
  return (
    <Card>
      <CardTitle>{m.orders_title()}</CardTitle>
      <Loaded query={orders}>
        {(rows) =>
          rows.length === 0 ? (
            <p className="text-sm text-muted-foreground">{m.orders_empty()}</p>
          ) : (
            <Table>
              <thead>
                <tr>
                  <Th>{m.common_date()}</Th>
                  <Th>{m.orders_item()}</Th>
                  <Th>{m.failed_payments_amount()}</Th>
                  <Th>{m.common_status()}</Th>
                  <Th>{m.orders_invoice()}</Th>
                </tr>
              </thead>
              <tbody>
                {rows.map((order) => (
                  <tr key={order.id}>
                    <Td label={m.common_date()}>{formatDate(order.createdAt, locale)}</Td>
                    <Td label={m.orders_item()}>
                      {getItemName(order.item)}
                      {order.trackingNumber && (
                        <span className="block text-muted-foreground">
                          {m.orders_tracking({ number: order.trackingNumber })}
                        </span>
                      )}
                      {/* Only managers see the sales. */}
                      <WithdrawLink canManage match={({ id }) => id === order.id} />
                    </Td>
                    <Td label={m.failed_payments_amount()}>
                      {formatMoney(order.amount, order.currency, locale)}
                    </Td>
                    <Td label={m.common_status()}>
                      <Badge>{orderStatusNames[order.status]()}</Badge>
                    </Td>
                    <Td label={m.orders_invoice()}>
                      {order.invoiceUrl && (
                        <a
                          className="underline"
                          href={order.invoiceUrl}
                          target="_blank"
                          rel="noreferrer"
                        >
                          {m.orders_invoice()}
                        </a>
                      )}
                    </Td>
                  </tr>
                ))}
              </tbody>
            </Table>
          )
        }
      </Loaded>
    </Card>
  );
}
