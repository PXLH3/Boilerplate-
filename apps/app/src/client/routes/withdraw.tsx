import { site } from "@repo/config/site";
import { formatDate, formatMoney } from "@repo/i18n/format";
import { m } from "@repo/i18n/messages";
import { getLocale } from "@repo/i18n/runtime";
import { Alert } from "@repo/ui/alert";
import { Button } from "@repo/ui/button";
import { Card, CardTitle } from "@repo/ui/card";
import { Input } from "@repo/ui/input";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import type { InferResponseType } from "hono/client";
import { useSearchParams } from "react-router";
import { ErrorAlert } from "../components/ErrorAlert.tsx";
import { Field } from "../components/Field.tsx";
import { Loaded, Page } from "../components/Page.tsx";
import { isManager, useAccount } from "../hooks/use-account.ts";
import { useWithdrawals } from "../hooks/use-withdrawals.ts";
import { api, call } from "../lib/api.ts";
import { readForm } from "../lib/form.ts";
import { getItemName } from "../lib/orders.ts";

type Withdrawals = InferResponseType<typeof api.withdrawals.$get, 200>;
type Contract = Withdrawals["contracts"][number];

/**
 * Right of a consumer to change their mind. The footer of the public site leads here, and
 * `?contract=` opens the form of one purchase.
 */
export function WithdrawPage() {
  const account = useAccount();
  const canManage = isManager(account.data?.organization.role ?? "");
  const withdrawals = useWithdrawals(canManage);
  return (
    <Page title={m.withdrawal_title()}>
      <p className="max-w-2xl text-muted-foreground">{m.withdrawal_intro()}</p>
      {canManage ? (
        <Loaded query={withdrawals}>
          {({ contracts, requests }) => (
            <>
              {requests.map((request) => (
                <Request key={request.id} request={request} />
              ))}
              {contracts.length === 0 && <p>{m.withdrawal_none({ email: site.supportEmail })}</p>}
              {contracts.map((contract) => (
                <ContractCard key={contract.id} contract={contract} />
              ))}
            </>
          )}
        </Loaded>
      ) : (
        <p>{m.billing_managers_only()}</p>
      )}
    </Page>
  );
}

/** Request already made, with the limit of its refund. */
function Request({ request }: { request: Withdrawals["requests"][number] }) {
  const locale = getLocale();
  return (
    <Alert>
      {m.withdrawal_received({
        item: getItemName(request.item),
        date: formatDate(request.createdAt, locale),
      })}{" "}
      {request.refundBy && m.withdrawal_refund_due({ date: formatDate(request.refundBy, locale) })}
    </Alert>
  );
}

/** One purchase: what it is, then the form that the law asks for, with its own confirmation. */
function ContractCard({ contract }: { contract: Contract }) {
  const [params, setParams] = useSearchParams();
  const locale = getLocale();
  const isOpen = params.get("contract") === contract.id;
  return (
    <Card>
      <CardTitle>{getItemName(contract.item)}</CardTitle>
      <p className="text-sm text-muted-foreground">
        {m.withdrawal_bought({ date: formatDate(contract.concludedAt, locale) })}
        {contract.amount !== null && ` ${formatMoney(contract.amount, contract.currency, locale)}`}
      </p>
      {isOpen ? (
        <WithdrawForm contract={contract} />
      ) : (
        <Button
          variant="outline"
          className="mt-4"
          onClick={() => setParams({ contract: contract.id }, { replace: true })}
        >
          {m.withdrawal_open()}
        </Button>
      )}
    </Card>
  );
}

/** Asks for the name, shows where the receipt goes, then records the withdrawal. */
function WithdrawForm({ contract }: { contract: Contract }) {
  const queryClient = useQueryClient();
  const [, setParams] = useSearchParams();
  const account = useAccount();
  const withdraw = useMutation({
    mutationFn: (name: string) =>
      call(api.withdrawals.$post({ json: { contractId: contract.id, name } })),
    // The plan, the credits and the sales all changed.
    onSuccess: () => queryClient.invalidateQueries(),
  });
  const user = account.data?.user;
  return (
    <form
      className="mt-4 max-w-md space-y-4"
      onSubmit={(event) => withdraw.mutate(readForm(event)("name"))}
    >
      <Field label={m.withdrawal_name()}>
        <Input name="name" autoComplete="name" defaultValue={user?.name} maxLength={200} required />
      </Field>
      <p className="text-sm">{m.withdrawal_receipt({ email: user?.email ?? "" })}</p>
      <p className="text-sm">{m.withdrawal_effect()}</p>
      <ErrorAlert error={withdraw.error} />
      <div className="flex flex-wrap gap-2">
        <Button type="submit" disabled={withdraw.isPending}>
          {m.withdrawal_confirm()}
        </Button>
        <Button
          variant="ghost"
          disabled={withdraw.isPending}
          onClick={() => setParams({}, { replace: true })}
        >
          {m.common_cancel()}
        </Button>
      </div>
    </form>
  );
}
