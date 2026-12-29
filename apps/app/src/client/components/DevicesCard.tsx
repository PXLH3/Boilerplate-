import { formatDate } from "@repo/i18n/format";
import { m } from "@repo/i18n/messages";
import { getLocale } from "@repo/i18n/runtime";
import { Button } from "@repo/ui/button";
import { Card, CardTitle } from "@repo/ui/card";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, call } from "../lib/api.ts";
import { getDeviceName } from "../lib/device.ts";
import { ErrorAlert } from "./ErrorAlert.tsx";
import { Loaded } from "./Page.tsx";

export const devicesKey = ["account", "sessions"];

/** Lists the devices where the user is signed in, and signs out the ones they choose. */
export function DevicesCard() {
  const queryClient = useQueryClient();
  const devices = useQuery({
    queryKey: devicesKey,
    queryFn: () => call(api.account.sessions.$get()),
  });
  const signOut = useMutation({
    mutationFn: (id: string) => call(api.account.sessions[":id"].$delete({ param: { id } })),
    // Also after a refusal: the device may have signed out meanwhile.
    onSettled: () => queryClient.invalidateQueries({ queryKey: devicesKey }),
  });
  return (
    <Card>
      <CardTitle>{m.settings_devices_title()}</CardTitle>
      <p className="mb-4 text-sm text-muted-foreground">{m.settings_devices_body()}</p>
      <ErrorAlert error={signOut.error} />
      <Loaded query={devices}>
        {(rows) => (
          <ul className="divide-y">
            {rows.map(({ id, userAgent, lastUsedAt, isCurrent, isSupport }) => {
              const name = isSupport
                ? m.settings_devices_support()
                : (getDeviceName(userAgent) ?? m.settings_devices_unknown());
              return (
                <li key={id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                  <div className="min-w-0">
                    <p className="font-medium">{name}</p>
                    <p className="text-sm text-muted-foreground">
                      {isCurrent
                        ? m.settings_devices_current()
                        : m.settings_devices_last({ date: formatDate(lastUsedAt, getLocale()) })}
                    </p>
                  </div>
                  {!isCurrent && (
                    <Button
                      variant="outline"
                      aria-label={m.settings_devices_sign_out_name({ name })}
                      disabled={signOut.isPending}
                      onClick={() => signOut.mutate(id)}
                    >
                      {m.settings_devices_sign_out()}
                    </Button>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </Loaded>
    </Card>
  );
}
