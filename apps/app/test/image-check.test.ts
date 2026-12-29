import { features } from "@repo/config/features";
import { file } from "@repo/db/schema";
import { eq } from "drizzle-orm";
import { afterEach, expect, it, vi } from "vitest";
import type { Browser } from "./helpers.ts";

vi.mock("../src/server/lib/ai.ts", async (load) => ({
  ...(await load<typeof import("../src/server/lib/ai.ts")>()),
  isImageAllowed: vi.fn(),
}));

// The test runtime loads the Worker before this file, so the routes must be loaded again to get
// the replaced function.
vi.resetModules();
const { createUser, db, readError } = await import("./helpers.ts");
const { isImageAllowed } = await import("../src/server/lib/ai.ts");

afterEach(() => vi.clearAllMocks());

const pngBytes = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

/** Uploads a file with the given content and the type that the browser declares. */
function send(browser: Browser, content: BlobPart, type: string) {
  const form = new FormData();
  form.set("file", new File([content], "photo", { type }));
  return browser.send("POST", "/api/files", { form });
}

it.runIf(features.imageCheck)("stores an allowed image, and never a forbidden one", async () => {
  const { browser, organizationId } = await createUser();
  // Its declared type hides that it is an image.
  vi.mocked(isImageAllowed).mockResolvedValue(false);
  const forbidden = { status: 400, code: "file.forbidden_image" };
  expect(await readError(await send(browser, pngBytes, "text/plain"))).toEqual(forbidden);
  expect(await db.select().from(file).where(eq(file.organizationId, organizationId))).toEqual([]);

  vi.mocked(isImageAllowed).mockResolvedValue(true);
  expect((await send(browser, pngBytes, "image/png")).status).toBe(201);
});

it.runIf(features.imageCheck)("refuses an image that nobody could check", async () => {
  const { browser } = await createUser();
  vi.spyOn(console, "error").mockReturnValue();
  vi.mocked(isImageAllowed).mockRejectedValue(new Error("Workers AI did not answer"));
  const unavailable = { status: 503, code: "file.check_unavailable" };
  expect(await readError(await send(browser, pngBytes, "image/png"))).toEqual(unavailable);
  const unsupported = { status: 400, code: "file.unsupported_image" };
  expect(await readError(await send(browser, "<svg/>", "image/svg+xml"))).toEqual(unsupported);
});

it.runIf(features.imageCheck)("does not ask the AI about another kind of file", async () => {
  const { browser } = await createUser();
  expect((await send(browser, "hello", "text/plain")).status).toBe(201);
  expect(isImageAllowed).not.toHaveBeenCalled();
});

it.runIf(!features.imageCheck)("checks nothing when off", async () => {
  const { browser } = await createUser();
  expect((await send(browser, pngBytes, "image/png")).status).toBe(201);
  expect((await send(browser, "<svg/>", "image/svg+xml")).status).toBe(201);
  expect(isImageAllowed).not.toHaveBeenCalled();
});
