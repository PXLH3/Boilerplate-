import { formatDateTime } from "@repo/i18n/format";
import { m } from "@repo/i18n/messages";
import { getLocale } from "@repo/i18n/runtime";
import { Button, buttonVariants } from "@repo/ui/button";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useSearchParams } from "react-router";
import { ErrorAlert } from "../components/ErrorAlert.tsx";
import { Loaded, Page } from "../components/Page.tsx";
import { TicketStatusBadge, TicketThread } from "../components/TicketThread.tsx";
import { api, call } from "../lib/api.ts";

type Status = "open" | "closed";

/** Tickets of all customers. `?id=` opens one, which is the link sent to the support address. */
export function TicketsPage() {
  const [params] = useSearchParams();
  const id = params.get("id");
  const status = params.get("status") === "closed" ? "closed" : "open";
  return (
    <Page title={m.admin_nav_tickets()}>
      {id ? <TicketDetail key={id} id={id} /> : <TicketList status={status} />}
    </Page>
  );
}

/** Link to the customer of a ticket, or a note once the account is deleted. */
function CustomerLink({ customer }: { customer: { id: string; email: string } | null }) {
  if (!customer) return <>{m.admin_ticket_deleted_customer()}</>;
  return (
    <Link className="underline" to={`/admin/customers/${customer.id}`}>
      {customer.email}
    </Link>
  );
}

/** Open or closed tickets, latest activity first. */
function TicketList({ status }: { status: Status }) {
  const tickets = useQuery({
    queryKey: ["admin", "tickets", status],
    queryFn: () => call(api.admin.tickets.$get({ query: { status } })),
  });
  const tabs: { value: Status; label: string }[] = [
    { value: "open", label: m.ticket_status_open() },
    { value: "closed", label: m.ticket_status_closed() },
  ];
  return (
    <>
      <div className="flex gap-2">
        {tabs.map(({ value, label }) => (
          <Link
            key={value}
            to={`/admin/tickets?status=${value}`}
            aria-current={value === status ? "page" : undefined}
            className={buttonVariants({
              variant: value === status ? "default" : "outline",
              size: "sm",
            })}
          >
            {label}
          </Link>
        ))}
      </div>
      <Loaded query={tickets}>
        {(rows) =>
          rows.length === 0 ? (
            <p className="text-muted-foreground">{m.admin_tickets_empty()}</p>
          ) : (
            <ul className="divide-y rounded-lg border text-sm">
              {rows.map((ticket) => (
                <li
                  key={ticket.id}
                  className="flex flex-wrap items-center justify-between gap-2 p-4"
                >
                  <Link className="font-medium underline" to={`/admin/tickets?id=${ticket.id}`}>
                    {ticket.subject}
                  </Link>
                  <span className="text-muted-foreground">
                    <CustomerLink customer={ticket.customer} /> ·{" "}
                    {formatDateTime(ticket.updatedAt, getLocale())}
                  </span>
                </li>
              ))}
            </ul>
          )
        }
      </Loaded>
    </>
  );
}

/** One ticket: read, reply, close or reopen. */
function TicketDetail({ id }: { id: string }) {
  const queryClient = useQueryClient();
  const ticketApi = api.admin.tickets[":id"];
  const refresh = () => queryClient.invalidateQueries({ queryKey: ["admin"] });
  const ticket = useQuery({
    queryKey: ["admin", "ticket", id],
    queryFn: () => call(ticketApi.$get({ param: { id } })),
  });
  const setStatus = useMutation({
    mutationFn: (status: Status) => call(ticketApi.$patch({ param: { id }, json: { status } })),
    onSuccess: refresh,
  });
  const reply = async (body: string) => {
    await call(ticketApi.messages.$post({ param: { id }, json: { body } }));
    await refresh();
  };
  return (
    <div className="space-y-4">
      <Link className="text-sm underline" to="/admin/tickets">
        {m.admin_tickets_back()}
      </Link>
      <Loaded query={ticket}>
        {(data) => (
          <>
            <div className="flex flex-wrap items-center gap-3">
              <h2 className="text-lg font-semibold">{data.subject}</h2>
              <TicketStatusBadge status={data.status} />
              <CustomerLink customer={data.customer} />
              <Button
                variant="outline"
                size="sm"
                disabled={setStatus.isPending}
                onClick={() => setStatus.mutate(data.status === "open" ? "closed" : "open")}
              >
                {data.status === "open" ? m.admin_ticket_close() : m.admin_ticket_reopen()}
              </Button>
            </div>
            <ErrorAlert error={setStatus.error} />
            <TicketThread ticket={data} onSend={reply} />
          </>
        )}
      </Loaded>
    </div>
  );
}
