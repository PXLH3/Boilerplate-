import { features } from "@repo/config/features";
import {
  getPlan,
  type Interval,
  intervals,
  type PaidPlanId,
  paidPlanIds,
} from "@repo/config/plans";
import { site } from "@repo/config/site";
import { formatDate, formatMoney } from "@repo/i18n/format";
import { m } from "@repo/i18n/messages";
import { planNames } from "@repo/i18n/names";
import { getLocale } from "@repo/i18n/runtime";
import { Alert } from "@repo/ui/alert";
import { Button } from "@repo/ui/button";
import { Card, CardTitle } from "@repo/ui/card";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useSearchParams } from "react-router";
import { BillingProfile } from "../components/BillingProfile.tsx";
import { CancelSubscription } from "../components/CancelSubscription.tsx";
import { ErrorAlert } from "../components/ErrorAlert.tsx";
import { Loaded, Page } from "../components/Page.tsx";
import { Orders, Products } from "../components/Purchases.tsx";
import { WithdrawLink } from "../components/WithdrawLink.tsx";
import { isManager, useAccount } from "../hooks/use-account.ts";
import { api, call } from "../lib/api.ts";
import { intervalNames } from "../lib/plans.ts";

/** Current plan, the way to Stripe to buy or manage it, and the cancellation. */
export function BillingPage() {
  const locale = getLocale();
  const [params] = useSearchParams();
  const account = useAccount();
  const canManage = isManager(account.data?.organization.role ?? "");
  const billing = useQuery({ queryKey: ["billing"], queryFn: () => call(api.billing.$get()) });
  const goTo = ({ url }: { url: string }) => window.location.assign(url);
  const checkout = useMutation({
    mutationFn: (choice: { planId: PaidPlanId; interval: Interval }) =>
      call(api.billing.checkout.$post({ json: choice })),
    onSuccess: goTo,
  });
  const portal = useMutation({
    mutationFn: () => call(api.billing.portal.$post()),
    onSuccess: goTo,
  });

  return (
    <Page title={m.billing_title()}>
      {params.get("checkout") === "success" && <Alert>{m.billing_success()}</Alert>}
      <ErrorAlert error={checkout.error ?? portal.error} />
      <Loaded query={billing}>
        {({ plan, subscription, freeAccessEndsAt }) => (
          <>
            <Card>
              <CardTitle>{m.billing_current_plan()}</CardTitle>
              <p className="text-2xl font-semibold">{planNames[plan]()}</p>
              {subscription && (
                <p className="mt-2 text-sm text-muted-foreground">
                  {subscription.cancelAtPeriodEnd
                    ? m.billing_ends({ date: formatDate(subscription.currentPeriodEnd, locale) })
                    : m.billing_renews({ date: formatDate(subscription.currentPeriodEnd, locale) })}
                </p>
              )}
              {subscription?.isPastDue && (
                <Alert variant="destructive" className="mt-4">
                  {m.billing_past_due()}
                </Alert>
              )}
              {freeAccessEndsAt && (
                <p className="mt-2 text-sm text-muted-foreground">
                  {m.billing_free_access({ date: formatDate(freeAccessEndsAt, locale) })}
                </p>
              )}
              {subscription && canManage && (
                <div className="mt-4 flex flex-wrap items-start gap-2">
                  <Button disabled={portal.isPending} onClick={() => portal.mutate()}>
                    {m.billing_manage()}
                  </Button>
                  {!subscription.cancelAtPeriodEnd && (
                    <CancelSubscription
                      planId={subscription.planId}
                      endsAt={subscription.currentPeriodEnd}
                      email={account.data?.user.email ?? ""}
                    />
                  )}
                </div>
              )}
              {subscription && (
                <div className="mt-4">
                  <WithdrawLink
                    canManage={canManage}
                    match={({ item }) => item === subscription.planId}
                  />
                </div>
              )}
            </Card>
            {!canManage && (
              <p className="text-sm text-muted-foreground">{m.billing_managers_only()}</p>
            )}
            {!subscription &&
              canManage &&
              paidPlanIds.map((planId) => (
                <Card key={planId}>
                  <CardTitle>{planNames[planId]()}</CardTitle>
                  {features.teams && (
                    <p className="mb-4 text-sm">
                      {m.plan_members({ count: getPlan(planId).limits.members })}
                    </p>
                  )}
                  <div className="flex flex-wrap gap-2">
                    {intervals.map((interval) => (
                      <Button
                        key={interval}
                        variant="outline"
                        disabled={checkout.isPending}
                        onClick={() => checkout.mutate({ planId, interval })}
                      >
                        {m.billing_subscribe({
                          price: formatMoney(
                            getPlan(planId).prices?.[interval] ?? 0,
                            site.currency,
                            locale,
                          ),
                          interval: intervalNames[interval](),
                        })}
                      </Button>
                    ))}
                  </div>
                  <p className="mt-3 text-sm text-muted-foreground">{m.pricing_withdrawal()}</p>
                </Card>
              ))}
            {canManage && <Products plan={plan} />}
            {canManage && <Orders />}
            <BillingProfile canManage={canManage} />
          </>
        )}
      </Loaded>
    </Page>
  );
}
