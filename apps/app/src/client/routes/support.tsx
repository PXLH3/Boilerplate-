import { formatDate } from "@repo/i18n/format";
import { m } from "@repo/i18n/messages";
import { getLocale } from "@repo/i18n/runtime";
import { Button } from "@repo/ui/button";
import { Card, CardTitle } from "@repo/ui/card";
import { Input, Textarea } from "@repo/ui/input";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useSearchParams } from "react-router";
import { ErrorAlert } from "../components/ErrorAlert.tsx";
import { Field } from "../components/Field.tsx";
import { Loaded, Page } from "../components/Page.tsx";
import { TicketStatusBadge, TicketThread } from "../components/TicketThread.tsx";
import { api, call } from "../lib/api.ts";
import { readForm } from "../lib/form.ts";

/** Support requests of the customer. `?id=` opens one, which is the link sent by email. */
export function SupportPage() {
  const [params] = useSearchParams();
  const id = params.get("id");
  return (
    <Page title={m.support_title()}>
      {id ? (
        <TicketDetail key={id} id={id} />
      ) : (
        <>
          <NewTicket />
          <TicketList />
        </>
      )}
    </Page>
  );
}

/** Form that opens a ticket, then shows it. */
function NewTicket() {
  const [, setParams] = useSearchParams();
  const create = useMutation({
    mutationFn: (json: { subject: string; body: string }) => call(api.tickets.$post({ json })),
    onSuccess: ({ id }) => setParams({ id }),
  });
  return (
    <Card>
      <CardTitle>{m.support_new()}</CardTitle>
      <form
        className="space-y-4"
        onSubmit={(event) => {
          const read = readForm(event);
          create.mutate({ subject: read("subject"), body: read("body") });
        }}
      >
        <Field label={m.support_subject()}>
          <Input name="subject" maxLength={150} required />
        </Field>
        <Field label={m.support_message()}>
          <Textarea name="body" maxLength={5000} required />
        </Field>
        <ErrorAlert error={create.error} />
        <Button type="submit" disabled={create.isPending}>
          {m.common_send()}
        </Button>
      </form>
    </Card>
  );
}

/** Tickets of the organization, latest activity first. */
function TicketList() {
  const tickets = useQuery({ queryKey: ["tickets"], queryFn: () => call(api.tickets.$get()) });
  return (
    <Loaded query={tickets}>
      {(rows) =>
        rows.length === 0 ? (
          <p className="text-sm text-muted-foreground">{m.support_empty()}</p>
        ) : (
          <ul className="divide-y rounded-lg border">
            {rows.map((ticket) => (
              <li key={ticket.id}>
                <Link
                  to={`/support?id=${ticket.id}`}
                  className="flex flex-wrap items-center justify-between gap-2 p-4 text-sm hover:bg-muted"
                >
                  <span className="font-medium">{ticket.subject}</span>
                  <span className="flex items-center gap-3 text-muted-foreground">
                    {formatDate(ticket.updatedAt, getLocale())}
                    <TicketStatusBadge status={ticket.status} />
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )
      }
    </Loaded>
  );
}

/** One ticket with its messages. */
function TicketDetail({ id }: { id: string }) {
  const queryClient = useQueryClient();
  const ticket = useQuery({
    queryKey: ["tickets", id],
    queryFn: () => call(api.tickets[":id"].$get({ param: { id } })),
  });
  const send = async (body: string) => {
    await call(api.tickets[":id"].messages.$post({ param: { id }, json: { body } }));
    await queryClient.invalidateQueries({ queryKey: ["tickets"] });
  };
  return (
    <div className="space-y-4">
      <Link className="text-sm underline" to="/support">
        {m.support_back()}
      </Link>
      <Loaded query={ticket}>
        {(data) => (
          <>
            <div className="flex items-center gap-3">
              <h2 className="text-lg font-semibold">{data.subject}</h2>
              <TicketStatusBadge status={data.status} />
            </div>
            <TicketThread ticket={data} onSend={send} />
          </>
        )}
      </Loaded>
    </div>
  );
}
