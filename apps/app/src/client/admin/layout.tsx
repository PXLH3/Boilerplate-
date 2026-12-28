import { features } from "@repo/config/features";
import { m } from "@repo/i18n/messages";
import { Button } from "@repo/ui/button";
import { Card, CardTitle } from "@repo/ui/card";
import { Input } from "@repo/ui/input";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Outlet } from "react-router";
import { MenuLink } from "../components/AppLayout.tsx";
import { ErrorAlert } from "../components/ErrorAlert.tsx";
import { Field } from "../components/Field.tsx";
import { Loaded } from "../components/Page.tsx";
import { useAccount } from "../hooks/use-account.ts";
import { api, call } from "../lib/api.ts";
import { readForm } from "../lib/form.ts";
import { NotFoundPage } from "../routes/not-found.tsx";

const verificationKey = ["admin-verification"];

/** Frame of the admin panel. It only hides the pages: the server checks every lock each time. */
export function AdminLayout() {
  const account = useAccount();
  if (!account.data?.user.isAdmin) return <NotFoundPage />;
  return <Verified />;
}

/** Asks for the code sent by email before showing the panel. */
function Verified() {
  const state = useQuery({
    queryKey: verificationKey,
    queryFn: () => call(api.admin.verification.$get()),
  });
  return (
    <Loaded query={state}>
      {({ verified, email }) => (verified ? <Panel /> : <CodeForm email={email} />)}
    </Loaded>
  );
}

/** Second factor: asks for a code by email, then checks it. */
function CodeForm({ email }: { email: string }) {
  const queryClient = useQueryClient();
  const send = useMutation({ mutationFn: () => call(api.admin.verification.send.$post()) });
  const check = useMutation({
    mutationFn: (code: string) => call(api.admin.verification.check.$post({ json: { code } })),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: verificationKey }),
  });
  return (
    <Card className="mx-auto max-w-sm space-y-4">
      <title>{m.admin_code_title()}</title>
      <CardTitle>{m.admin_code_title()}</CardTitle>
      <p className="text-sm text-muted-foreground">{m.admin_code_intro({ email })}</p>
      <ErrorAlert error={check.error ?? send.error} />
      <Button variant="outline" disabled={send.isPending} onClick={() => send.mutate()}>
        {m.admin_code_send()}
      </Button>
      {send.isSuccess && <p className="text-sm">{m.admin_code_sent()}</p>}
      <form
        className="space-y-4"
        onSubmit={(event) => {
          const code = readForm(event)("code").trim();
          // A double click must not send the same single-use code twice.
          if (!check.isPending) check.mutate(code);
        }}
      >
        <Field label={m.admin_code_label()}>
          <Input
            name="code"
            inputMode="numeric"
            autoComplete="one-time-code"
            pattern="[0-9]{6}"
            maxLength={6}
            required
          />
        </Field>
        <Button type="submit" disabled={check.isPending}>
          {m.admin_code_check()}
        </Button>
      </form>
    </Card>
  );
}

/** Menu on the side of a large screen, above the page and scrolling sideways on a small one. */
function Panel() {
  const links = [
    { to: "/admin", label: m.admin_nav_overview() },
    { to: "/admin/customers", label: m.admin_nav_customers() },
    { to: "/admin/payments", label: m.admin_nav_payments() },
    { to: "/admin/orders", label: m.admin_nav_orders() },
    ...(features.newsletter ? [{ to: "/admin/newsletter", label: m.admin_nav_newsletter() }] : []),
    { to: "/admin/tickets", label: m.admin_nav_tickets() },
    { to: "/admin/emails", label: m.admin_nav_emails() },
    { to: "/admin/tests", label: m.admin_nav_tests() },
    { to: "/admin/system", label: m.admin_nav_system() },
    { to: "/admin/audit-log", label: m.admin_nav_audit_log() },
  ];
  return (
    <div className="grid gap-6 lg:grid-cols-[11rem_minmax(0,1fr)]">
      <nav
        aria-label={m.admin_title()}
        className="flex gap-1 overflow-x-auto border-b pb-3 whitespace-nowrap lg:flex-col lg:border-r lg:border-b-0 lg:pr-3 lg:pb-0"
      >
        {links.map(({ to, label }) => (
          <MenuLink key={to} to={to} end={to === "/admin"} label={label} />
        ))}
      </nav>
      <div>
        <Outlet />
      </div>
    </div>
  );
}
