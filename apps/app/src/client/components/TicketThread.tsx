import { formatDateTime } from "@repo/i18n/format";
import { m } from "@repo/i18n/messages";
import { getLocale } from "@repo/i18n/runtime";
import { Badge } from "@repo/ui/badge";
import { Button } from "@repo/ui/button";
import { Textarea } from "@repo/ui/input";
import { cn } from "@repo/ui/utils";
import { type FormEvent, useState } from "react";
import { ErrorAlert } from "./ErrorAlert.tsx";
import { Field } from "./Field.tsx";

/** Translated status of a ticket. */
export function TicketStatusBadge({ status }: { status: "open" | "closed" }) {
  return <Badge>{status === "open" ? m.ticket_status_open() : m.ticket_status_closed()}</Badge>;
}

interface TicketThreadProps {
  ticket: {
    status: "open" | "closed";
    messages: { id: string; fromSupport: boolean; body: string; createdAt: string }[];
  };
  /** Sends a message. The text stays in the field when it fails. */
  onSend: (body: string) => Promise<unknown>;
}

/** Messages of a ticket and the answer field, for the customer and for the support team. */
export function TicketThread({ ticket, onSend }: TicketThreadProps) {
  const [body, setBody] = useState("");
  const [error, setError] = useState<unknown>(null);
  const [isSending, setIsSending] = useState(false);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setIsSending(true);
    setError(null);
    try {
      await onSend(body);
      setBody("");
    } catch (cause) {
      setError(cause);
    } finally {
      setIsSending(false);
    }
  };

  return (
    <div className="space-y-4">
      <ul className="space-y-3">
        {ticket.messages.map((message) => (
          <li
            key={message.id}
            className={cn("rounded-lg border p-4 text-sm", message.fromSupport && "bg-muted")}
          >
            <p className="mb-2 text-muted-foreground">
              {message.fromSupport ? m.support_team() : m.support_you()} ·{" "}
              {formatDateTime(message.createdAt, getLocale())}
            </p>
            <p className="whitespace-pre-wrap break-words">{message.body}</p>
          </li>
        ))}
      </ul>
      {ticket.status === "closed" ? (
        <p className="text-sm text-muted-foreground">{m.support_closed_note()}</p>
      ) : (
        <form onSubmit={submit} className="space-y-3">
          <Field label={m.support_message()}>
            <Textarea
              value={body}
              onChange={(event) => setBody(event.target.value)}
              maxLength={5000}
              required
            />
          </Field>
          <ErrorAlert error={error} />
          <Button type="submit" disabled={isSending}>
            {m.common_send()}
          </Button>
        </form>
      )}
    </div>
  );
}
