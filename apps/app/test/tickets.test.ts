import { site } from "@repo/config/site";
import { describe, expect, it } from "vitest";
import { createUser, readEmails, readError } from "./helpers.ts";

const newTicket = { subject: "Help <b>me</b>", body: "It is broken" };

describe("tickets", () => {
  it("goes from the customer to the support team and back, with an email each time", async () => {
    const customer = await createUser({ locale: "fr" });
    const admin = await createUser({ admin: true });
    const { id } = await customer.browser.ok<{ id: string }>("POST", "/api/tickets", newTicket);

    const received = (await readEmails(site.supportEmail)).find(({ text }) => text.includes(id));
    expect(received?.subject).toContain(newTicket.subject);
    expect(received?.text).toContain(newTicket.body);

    await admin.browser.ok("POST", `/api/admin/tickets/${id}/messages`, { body: "<i>Fixed</i>" });
    const reply = (await readEmails(customer.email)).at(-1);
    expect(reply?.subject).toContain("Réponse à votre demande");
    expect(reply?.html).toContain("&lt;i&gt;Fixed&lt;/i&gt;");

    const ticket = await customer.browser.ok<{ messages: unknown[] }>("GET", `/api/tickets/${id}`);
    expect(ticket.messages).toMatchObject([
      { fromSupport: false, body: newTicket.body },
      { fromSupport: true, body: "<i>Fixed</i>" },
    ]);
  });

  it("refuses new messages once closed, until it is reopened", async () => {
    const customer = await createUser();
    const admin = await createUser({ admin: true });
    const { id } = await customer.browser.ok<{ id: string }>("POST", "/api/tickets", newTicket);
    const write = () =>
      customer.browser.send("POST", `/api/tickets/${id}/messages`, { body: { body: "Hello?" } });

    await admin.browser.ok("PATCH", `/api/admin/tickets/${id}`, { status: "closed" });
    expect(await readError(await write())).toEqual({ status: 409, code: "ticket.closed" });
    await admin.browser.ok("PATCH", `/api/admin/tickets/${id}`, { status: "open" });
    expect((await write()).status).toBe(201);
  });

  it("hides the tickets of another organization", async () => {
    const customer = await createUser();
    const stranger = await createUser();
    const { id } = await customer.browser.ok<{ id: string }>("POST", "/api/tickets", newTicket);
    expect((await stranger.browser.send("GET", `/api/tickets/${id}`)).status).toBe(404);
    expect(
      (await stranger.browser.send("POST", `/api/tickets/${id}/messages`, { body: { body: "x" } }))
        .status,
    ).toBe(404);
    expect(await stranger.browser.ok("GET", "/api/tickets")).toEqual([]);
  });

  it("refuses an empty message", async () => {
    const { browser } = await createUser();
    const response = await browser.send("POST", "/api/tickets", {
      body: { subject: "x", body: " " },
    });
    expect(await readError(response)).toEqual({ status: 400, code: "request.invalid" });
  });
});
