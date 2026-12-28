import { m } from "@repo/i18n/messages";
import { Button } from "@repo/ui/button";
import { useQuery } from "@tanstack/react-query";
import { Loaded, Page } from "../components/Page.tsx";
import { api, call } from "../lib/api.ts";

/** A cell of a CSV file. A leading sign would be run as a formula by a spreadsheet. */
const cell = (value: string) =>
  `"${(/^[=+\-@]/.test(value) ? `'${value}` : value).replaceAll('"', '""')}"`;

/** Confirmed addresses of the newsletter, to import into a mailing tool. */
export function NewsletterPage() {
  const subscribers = useQuery({
    queryKey: ["admin", "subscribers"],
    queryFn: () => call(api.admin.subscribers.$get()),
  });
  return (
    <Page title={m.admin_nav_newsletter()}>
      <Loaded query={subscribers}>
        {(rows) => {
          const csv = [
            "email,locale,confirmed_at",
            ...rows.map((row) => [row.email, row.locale, row.confirmedAt].map(cell).join(",")),
          ].join("\n");
          return (
            <>
              <p>{m.subscribers_count({ count: String(rows.length) })}</p>
              <p className="text-sm text-muted-foreground">{m.subscribers_note()}</p>
              {rows.length > 0 && (
                <a
                  download="newsletter.csv"
                  href={`data:text/csv;charset=utf-8,${encodeURIComponent(csv)}`}
                >
                  <Button variant="outline">{m.subscribers_export()}</Button>
                </a>
              )}
            </>
          );
        }}
      </Loaded>
    </Page>
  );
}
