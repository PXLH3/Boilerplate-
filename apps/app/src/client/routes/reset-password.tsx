import { m } from "@repo/i18n/messages";
import { Alert } from "@repo/ui/alert";
import { Button } from "@repo/ui/button";
import { Input } from "@repo/ui/input";
import { useMutation } from "@tanstack/react-query";
import { Link, useSearchParams } from "react-router";
import { AuthLayout } from "../components/AuthLayout.tsx";
import { ErrorAlert } from "../components/ErrorAlert.tsx";
import { Field } from "../components/Field.tsx";
import { authClient, callAuth } from "../lib/auth.ts";
import { readForm } from "../lib/form.ts";

/** Saves a new password with the token of the email. It closes every open session. */
export function ResetPasswordPage() {
  const [params] = useSearchParams();
  const token = params.get("token");
  const reset = useMutation({
    mutationFn: (newPassword: string) =>
      callAuth(authClient.resetPassword({ newPassword, token: token ?? "" })),
  });

  return (
    <AuthLayout title={m.reset_title()}>
      {!token && <Alert variant="destructive">{m.reset_invalid()}</Alert>}
      {reset.isSuccess && <Alert>{m.reset_done()}</Alert>}
      {token && !reset.isSuccess && (
        <form className="space-y-4" onSubmit={(event) => reset.mutate(readForm(event)("password"))}>
          <Field label={m.reset_password_label()} hint={m.signup_password_hint()}>
            <Input
              name="password"
              type="password"
              autoComplete="new-password"
              minLength={8}
              maxLength={128}
              required
            />
          </Field>
          <ErrorAlert error={reset.error} />
          <Button type="submit" className="w-full" disabled={reset.isPending}>
            {m.reset_submit()}
          </Button>
        </form>
      )}
      <p className="mt-4 text-sm">
        <Link className="underline" to={token ? "/login" : "/forgot-password"}>
          {token ? m.auth_back_to_login() : m.forgot_title()}
        </Link>
      </p>
    </AuthLayout>
  );
}
