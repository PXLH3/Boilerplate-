import { m } from "@repo/i18n/messages";
import { Button } from "@repo/ui/button";
import { Card, CardTitle } from "@repo/ui/card";
import { Input, Select } from "@repo/ui/input";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, call } from "../lib/api.ts";
import { readForm } from "../lib/form.ts";
import { ErrorAlert } from "./ErrorAlert.tsx";
import { Field } from "./Field.tsx";
import { Loaded } from "./Page.tsx";

const key = ["billing", "profile"];

/** Who the organization is on its invoices. Only a manager can change it. */
export function BillingProfile({ canManage }: { canManage: boolean }) {
  const queryClient = useQueryClient();
  const profile = useQuery({ queryKey: key, queryFn: () => call(api.billing.profile.$get()) });
  const save = useMutation({
    mutationFn: (json: Parameters<typeof api.billing.profile.$put>[0]["json"]) =>
      call(api.billing.profile.$put({ json })),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: key }),
  });
  return (
    <Card>
      <CardTitle>{m.profile_title()}</CardTitle>
      <ErrorAlert error={save.error} />
      <Loaded query={profile}>
        {(data) => (
          <form
            className="space-y-4"
            onSubmit={(event) => {
              const read = readForm(event);
              save.mutate({
                type: read("type") === "company" ? "company" : "individual",
                legalName: read("legalName"),
                address: read("address"),
                postalCode: read("postalCode"),
                city: read("city"),
                country: read("country").trim().toUpperCase(),
                vatNumber: read("vatNumber"),
                registrationNumber: read("registrationNumber"),
              });
            }}
          >
            <fieldset disabled={!canManage} className="grid gap-4 sm:grid-cols-2">
              <Field label={m.signup_account_type()}>
                <Select name="type" defaultValue={data.type}>
                  <option value="individual">{m.account_individual()}</option>
                  <option value="company">{m.account_company()}</option>
                </Select>
              </Field>
              <Field label={m.profile_legal_name()}>
                <Input name="legalName" defaultValue={data.legalName} maxLength={200} />
              </Field>
              <Field label={m.profile_address()}>
                <Input name="address" defaultValue={data.address} maxLength={300} />
              </Field>
              <Field label={m.profile_postal_code()}>
                <Input name="postalCode" defaultValue={data.postalCode} maxLength={20} />
              </Field>
              <Field label={m.profile_city()}>
                <Input name="city" defaultValue={data.city} maxLength={100} />
              </Field>
              <Field label={m.profile_country()}>
                <Input name="country" defaultValue={data.country} pattern="[A-Za-z]{2}" />
              </Field>
              <Field label={m.profile_vat_number()}>
                <Input name="vatNumber" defaultValue={data.vatNumber} maxLength={30} />
              </Field>
              <Field label={m.profile_registration()}>
                <Input
                  name="registrationNumber"
                  defaultValue={data.registrationNumber}
                  maxLength={50}
                />
              </Field>
            </fieldset>
            {save.isSuccess && <p className="text-sm">{m.profile_saved()}</p>}
            {canManage && (
              <Button type="submit" disabled={save.isPending}>
                {m.common_save()}
              </Button>
            )}
          </form>
        )}
      </Loaded>
    </Card>
  );
}
