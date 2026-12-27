import { m } from "@repo/i18n/messages";
import { Button } from "@repo/ui/button";
import { useMutation } from "@tanstack/react-query";
import { api, call } from "../lib/api.ts";
import { ErrorAlert } from "./ErrorAlert.tsx";

/** Reminds an admin, on every page, that they are signed in as a customer. */
export function ImpersonationBanner({ email }: { email: string }) {
  const stop = useMutation({
    mutationFn: () => call(api.account["stop-impersonating"].$post()),
    // A full load drops everything that was read as the customer.
    onSuccess: () => window.location.assign("/admin/customers"),
  });
  return (
    <div className="flex flex-wrap items-center justify-center gap-3 bg-destructive px-4 py-2 text-sm text-destructive-foreground">
      <span>{m.impersonation_banner({ email })}</span>
      <Button variant="outline" size="sm" className="text-foreground" onClick={() => stop.mutate()}>
        {m.impersonation_stop()}
      </Button>
      <ErrorAlert error={stop.error} />
    </div>
  );
}
