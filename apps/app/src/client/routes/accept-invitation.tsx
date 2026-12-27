import { m } from "@repo/i18n/messages";
import { Alert } from "@repo/ui/alert";
import { Button } from "@repo/ui/button";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useSearchParams } from "react-router";
import { ErrorAlert } from "../components/ErrorAlert.tsx";
import { Page } from "../components/Page.tsx";
import { authClient, callAuth } from "../lib/auth.ts";

/** Lets the guest accept or decline an invitation. Private page: sign-in comes back here. */
export function AcceptInvitationPage() {
  const [params] = useSearchParams();
  const invitationId = params.get("id") ?? "";
  const invitation = useQuery({
    queryKey: ["invitation", invitationId],
    queryFn: () => callAuth(authClient.organization.getInvitation({ query: { id: invitationId } })),
    retry: false,
  });
  const answer = useMutation({
    mutationFn: async (accept: boolean) => {
      if (accept) await callAuth(authClient.organization.acceptInvitation({ invitationId }));
      else await callAuth(authClient.organization.rejectInvitation({ invitationId }));
    },
    // A full load, because accepting changes the active organization.
    onSuccess: () => window.location.assign("/"),
  });

  return (
    <Page title={m.invitation_title()}>
      {invitation.isPending && <p className="text-muted-foreground">{m.common_loading()}</p>}
      {invitation.isError && <Alert variant="destructive">{m.invitation_missing()}</Alert>}
      {invitation.data && (
        <div className="space-y-4">
          <p>{m.invitation_body({ organization: invitation.data.organizationName })}</p>
          <ErrorAlert error={answer.error} />
          <div className="flex gap-2">
            <Button disabled={answer.isPending} onClick={() => answer.mutate(true)}>
              {m.invitation_accept()}
            </Button>
            <Button
              variant="outline"
              disabled={answer.isPending}
              onClick={() => answer.mutate(false)}
            >
              {m.invitation_decline()}
            </Button>
          </div>
        </div>
      )}
    </Page>
  );
}
