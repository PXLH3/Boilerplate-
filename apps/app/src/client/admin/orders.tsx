import { formatDate, formatMoney } from "@repo/i18n/format";
import { m } from "@repo/i18n/messages";
import { getLocale } from "@repo/i18n/runtime";
import { Badge } from "@repo/ui/badge";
import { Button } from "@repo/ui/button";
import { Input } from "@repo/ui/input";
import { Table, Td, Th } from "@repo/ui/table";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { InferResponseType } from "hono/client";
import { ErrorAlert } from "../components/ErrorAlert.tsx";
import { Loaded, Page } from "../components/Page.tsx";
import { api, call } from "../lib/api.ts";
import { readForm } from "../lib/form.ts";
import { disputeStatusNames, getItemName, orderStatusNames } from "../lib/orders.ts";

type Order = InferResponseType<typeof api.admin.orders.$get, 200>[number];
const key = ["admin", "orders"];

/** Tells if a sale can be refunded. The server refuses the others. */
const isRefundable = ({ status, disputeStatus }: Order) =>
  status !== "refunded" && disputeStatus !== "open" && disputeStatus !== "lost";

/** All sales, with refunds, disputes and shipping. The refunds due to a withdrawal come first. */
export function OrdersPage() {
  const queryClient = useQueryClient();
  const orders = useQuery({ queryKey: key, queryFn: () => call(api.admin.orders.$get()) });
  const refresh = () => queryClient.invalidateQueries({ queryKey: key });
  const refund = useMutation({
    mutationFn: (id: string) => call(api.admin.orders[":id"].refund.$post({ param: { id } })),
    onSettled: refresh,
  });
  const ship = useMutation({
    mutationFn: (value: { id: string; trackingNumber: string }) =>
      call(
        api.admin.orders[":id"].ship.$post({
          param: { id: value.id },
          json: { trackingNumber: value.trackingNumber },
        }),
      ),
    onSettled: refresh,
  });
  const locale = getLocale();

  const shipping = (order: Order) => {
    if (!order.shippingAddress) return null;
    return (
      <>
        <span className="block whitespace-pre-line">{order.shippingAddress}</span>
        {order.trackingNumber ? (
          <span className="block text-muted-foreground">
            {m.orders_tracking({ number: order.trackingNumber })}
          </span>
        ) : (
          <form
            className="mt-2 flex flex-wrap gap-2"
            onSubmit={(event) =>
              ship.mutate({ id: order.id, trackingNumber: readForm(event)("tracking") })
            }
          >
            <Input name="tracking" required aria-label={m.orders_tracking_number()} />
            <Button type="submit" variant="outline" size="sm" disabled={ship.isPending}>
              {m.orders_ship()}
            </Button>
          </form>
        )}
      </>
    );
  };

  return (
    <Page title={m.admin_nav_orders()}>
      <ErrorAlert error={refund.error ?? ship.error} />
      <Loaded query={orders}>
        {(rows) =>
          rows.length === 0 ? (
            <p className="text-muted-foreground">{m.orders_empty()}</p>
          ) : (
            <Table>
              <thead>
                <tr>
                  <Th>{m.orders_buyer()}</Th>
                  <Th>{m.orders_item()}</Th>
                  <Th>{m.failed_payments_amount()}</Th>
                  <Th>{m.orders_shipping()}</Th>
                  <Th />
                </tr>
              </thead>
              <tbody>
                {rows.map((order) => (
                  <tr key={order.id}>
                    <Td label={m.orders_buyer()} className="break-all">
                      {order.buyerName}
                      <span className="block text-muted-foreground">{order.buyerEmail}</span>
                    </Td>
                    <Td label={m.orders_item()}>
                      {getItemName(order.item)}
                      <span className="block text-muted-foreground">
                        {formatDate(order.createdAt, locale)}
                      </span>
                    </Td>
                    <Td label={m.failed_payments_amount()}>
                      {formatMoney(order.amount, order.currency, locale)}
                      <span className="block">
                        <Badge>{orderStatusNames[order.status]()}</Badge>
                      </span>
                      {order.refundBy && (
                        <span className="block font-medium text-destructive">
                          {m.orders_refund_due({ date: formatDate(order.refundBy, locale) })}
                        </span>
                      )}
                      {order.disputeStatus && (
                        <span className="block">
                          <Badge>{disputeStatusNames[order.disputeStatus]()}</Badge>
                        </span>
                      )}
                      {order.disputeDueAt && (
                        <span className="block">
                          {m.orders_dispute_due({ date: formatDate(order.disputeDueAt, locale) })}
                        </span>
                      )}
                    </Td>
                    <Td label={m.orders_shipping()}>{shipping(order)}</Td>
                    <Td className="text-right">
                      {isRefundable(order) && (
                        <Button
                          variant="ghost"
                          size="sm"
                          disabled={refund.isPending}
                          onClick={() =>
                            window.confirm(m.orders_refund_confirm()) && refund.mutate(order.id)
                          }
                        >
                          {m.orders_refund()}
                        </Button>
                      )}
                    </Td>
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
