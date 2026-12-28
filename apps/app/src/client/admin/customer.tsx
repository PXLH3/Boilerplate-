import { type PaidPlanId, paidPlanIds } from "@repo/config/plans";
import { formatDate, formatDateTime } from "@repo/i18n/format";
import { m } from "@repo/i18n/messages";
import { planNames } from "@repo/i18n/names";
import { getLocale } from "@repo/i18n/runtime";
import { Badge } from "@repo/ui/badge";
import { Button } from "@repo/ui/button";
import { Card, CardTitle } from "@repo/ui/card";
import { Input, Select } from "@repo/ui/input";
import { Table, Td, Th } from "@repo/ui/table";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { InferResponseType } from "hono/client";
import { Link, useParams } from "react-router";
import { ErrorAlert } from "../components/ErrorAlert.tsx";
import { Field } from "../components/Field.tsx";
import { Loaded, Page } from "../components/Page.tsx";
import { api, call } from "../lib/api.ts";
import { readForm } from "../lib/form.ts";
import { CustomerBadges } from "./customers.tsx";
import { getStripeCustomerUrl } from "./stripe.ts";

const customerApi = api.admin.customers[":userId"];
type Customer = InferResponseType<typeof customerApi.$get, 200>;

/** File of a customer: account, sessions, organizations, plans and support actions. */
export function CustomerPage() {
  const { userId = "" } = useParams();
  const customer = useQuery({
    queryKey: ["admin", "customer", userId],
    queryFn: () => call(customerApi.$get({ param: { userId } })),
  });
  return (
    <Page title={customer.data?.name ?? m.admin_nav_customers()}>
      <Link className="text-sm underline" to="/admin/customers">
        {m.customer_back()}
      </Link>
      <Loaded query={customer}>
        {(data) => (
          <>
            <div className="flex flex-wrap items-center gap-3">
              <span>{data.email}</span>
              <CustomerBadges customer={data} />
            </div>
            {!data.isAdmin && <Actions customer={data} />}
            {data.organizations.map((organization) => (
              <OrganizationCard
                key={organization.id}
                userId={data.id}
                organization={organization}
              />
            ))}
            <Sessions sessions={data.sessions} />
          </>
        )}
      </Loaded>
    </Page>
  );
}

/** Runs an admin action, then reads the customer again. */
function useCustomerAction<Values = void>(action: (values: Values) => Promise<unknown>) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: action,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["admin"] }),
  });
}

/** Block, sign out everywhere or sign in as the customer. Each one goes to the audit log. */
function Actions({ customer }: { customer: Customer }) {
  const param = { userId: customer.id };
  const ban = useCustomerAction(() =>
    call(customer.banned ? customerApi.unban.$post({ param }) : customerApi.ban.$post({ param })),
  );
  const revoke = useCustomerAction(() => call(customerApi["revoke-sessions"].$post({ param })));
  const impersonate = useMutation({
    mutationFn: () => call(customerApi.impersonate.$post({ param })),
    // A full load drops everything that was read as an admin.
    onSuccess: () => window.location.assign("/"),
  });
  return (
    <Card>
      <CardTitle>{m.customer_actions()}</CardTitle>
      <ErrorAlert error={ban.error ?? revoke.error ?? impersonate.error} />
      <div className="flex flex-wrap gap-2">
        <Button
          variant="outline"
          disabled={impersonate.isPending || customer.banned}
          onClick={() => impersonate.mutate()}
        >
          {m.customer_impersonate()}
        </Button>
        <Button variant="outline" disabled={revoke.isPending} onClick={() => revoke.mutate()}>
          {m.customer_revoke_sessions()}
        </Button>
        <Button
          variant={customer.banned ? "outline" : "destructive"}
          disabled={ban.isPending}
          onClick={() => ban.mutate()}
        >
          {customer.banned ? m.customer_unblock() : m.customer_block()}
        </Button>
      </div>
    </Card>
  );
}

