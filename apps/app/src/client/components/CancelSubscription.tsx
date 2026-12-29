import type { PaidPlanId } from "@repo/config/plans";
import { formatDate } from "@repo/i18n/format";
import { m } from "@repo/i18n/messages";
import { planNames } from "@repo/i18n/names";
import { getLocale } from "@repo/i18n/runtime";
import { Button } from "@repo/ui/button";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { api, call } from "../lib/api.ts";
import { ErrorAlert } from "./ErrorAlert.tsx";

interface Props {
  planId: PaidPlanId;
  endsAt: string;
  /** Address that receives the confirmation. */
  email: string;
}

/** Cancels a subscription in two clicks: what will happen, then the confirmation. */
export function CancelSubscription({ planId, endsAt, email }: Props) {
  const queryClient = useQueryClient();
  const [isOpen, setIsOpen] = useState(false);
  const cancel = useMutation({
    mutationFn: () => call(api.billing.cancel.$post()),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["billing"] }),
  });
  if (!isOpen) {
    return (
      <Button variant="outline" onClick={() => setIsOpen(true)}>
        {m.cancel_open()}
      </Button>
    );
  }
  return (
    <div className="w-full space-y-4 rounded-md border p-4 text-sm">
      <p>
        {m.cancel_summary({
          plan: planNames[planId](),
          date: formatDate(endsAt, getLocale()),
          email,
        })}
      </p>
      <ErrorAlert error={cancel.error} />
      <div className="flex flex-wrap gap-2">
        <Button disabled={cancel.isPending} onClick={() => cancel.mutate()}>
          {m.cancel_confirm()}
        </Button>
        <Button variant="ghost" disabled={cancel.isPending} onClick={() => setIsOpen(false)}>
          {m.cancel_keep()}
        </Button>
      </div>
    </div>
  );
}
