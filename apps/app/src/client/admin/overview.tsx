import { site } from "@repo/config/site";
import { formatDate, formatDateTime, formatMoney, formatPercent } from "@repo/i18n/format";
import { m } from "@repo/i18n/messages";
import { getLocale } from "@repo/i18n/runtime";
import { Badge } from "@repo/ui/badge";
import { Button } from "@repo/ui/button";
import { Card, CardTitle } from "@repo/ui/card";
import { Table, Td, Th } from "@repo/ui/table";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { InferResponseType } from "hono/client";
import { ErrorAlert } from "../components/ErrorAlert.tsx";
import { Loaded, Page } from "../components/Page.tsx";
import { api, call } from "../lib/api.ts";
import { getStripeCustomerUrl } from "./stripe.ts";

type Kpis = InferResponseType<typeof api.admin.kpis.$get, 200>;

/** Health of the business: KPIs, failed payments and webhooks with an error. */
export function OverviewPage() {
  const kpis = useQuery({
    queryKey: ["admin", "kpis"],
    queryFn: () => call(api.admin.kpis.$get()),
  });
  return (
    <Page title={m.admin_nav_overview()}>
      <Loaded query={kpis}>
        {({ last30Days, history, failedPayments }) => (
          <>
            <KpiCards kpis={last30Days} />
            <FailedPayments payments={failedPayments} />
            <Webhooks />
            <History days={history} />
          </>
        )}
      </Loaded>
      <a
        className="text-sm underline"
        href="https://dash.cloudflare.com/?to=/:account/workers-and-pages"
        target="_blank"
        rel="noreferrer"
      >
        {m.admin_performance_link()}
      </a>
    </Page>
  );
}

/** The main figures of the last 30 days. */
function KpiCards({ kpis }: { kpis: Kpis["last30Days"] }) {
  const locale = getLocale();
  const cards = [
    { label: m.kpi_mrr(), value: formatMoney(kpis.mrr, site.currency, locale) },
    { label: m.kpi_subscribers(), value: kpis.subscribers.toLocaleString(locale) },
    {
      label: m.kpi_canceled(),
      value: kpis.canceled.toLocaleString(locale),
      note: m.kpi_churn({ rate: formatPercent(kpis.churnRate, locale) }),
    },
    { label: m.kpi_signups(), value: kpis.signups.toLocaleString(locale) },
    {
      label: m.kpi_activated(),
      value: kpis.activated.toLocaleString(locale),
      note: m.kpi_activation({ rate: formatPercent(kpis.activationRate, locale) }),
    },
  ];
  return (
    <section className="space-y-3">
      <p className="text-sm text-muted-foreground">
        {m.admin_period()} · {m.kpi_stripe_note()}
      </p>
      <dl className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {cards.map(({ label, value, note }) => (
          <div key={label} className="rounded-lg border p-4">
            <dt className="text-sm text-muted-foreground">{label}</dt>
            <dd className="mt-1 text-2xl font-semibold tabular-nums">{value}</dd>
            {note && <dd className="mt-1 text-sm text-muted-foreground">{note}</dd>}
          </div>
        ))}
      </dl>
    </section>
  );
}

/** Customers whose card was refused, with a link to act in Stripe. */
function FailedPayments({ payments }: { payments: Kpis["failedPayments"] }) {
  const locale = getLocale();
  return (
    <Card>
      <CardTitle>{m.failed_payments_title()}</CardTitle>
      {payments.length === 0 ? (
        <p className="text-sm text-muted-foreground">{m.failed_payments_empty()}</p>
      ) : (
        <Table>
          <thead>
            <tr>
              <Th>{m.nav_organization()}</Th>
              <Th>{m.failed_payments_amount()}</Th>
              <Th>{m.common_date()}</Th>
              <Th />
            </tr>
          </thead>
          <tbody>
            {payments.map((payment) => (
              <tr key={payment.id}>
                <Td label={m.nav_organization()}>{payment.organizationName}</Td>
                <Td label={m.failed_payments_amount()}>
                  {formatMoney(payment.amount, payment.currency, locale)}
                </Td>
                <Td label={m.common_date()}>{formatDate(payment.failedAt, locale)}</Td>
                <Td className="text-right">
                  {payment.stripeCustomerId && (
                    <a
                      className="underline"
                      href={getStripeCustomerUrl(payment.stripeCustomerId)}
                      target="_blank"
                      rel="noreferrer"
                    >
                      {m.open_in_stripe()}
                    </a>
                  )}
                </Td>
              </tr>
            ))}
          </tbody>
        </Table>
      )}
    </Card>
  );
}

