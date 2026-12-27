import { formatDateTime } from "@repo/i18n/format";
import { m } from "@repo/i18n/messages";
import { getLocale } from "@repo/i18n/runtime";
import { Badge } from "@repo/ui/badge";
import { Table, Td, Th } from "@repo/ui/table";
import { useQuery } from "@tanstack/react-query";
import { Loaded, Page } from "../components/Page.tsx";
import { api, call } from "../lib/api.ts";

const statusNames = { sent: m.emails_sent, stored: m.emails_stored, failed: m.emails_failed };

/** Latest emails of the app, to check that they leave. Their content is not kept here. */
export function EmailsPage() {
  const emails = useQuery({
    queryKey: ["admin", "emails"],
    queryFn: () => call(api.admin.emails.$get()),
  });
  return (
    <Page title={m.admin_nav_emails()}>
      <Loaded query={emails}>
        {(rows) =>
          rows.length === 0 ? (
            <p className="text-muted-foreground">{m.emails_empty()}</p>
          ) : (
            <Table>
              <thead>
                <tr>
                  <Th>{m.common_date()}</Th>
                  <Th>{m.emails_recipient()}</Th>
                  <Th>{m.emails_subject()}</Th>
                  <Th>{m.common_status()}</Th>
                </tr>
              </thead>
              <tbody>
                {rows.map((email) => (
                  <tr key={email.id}>
                    <Td label={m.common_date()}>{formatDateTime(email.createdAt, getLocale())}</Td>
                    <Td label={m.emails_recipient()} className="break-all">
                      {email.recipient}
                    </Td>
                    <Td label={m.emails_subject()}>{email.subject}</Td>
                    <Td label={m.common_status()}>
                      <Badge>{statusNames[email.status]()}</Badge>
                    </Td>
                  </tr>
                ))}
              </tbody>
            </Table>
          )
        }
      </Loaded>
    </Page>
  );
}
