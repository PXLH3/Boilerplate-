import { formatBytes, formatDate, formatDateTime } from "@repo/i18n/format";
import { m } from "@repo/i18n/messages";
import { getLocale } from "@repo/i18n/runtime";
import { Card, CardTitle } from "@repo/ui/card";
import { Table, Td, Th } from "@repo/ui/table";
import { useQuery } from "@tanstack/react-query";
import { Loaded, Page } from "../components/Page.tsx";
import { api, call } from "../lib/api.ts";

/** Health of the service and its latest errors. */
export function SystemPage() {
  const locale = getLocale();
  const system = useQuery({
    queryKey: ["admin", "system"],
    queryFn: () => call(api.admin.system.$get()),
  });
  return (
    <Page title={m.admin_nav_system()}>
      <Loaded query={system}>
        {(data) => (
          <>
            <dl className="grid grid-cols-2 gap-4 md:grid-cols-3">
              {[
                { label: m.system_database(), value: `${data.databaseMs} ms` },
                { label: m.system_users(), value: data.users.toLocaleString(locale) },
                {
                  label: m.system_files(),
                  value: `${data.files} · ${formatBytes(data.storedBytes, locale)}`,
                },
                { label: m.system_emails(), value: data.emails24h.toLocaleString(locale) },
                { label: m.system_errors(), value: data.errors24h.toLocaleString(locale) },
                { label: m.system_webhooks(), value: data.failedWebhooks.toLocaleString(locale) },
                {
                  label: m.system_backup(),
                  value: data.backup
                    ? `${formatDate(data.backup.finishedAt, locale)} · ${formatBytes(data.backup.bytes, locale)}`
                    : m.system_no_backup(),
                },
              ].map(({ label, value }) => (
                <div key={label} className="rounded-lg border p-4">
                  <dt className="text-sm text-muted-foreground">{label}</dt>
                  <dd className="mt-1 text-xl font-semibold tabular-nums">{value}</dd>
                </div>
              ))}
            </dl>
            <p className="text-sm text-muted-foreground">
              {m.system_load_note()}{" "}
              <a
                className="underline"
                href="https://dash.cloudflare.com/?to=/:account/workers-and-pages"
                target="_blank"
                rel="noreferrer"
              >
                {m.admin_performance_link()}
              </a>
            </p>
            <Card>
              <CardTitle>{m.system_latest_errors()}</CardTitle>
              {data.errors.length === 0 ? (
                <p className="text-sm text-muted-foreground">{m.system_no_error()}</p>
              ) : (
                <Table>
                  <thead>
                    <tr>
                      <Th>{m.common_date()}</Th>
                      <Th>{m.system_route()}</Th>
                      <Th>{m.webhooks_error()}</Th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.errors.map((error) => (
                      <tr key={error.id}>
                        <Td label={m.common_date()}>{formatDateTime(error.createdAt, locale)}</Td>
                        <Td label={m.system_route()} className="break-all">
                          {error.method} {error.route}
                        </Td>
                        <Td label={m.webhooks_error()}>{error.name}</Td>
                      </tr>
                    ))}
                  </tbody>
                </Table>
              )}
            </Card>
          </>
        )}
      </Loaded>
    </Page>
  );
}
