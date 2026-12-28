import { m } from "@repo/i18n/messages";
import { getLocale } from "@repo/i18n/runtime";
import { Button } from "@repo/ui/button";
import { Input, Select } from "@repo/ui/input";
import { useState } from "react";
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
import { getSiteUrl } from "../lib/site-url.ts";

/** Signup. The account keeps the language of the page, and works once the email is confirmed. */
export function SignupPage() {
  const [params] = useSearchParams();
  const redirect = getSafeRedirect(params.get("redirect"), window.location.origin);
  const [accountType, setAccountType] = useState<"individual" | "company">("individual");
  const { mutation, turnstile } = useProtectedForm(
    async (
      values: {
        name: string;
        email: string;
        password: string;
        accountType: "individual" | "company";
        companyName?: string;
      },
      token,
    ) => {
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
            accountType,
            ...(accountType === "company" && { companyName: read("companyName") }),
          });
        }}
      >
        <Field label={m.signup_account_type()}>
          <Select
            value={accountType}
            onChange={(event) =>
              setAccountType(event.target.value === "company" ? "company" : "individual")
            }
          >
            <option value="individual">{m.account_individual()}</option>
            <option value="company">{m.account_company()}</option>
          </Select>
        </Field>
        {accountType === "company" && (
          <Field label={m.signup_company_name()}>
            <Input name="companyName" autoComplete="organization" maxLength={200} required />
          </Field>
        )}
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
        <label className="flex items-start gap-2 text-sm">
          <input type="checkbox" required className="mt-1" />
          <span>
            {m.signup_terms()}{" "}
            <a
              className="underline"
              href={getSiteUrl("/legal/terms")}
              target="_blank"
              rel="noreferrer"
            >
              {m.signup_terms_read()}
            </a>
          </span>
        </label>
        <Turnstile {...turnstile} />
        <ErrorAlert error={mutation.error} />
        <Button type="submit" className="w-full" disabled={mutation.isPending}>
          {m.signup_submit()}
        </Button>
      </form>
      <GoogleButton redirect={redirect} />
      <p className="mt-4 text-sm">
        {m.signup_has_account()}{" "}
        <Link className="underline" to={`/login?redirect=${encodeURIComponent(redirect)}`}>
          {m.login_submit()}
        </Link>
      </p>
    </AuthLayout>
  );
}
