import type { ContentfulStatusCode } from "hono/utils/http-status";
import { saasErrorCodes } from "../../saas/errors.ts";

/** Every error code of the API. The front end translates each one in `client/lib/errors.ts`. */
export const errorCodes = [
  "account.owns_team",
  "account.sign_in_again",
  "account.wrong_password",
  "admin.access_required",
  "admin.code_required",
  "admin.wrong_code",
  "auth.forbidden",
  "auth.unauthorized",
  "billing.already_subscribed",
  "billing.no_customer",
  "billing.no_subscription",
  "billing.not_configured",
  "experiment.already_running",
  "file.check_unavailable",
  "file.forbidden_image",
  "file.quota_exceeded",
  "file.too_large",
  "file.unsupported_image",
  "free.already_used",
  "free.sold_out",
  "free.temporary_email",
  "impersonation.forbidden",
  "internal",
  "not_found",
  "order.disputed",
  "organization.not_active",
  "organization.only_one",
  "rate_limited",
  "request.invalid",
  "ticket.closed",
  "turnstile.failed",
  "webhook.in_progress",
  "webhook.invalid_signature",
  "webhook.processing_failed",
  "withdrawal.not_available",
  ...saasErrorCodes,
] as const;
export type ErrorCode = (typeof errorCodes)[number];

/** Expected error. The app turns it into `{ code }` with its HTTP status. */
export class ApiError extends Error {
  readonly status: ContentfulStatusCode;
  readonly code: ErrorCode;

  constructor(status: ContentfulStatusCode, code: ErrorCode) {
    super(code);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
  }
}
