import { env } from "cloudflare:workers";
import { activationAction } from "@repo/config/activation";
import { features } from "@repo/config/features";
import { getPlan } from "@repo/config/plans";
import { activation, file } from "@repo/db/schema";
import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { createUser, db, join, readError, upload } from "./helpers.ts";

const uploadId = async (response: Response) => ((await response.json()) as { id: string }).id;

describe("files", () => {
  it("stores, lists, downloads as an attachment and deletes a file", async () => {
    const { browser, organizationId } = await createUser();
    const id = await uploadId(await upload(browser, "hello", "été (1).txt"));

    const list = await browser.ok<{ files: unknown[]; usedBytes: number }>("GET", "/api/files");
    expect(list.usedBytes).toBe(5);
    expect(list.files).toMatchObject([{ id, name: "été (1).txt", size: 5, canDelete: true }]);

    const download = await browser.send("GET", `/api/files/${id}/content`);
    expect(await download.text()).toBe("hello");
    expect(download.headers.get("content-disposition")).toBe(
      "attachment; filename*=UTF-8''%C3%A9t%C3%A9%20%281%29.txt",
    );
    expect(download.headers.get("x-content-type-options")).toBe("nosniff");

    await browser.ok("DELETE", `/api/files/${id}`);
    expect(await env.FILES.head(`${organizationId}/${id}`)).toBeNull();
    expect((await browser.send("GET", `/api/files/${id}/content`)).status).toBe(404);
  });

  it("hides the files of another organization", async () => {
    const owner = await createUser();
    const stranger = await createUser();
    const id = await uploadId(await upload(owner.browser));
    const missing = { status: 404, code: "not_found" };
    expect(await readError(await stranger.browser.send("GET", `/api/files/${id}/content`))).toEqual(
      missing,
    );
    expect(await readError(await stranger.browser.send("DELETE", `/api/files/${id}`))).toEqual(
      missing,
    );
    expect((await stranger.browser.ok<{ files: unknown[] }>("GET", "/api/files")).files).toEqual(
      [],
    );
    expect((await owner.browser.send("GET", `/api/files/${id}/content`)).status).toBe(200);
  });

  it.runIf(features.teams)("lets only the author or a manager delete a file", async () => {
    const owner = await createUser();
    const guest = await createUser();
    const ownerFile = await uploadId(await upload(owner.browser));
    await join(owner, guest);
    const guestFile = await uploadId(await upload(guest.browser));
    expect((await guest.browser.send("DELETE", `/api/files/${ownerFile}`)).status).toBe(403);
    expect((await owner.browser.send("DELETE", `/api/files/${guestFile}`)).status).toBe(200);
  });

  it("refuses a file over 10 MB and a file over the storage of the plan", async () => {
    const { browser, organizationId } = await createUser();
    const tooLarge = await upload(browser, "x".repeat(10 * 1024 * 1024 + 1));
    expect(await readError(tooLarge)).toEqual({ status: 413, code: "file.too_large" });

    await db.insert(file).values({
      organizationId,
      name: "big",
      contentType: "text/plain",
      size: getPlan("free").limits.storageBytes,
    });
    expect(await readError(await upload(browser))).toEqual({
      status: 403,
      code: "file.quota_exceeded",
    });
  });

  it.runIf(activationAction === "file.uploaded")("records the activation once", async () => {
    const { browser, organizationId } = await createUser();
    await upload(browser);
    await upload(browser);
    const rows = await db
      .select()
      .from(activation)
      .where(eq(activation.organizationId, organizationId));
    expect(rows).toHaveLength(1);
  });
});
