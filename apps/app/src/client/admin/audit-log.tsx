import { formatDateTime } from "@repo/i18n/format";
import { m } from "@repo/i18n/messages";
import { getLocale } from "@repo/i18n/runtime";
import { Button } from "@repo/ui/button";
import { Table, Td, Th } from "@repo/ui/table";
import { useInfiniteQuery } from "@tanstack/react-query";
import type { InferResponseType } from "hono/client";
import { ErrorAlert } from "../components/ErrorAlert.tsx";
import { Page } from "../components/Page.tsx";
import { api, call } from "../lib/api.ts";

type AuditAction = InferResponseType<
  (typeof api.admin)["audit-log"]["$get"],
  200
>[number]["action"];

/** Translated name of each action. An action added on the server does not compile until it is here. */
const actionNames: Record<AuditAction, () => string> = {
  "user.ban": m.audit_user_ban,
  "user.unban": m.audit_user_unban,
  "user.revoke_sessions": m.audit_user_revoke_sessions,
  "user.impersonate": m.audit_user_impersonate,
  "user.stop_impersonating": m.audit_user_stop_impersonating,
  "free_access.grant": m.audit_free_access_grant,
  "free_access.revoke": m.audit_free_access_revoke,
  "ticket.reply": m.audit_ticket_reply,
  "ticket.close": m.audit_ticket_close,
  "ticket.reopen": m.audit_ticket_reopen,
  "webhook.retry": m.audit_webhook_retry,
  "admin.sign_in": m.audit_admin_sign_in,
  "experiment.start": m.audit_experiment_start,
  "experiment.stop": m.audit_experiment_stop,
  "order.refund": m.audit_order_refund,
  "order.ship": m.audit_order_ship,
};

/** Number of rows in a full page of the API. A shorter page is the last one. */
const pageSize = 50;

/** Who did what, on whom and when. Read only. */
export function AuditLogPage() {
  const log = useInfiniteQuery({
    queryKey: ["admin", "audit-log"],
    queryFn: ({ pageParam }) =>
      call(api.admin["audit-log"].$get({ query: { before: pageParam || undefined } })),
    initialPageParam: "",
    getNextPageParam: (page) => (page.length < pageSize ? undefined : page.at(-1)?.createdAt),
  });
  const entries = log.data?.pages.flat();
  return (
    <Page title={m.admin_nav_audit_log()}>
      <ErrorAlert error={log.error} />
      {log.isPending && <p className="text-muted-foreground">{m.common_loading()}</p>}
      {entries?.length === 0 && <p>{m.audit_empty()}</p>}
      {entries && entries.length > 0 && (
        <Table>
          <thead>
            <tr>
              <Th>{m.common_date()}</Th>
              <Th>{m.audit_actor()}</Th>
              <Th>{m.audit_action()}</Th>
              <Th>{m.audit_target()}</Th>
              <Th>{m.audit_details()}</Th>
            </tr>
          </thead>
          <tbody>
            {entries.map((entry) => (
              <tr key={entry.id}>
                <Td label={m.common_date()}>{formatDateTime(entry.createdAt, getLocale())}</Td>
                <Td label={m.audit_actor()}>
                  {entry.actorEmail ?? m.admin_ticket_deleted_customer()}
                </Td>
                <Td label={m.audit_action()}>{actionNames[entry.action]()}</Td>
                <Td label={m.audit_target()} className="break-all">
                  {entry.targetId}
                </Td>
                <Td label={m.audit_details()}>
                  {entry.details && Object.values(entry.details).join(" · ")}
                </Td>
              </tr>
            ))}
          </tbody>
        </Table>
      )}
      {log.hasNextPage && (
        <Button
          variant="outline"
          disabled={log.isFetchingNextPage}
          onClick={() => log.fetchNextPage()}
        >
          {m.common_more()}
        </Button>
      )}
    </Page>
  );
}
