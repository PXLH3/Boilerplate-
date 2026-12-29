import { features } from "@repo/config/features";
import type { Locale } from "@repo/config/site";
import { m } from "@repo/i18n/messages";
import { setLocale } from "@repo/i18n/runtime";
import { Alert } from "@repo/ui/alert";
import { Button } from "@repo/ui/button";
import { Card, CardTitle } from "@repo/ui/card";
import { Input } from "@repo/ui/input";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { DevicesCard, devicesKey } from "../components/DevicesCard.tsx";
import { ErrorAlert } from "../components/ErrorAlert.tsx";
import { Field } from "../components/Field.tsx";
import { LanguageSelect } from "../components/LanguageSelect.tsx";
import { Loaded, Page } from "../components/Page.tsx";
import { accountQuery, useAccount } from "../hooks/use-account.ts";
import { api, call } from "../lib/api.ts";
import { authClient, callAuth } from "../lib/auth.ts";
import { readForm } from "../lib/form.ts";

/** Profile, language, email, password, connected devices, data export and account deletion. */
export function SettingsPage() {
  const account = useAccount();
  return (
    <Page title={m.settings_title()}>
      <Loaded query={account}>
        {({ user }) => (
          <>
            <ProfileCard name={user.name} />
            <EmailCard email={user.email} />
            <PasswordCard />
            <DevicesCard />
            <ExportCard />
            <DeleteCard />
          </>
        )}
      </Loaded>
    </Page>
  );
}

/** Name and language. The language also applies to the emails and to Stripe Checkout. */
function ProfileCard({ name }: { name: string }) {
  const queryClient = useQueryClient();
  const save = useMutation({
    mutationFn: (newName: string) => callAuth(authClient.updateUser({ name: newName })),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: accountQuery.queryKey }),
  });
  const saveLocale = useMutation({
    mutationFn: async (locale: Locale) => {
      await callAuth(authClient.updateUser({ locale }));
      return locale;
    },
    // Reloads the page in the new language.
    onSuccess: (locale) => setLocale(locale),
  });
  return (
    <Card>
      <CardTitle>{m.settings_profile()}</CardTitle>
      <form className="space-y-4" onSubmit={(event) => save.mutate(readForm(event)("name"))}>
        <Field label={m.common_name()}>
          <Input name="name" defaultValue={name} maxLength={100} autoComplete="name" required />
        </Field>
        {save.isSuccess && <Alert>{m.common_saved()}</Alert>}
        <ErrorAlert error={save.error ?? saveLocale.error} />
        <Button type="submit" disabled={save.isPending}>
          {m.common_save()}
        </Button>
      </form>
      <div className="mt-6 flex items-center gap-3 text-sm font-medium">
        {m.language_label()}
        <LanguageSelect
          disabled={saveLocale.isPending}
          onSelect={(locale) => saveLocale.mutate(locale)}
        />
      </div>
    </Card>
  );
}

/** Changes the email address, once the new one is confirmed. */
function EmailCard({ email }: { email: string }) {
  const change = useMutation({
    mutationFn: (newEmail: string) =>
      callAuth(authClient.changeEmail({ newEmail, callbackURL: "/settings" })),
  });
  return (
    <Card>
      <CardTitle>{m.settings_email_title()}</CardTitle>
      <p className="mb-4 text-sm text-muted-foreground">{email}</p>
      <form className="space-y-4" onSubmit={(event) => change.mutate(readForm(event)("email"))}>
        <Field label={m.settings_email_new()}>
          <Input name="email" type="email" autoComplete="email" required />
        </Field>
        {change.isSuccess && <Alert>{m.settings_email_done()}</Alert>}
        <ErrorAlert error={change.error} />
        <Button type="submit" disabled={change.isPending}>
          {m.common_save()}
        </Button>
      </form>
    </Card>
  );
}

/** Changes the password and closes the other sessions. */
function PasswordCard() {
  const queryClient = useQueryClient();
  const change = useMutation({
    mutationFn: (values: { currentPassword: string; newPassword: string }) =>
      callAuth(authClient.changePassword({ ...values, revokeOtherSessions: true })),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: devicesKey }),
  });
  return (
    <Card>
      <CardTitle>{m.settings_password_title()}</CardTitle>
      <form
        className="space-y-4"
        onSubmit={(event) => {
          const read = readForm(event);
          change.mutate({ currentPassword: read("current"), newPassword: read("new") });
          event.currentTarget.reset();
        }}
      >
        <Field label={m.settings_password_current()}>
          <Input name="current" type="password" autoComplete="current-password" required />
        </Field>
        <Field label={m.reset_password_label()} hint={m.signup_password_hint()}>
          <Input
            name="new"
            type="password"
            autoComplete="new-password"
            minLength={8}
            maxLength={128}
            required
          />
        </Field>
        {change.isSuccess && <Alert>{m.common_saved()}</Alert>}
        <ErrorAlert error={change.error} />
        <Button type="submit" disabled={change.isPending}>
          {m.common_save()}
        </Button>
      </form>
    </Card>
  );
}

/** Downloads the personal data as a JSON file. */
function ExportCard() {
  const download = useMutation({
    mutationFn: () => call(api.account.export.$get()),
    onSuccess: (data) => {
      const url = URL.createObjectURL(
        new Blob([JSON.stringify(data, null, 2)], { type: "application/json" }),
      );
      const link = document.createElement("a");
      link.href = url;
      link.download = "account-export.json";
      link.click();
      URL.revokeObjectURL(url);
    },
  });
  return (
    <Card>
      <CardTitle>{m.settings_export_title()}</CardTitle>
      <p className="mb-4 text-sm text-muted-foreground">{m.settings_export_body()}</p>
      <ErrorAlert error={download.error} />
      <Button variant="outline" disabled={download.isPending} onClick={() => download.mutate()}>
        {m.settings_export_submit()}
      </Button>
    </Card>
  );
}

/** Deletes the account for good. The password confirms the choice. */
function DeleteCard() {
  const remove = useMutation({
    mutationFn: (password: string) => call(api.account.$delete({ json: { password } })),
    onSuccess: () => window.location.assign("/login"),
  });
  return (
    <Card className="border-destructive">
      <CardTitle>{m.settings_delete_title()}</CardTitle>
      <p className="mb-4 text-sm">{m.settings_delete_body()}</p>
      <form className="space-y-4" onSubmit={(event) => remove.mutate(readForm(event)("password"))}>
        <Field label={m.settings_password_current()}>
          {/* An account created with Google has no password. */}
          <Input
            name="password"
            type="password"
            autoComplete="current-password"
            required={!features.googleSignIn}
          />
        </Field>
        <ErrorAlert error={remove.error} />
        <Button type="submit" variant="destructive" disabled={remove.isPending}>
          {m.settings_delete_submit()}
        </Button>
      </form>
    </Card>
  );
}
