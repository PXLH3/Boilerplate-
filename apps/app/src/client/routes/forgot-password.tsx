import { m } from "@repo/i18n/messages";
import { Alert } from "@repo/ui/alert";
import { Button } from "@repo/ui/button";
import { Input } from "@repo/ui/input";
import { Link } from "react-router";
import { AuthLayout } from "../components/AuthLayout.tsx";
import { ErrorAlert } from "../components/ErrorAlert.tsx";
import { Field } from "../components/Field.tsx";
import { Turnstile } from "../components/Turnstile.tsx";
import { useProtectedForm } from "../hooks/use-protected-form.ts";
import { authClient, callAuth, withTurnstile } from "../lib/auth.ts";
import { readForm } from "../lib/form.ts";

/** Asks for a reset link. The answer is the same whether the account exists or not. */
export function ForgotPasswordPage() {
  const { mutation, turnstile } = useProtectedForm(async (email: string, token) => {
    await callAuth(
      authClient.requestPasswordReset(
        { email, redirectTo: "/reset-password" },
        withTurnstile(token),
      ),
    );
  });

  return (
    <AuthLayout title={m.forgot_title()}>
      {mutation.isSuccess ? (
        <Alert>{m.forgot_done()}</Alert>
      ) : (
        <form className="space-y-4" onSubmit={(event) => mutation.mutate(readForm(event)("email"))}>
          <p className="text-sm text-muted-foreground">{m.forgot_body()}</p>
          <Field label={m.common_email()}>
            <Input name="email" type="email" autoComplete="email" required />
          </Field>
          <Turnstile {...turnstile} />
          <ErrorAlert error={mutation.error} />
          <Button type="submit" className="w-full" disabled={mutation.isPending}>
            {m.forgot_submit()}
          </Button>
        </form>
      )}
      <p className="mt-4 text-sm">
        <Link className="underline" to="/login">
          {m.auth_back_to_login()}
        </Link>
      </p>
    </AuthLayout>
  );
}
