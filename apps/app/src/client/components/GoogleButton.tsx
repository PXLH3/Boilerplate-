import { features } from "@repo/config/features";
import { m } from "@repo/i18n/messages";
import { getLocale } from "@repo/i18n/runtime";
import { Button } from "@repo/ui/button";
import { useMutation } from "@tanstack/react-query";
import { authClient, callAuth } from "../lib/auth.ts";
import { ErrorAlert } from "./ErrorAlert.tsx";

/** Sign-in with Google, shown when the feature is on. */
export function GoogleButton({ redirect }: { redirect: string }) {
  const signIn = useMutation({
    mutationFn: () =>
      callAuth(
        authClient.signIn.social({
          provider: "google",
          callbackURL: redirect,
          additionalData: { locale: getLocale() },
        }),
      ),
  });
  if (!features.googleSignIn) return null;
  return (
    <div className="mt-4 space-y-2">
      <ErrorAlert error={signIn.error} />
      <Button
        variant="outline"
        className="w-full"
        disabled={signIn.isPending}
        onClick={() => signIn.mutate()}
      >
        {m.login_google()}
      </Button>
      <p className="text-xs text-muted-foreground">{m.login_google_terms()}</p>
    </div>
  );
}
