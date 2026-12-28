import { m } from "@repo/i18n/messages";
import { Button } from "@repo/ui/button";
import { Input } from "@repo/ui/input";
import { Link, useSearchParams } from "react-router";
import { AuthLayout } from "../components/AuthLayout.tsx";
import { ErrorAlert } from "../components/ErrorAlert.tsx";
import { Field } from "../components/Field.tsx";
import { GoogleButton } from "../components/GoogleButton.tsx";
import { Turnstile } from "../components/Turnstile.tsx";
import { useProtectedForm } from "../hooks/use-protected-form.ts";
import { authClient, callAuth, withTurnstile } from "../lib/auth.ts";
import { readForm } from "../lib/form.ts";
import { getSafeRedirect } from "../lib/redirect.ts";

/** Sign-in with email and password. */
export function LoginPage() {
  const [params] = useSearchParams();
  const redirect = getSafeRedirect(params.get("redirect"), window.location.origin);
  const { mutation, turnstile } = useProtectedForm(
    async (values: { email: string; password: string }, token) => {
      await callAuth(
        authClient.signIn.email({ ...values, callbackURL: redirect }, withTurnstile(token)),
      );
      // A full load drops everything that a previous user may have left in memory.
      window.location.assign(redirect);
    },
  );

  return (
    <AuthLayout title={m.login_title()}>
      <form
        className="space-y-4"
        onSubmit={(event) => {
          const read = readForm(event);
          mutation.mutate({ email: read("email"), password: read("password") });
        }}
      >
        <Field label={m.common_email()}>
          <Input name="email" type="email" autoComplete="email" required />
        </Field>
        <Field label={m.common_password()}>
          <Input name="password" type="password" autoComplete="current-password" required />
        </Field>
        <Turnstile {...turnstile} />
        <ErrorAlert error={mutation.error} />
        <Button type="submit" className="w-full" disabled={mutation.isPending}>
          {m.login_submit()}
        </Button>
      </form>
      <GoogleButton redirect={redirect} />
      <p className="mt-4 text-sm">
        <Link className="underline" to="/forgot-password">
          {m.login_forgot()}
        </Link>
      </p>
      <p className="mt-2 text-sm">
        {m.login_no_account()}{" "}
        <Link className="underline" to={`/signup?redirect=${encodeURIComponent(redirect)}`}>
          {m.login_create()}
        </Link>
      </p>
    </AuthLayout>
  );
}