interface OrganizationCardProps {
  userId: string;
  organization: Customer["organizations"][number];
}

/** Plan of an organization, with a form to offer a paid one until a date. */
function OrganizationCard({ userId, organization }: OrganizationCardProps) {
  const locale = getLocale();
  const grant = useCustomerAction(
    (values: { planId: PaidPlanId; reason: string; endsAt: string }) =>
      call(
        customerApi["free-access"].$post({
          param: { userId },
          json: { organizationId: organization.id, ...values },
        }),
      ),
  );
  const revoke = useCustomerAction((id: string) =>
    call(customerApi["free-access"][":id"].$delete({ param: { userId, id } })),
  );

  return (
    <Card>
      <CardTitle>{organization.name}</CardTitle>
      <p className="flex flex-wrap items-center gap-3 text-sm">
        {m.customer_plan()}
        <Badge>{planNames[organization.plan]()}</Badge>
        {organization.hasSubscription && <Badge>{m.customer_paid()}</Badge>}
        {organization.stripeCustomerId && (
          <a
            className="underline"
            href={getStripeCustomerUrl(organization.stripeCustomerId)}
            target="_blank"
            rel="noreferrer"
          >
            {m.open_in_stripe()}
          </a>
        )}
      </p>
      <ul className="mt-4 space-y-2 text-sm">
        {organization.freeAccess.map((offer) => (
          <li key={offer.id} className="flex flex-wrap items-center gap-3">
            {m.free_access_running({
              date: formatDate(offer.endsAt, locale),
              reason: offer.reason,
            })}
            <Button
              variant="outline"
              size="sm"
              disabled={revoke.isPending}
              onClick={() => revoke.mutate(offer.id)}
            >
              {m.free_access_revoke()}
            </Button>
          </li>
        ))}
      </ul>
      <h3 className="mt-6 mb-3 font-medium">{m.free_access_title()}</h3>
      <form
        className="grid items-end gap-4 sm:grid-cols-4"
        onSubmit={(event) => {
          const read = readForm(event);
          const planId = paidPlanIds.find((id) => id === read("plan"));
          if (!planId) return;
          grant.mutate({
            planId,
            reason: read("reason"),
            // The access lasts until the end of the chosen day, for the admin.
            endsAt: new Date(`${read("endsAt")}T23:59:59`).toISOString(),
          });
          event.currentTarget.reset();
        }}
      >
        <Field label={m.customer_plan()}>
          <Select name="plan">
            {paidPlanIds.map((id) => (
              <option key={id} value={id}>
                {planNames[id]()}
              </option>
            ))}
          </Select>
        </Field>
        <Field label={m.free_access_reason()}>
          <Input name="reason" maxLength={500} required />
        </Field>
        <Field label={m.free_access_ends()}>
          <Input name="endsAt" type="date" required />
        </Field>
        <Button type="submit" disabled={grant.isPending}>
          {m.free_access_submit()}
        </Button>
      </form>
      <div className="mt-3">
        <ErrorAlert error={grant.error ?? revoke.error} />
      </div>
    </Card>
  );
}

/** Devices where the customer is signed in. */
function Sessions({ sessions }: { sessions: Customer["sessions"] }) {
  return (
    <Card>
      <CardTitle>{m.customer_sessions()}</CardTitle>
      {sessions.length === 0 ? (
        <p className="text-sm text-muted-foreground">{m.customer_sessions_empty()}</p>
      ) : (
        <Table>
          <thead>
            <tr>
              <Th>{m.customer_device()}</Th>
              <Th>{m.common_date()}</Th>
            </tr>
          </thead>
          <tbody>
            {sessions.map((session) => (
              <tr key={session.id}>
                <Td label={m.customer_device()} className="break-words">
                  {session.userAgent}
                </Td>
                <Td label={m.common_date()}>{formatDateTime(session.createdAt, getLocale())}</Td>
              </tr>
            ))}
          </tbody>
        </Table>
      )}
    </Card>
  );
}
