import type { ClientResponse } from "hono/client";
import { hc } from "hono/client";
import type { SuccessStatusCode } from "hono/utils/http-status";
import type { AppType } from "../../server/app.ts";
import { type ErrorCode, errorCodes } from "../../server/lib/errors.ts";

/** Typed client of the API. Its routes and types come from the server code. */
export const api = hc<AppType>(window.location.origin).api;

/** Refusal of the API, with a stable code that `errors.ts` translates. */
export class ApiRequestError extends Error {
  readonly status: number;
  readonly code: ErrorCode;

  constructor(status: number, code: ErrorCode) {
    super(code);
    this.name = "ApiRequestError";
    this.status = status;
    this.code = code;
  }
}

type SuccessBody<T> =
  T extends ClientResponse<infer Body, infer Status, "json">
    ? Status extends SuccessStatusCode
      ? Body
      : never
    : never;

/** Waits for an API call and returns its body. Throws `ApiRequestError` when it is refused. */
export async function call<T extends ClientResponse<unknown>>(
  request: Promise<T>,
): Promise<SuccessBody<T>> {
  const response = await request;
  const body = await response.json().catch(() => null);
  if (response.ok) return body as SuccessBody<T>;
  const sent = (body as { code?: unknown } | null)?.code;
  throw new ApiRequestError(
    response.status,
    errorCodes.find((code) => code === sent) ?? "internal",
  );
}
