---

summary: Messages between a customer and the support team, with an email at each new one.
routes: /api/tickets, /api/admin/tickets
tables: ticket, ticket_message
code: apps/app/src/server/lib/tickets.ts, apps/app/src/server/routes/tickets.ts, apps/app/src/server/routes/admin/tickets.ts, apps/app/src/client/routes/support.tsx, apps/app/src/client/components/TicketThread.tsx, apps/app/src/client/admin/tickets.tsx
---

# Support tickets

A ticket is open or closed, nothing else. A new message of a customer emails the support address, and a reply emails the customer. Every member of an organization reads its tickets.

Only an admin closes or opens a ticket again. A customer cannot write in a closed one.

## Settings

- `supportEmail` in `site.ts`.

## Limits

- No priority, no attachment, and an email cannot be answered to write in the ticket.