const webhookStatusNames = {
  failed: m.webhooks_status_failed,
  processing: m.webhooks_status_processing,
  processed: m.webhooks_status_processed,
};

/** Stripe events that did not succeed. Running one again is safe: it reads Stripe again. */
function Webhooks() {
  const queryClient = useQueryClient();
  const events = useQuery({
    queryKey: ["admin", "webhooks"],
    queryFn: () => call(api.admin.webhooks.$get()),
  });
  const retry = useMutation({
    mutationFn: (id: string) => call(api.admin.webhooks[":id"].retry.$post({ param: { id } })),
    onSettled: () => queryClient.invalidateQueries({ queryKey: ["admin"] }),
  });
  return (
    <Card>
      <CardTitle>{m.webhooks_title()}</CardTitle>
      <ErrorAlert error={retry.error} />
      <Loaded query={events}>
        {(rows) =>
          rows.length === 0 ? (
            <p className="text-sm text-muted-foreground">{m.webhooks_empty()}</p>
          ) : (
            <Table>
              <thead>
                <tr>
                  <Th>{m.webhooks_event()}</Th>
                  <Th>{m.common_status()}</Th>
                  <Th>{m.webhooks_error()}</Th>
                  <Th>{m.common_date()}</Th>
                  <Th />
                </tr>
              </thead>
              <tbody>
                {rows.map((event) => (
                  <tr key={event.id}>
                    <Td label={m.webhooks_event()} className="break-all">
                      {event.type}
                    </Td>
                    <Td label={m.common_status()}>
                      <Badge>{webhookStatusNames[event.status]()}</Badge>
                    </Td>
                    <Td label={m.webhooks_error()} className="break-words">
                      {event.error}
                    </Td>
                    <Td label={m.common_date()}>{formatDateTime(event.updatedAt, getLocale())}</Td>
                    <Td className="text-right">
                      <Button
                        variant="outline"
                        size="sm"
                        disabled={retry.isPending}
                        onClick={() => retry.mutate(event.id)}
                      >
                        {m.webhooks_retry()}
                      </Button>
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

/** Daily snapshots saved by the cron, newest first. */
function History({ days }: { days: Kpis["history"] }) {
  const locale = getLocale();
  return (
    <Card>
      <CardTitle>{m.kpi_history()}</CardTitle>
      {days.length === 0 ? (
        <p className="text-sm text-muted-foreground">{m.kpi_history_empty()}</p>
      ) : (
        <Table>
          <thead>
            <tr>
              <Th>{m.common_date()}</Th>
              <Th>{m.kpi_mrr()}</Th>
              <Th>{m.kpi_subscribers()}</Th>
              <Th>{m.kpi_canceled()}</Th>
              <Th>{m.kpi_signups()}</Th>
              <Th>{m.kpi_activated()}</Th>
            </tr>
          </thead>
          <tbody className="tabular-nums">
            {days.map((day) => (
              <tr key={day.date}>
                <Td label={m.common_date()}>{day.date}</Td>
                <Td label={m.kpi_mrr()}>{formatMoney(day.mrr, site.currency, locale)}</Td>
                <Td label={m.kpi_subscribers()}>{day.subscribers}</Td>
                <Td label={m.kpi_canceled()}>{day.canceled}</Td>
                <Td label={m.kpi_signups()}>{day.signups}</Td>
                <Td label={m.kpi_activated()}>{day.activated}</Td>
              </tr>
            ))}
          </tbody>
        </Table>
      )}
    </Card>
  );
}
