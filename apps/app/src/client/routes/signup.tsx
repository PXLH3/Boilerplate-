import { m } from "@repo/i18n/messages";
import { getLocale } from "@repo/i18n/runtime";
import { Button } from "@repo/ui/button";
import { Input } from "@repo/ui/input";
import { Link, useSearchParams } from "react-router";
import { AuthLayout } from "../components/AuthLayout.tsx";
import { ErrorAlert } from "../components/ErrorAlert.tsx";
import { Field } from "../components/Field.tsx";
import { Turnstile } from "../components/Turnstile.tsx";
import { useProtectedForm } from "../hooks/use-protected-form.ts";
import { authClient, callAuth, withTurnstile } from "../lib/auth.ts";
import { readForm } from "../lib/form.ts";
import { getSafeRedirect } from "../lib/redirect.ts";

/** Signup. The account keeps the language of the page, and works once the email is confirmed. */
export function SignupPage() {
  const [params] = useSearchParams();
  const redirect = getSafeRedirect(params.get("redirect"), window.location.origin);
  const { mutation, turnstile } = useProtectedForm(
    async (values: { name: string; email: string; password: string }, token) => {
      await callAuth(
        authClient.signUp.email(
          { ...values, locale: getLocale(), callbackURL: redirect },
          withTurnstile(token),
        ),
      );
    },
  );

  if (mutation.isSuccess) {
    return (
      <AuthLayout title={m.signup_done_title()}>
        <p className="text-sm">{m.signup_done_body({ email: mutation.variables.email })}</p>
      </AuthLayout>
    );
  }

  return (
    <AuthLayout title={m.signup_title()}>
      <form
        className="space-y-4"
        onSubmit={(event) => {
          const read = readForm(event);
          mutation.mutate({
            name: read("name"),
            email: read("email"),
            password: read("password"),
          });
        }}
      >
        <Field label={m.common_name()}>
          <Input name="name" autoComplete="name" maxLength={100} required />
        </Field>
        <Field label={m.common_email()}>
          <Input name="email" type="email" autoComplete="email" required />
        </Field>
        <Field label={m.common_password()} hint={m.signup_password_hint()}>
          <Input
            name="password"
            type="password"
            autoComplete="new-password"
            minLength={8}
            maxLength={128}
            required
          />
        </Field>
        <Turnstile {...turnstile} />
        <ErrorAlert error={mutation.error} />
        <Button type="submit" className="w-full" disabled={mutation.isPending}>
          {m.signup_submit()}
        </Button>
      </form>
      <p className="mt-4 text-sm">
        {m.signup_has_account()}{" "}
        <Link className="underline" to={`/login?redirect=${encodeURIComponent(redirect)}`}>
          {m.login_submit()}
        </Link>
      </p>
    </AuthLayout>
  );
}
