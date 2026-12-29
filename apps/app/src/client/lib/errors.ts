import { m } from "@repo/i18n/messages";
import { saasErrorMessages } from "../../saas/client/errors.ts";
import type { ErrorCode } from "../../server/lib/errors.ts";
import { ApiRequestError } from "./api.ts";
import { AuthRequestError } from "./auth.ts";

/** Message of each API error. A code added on the server does not compile until it is here. */
const apiMessages: Record<ErrorCode, () => string> = {
  "account.owns_team": m.error_owns_team,
  "account.sign_in_again": m.error_sign_in_again,
  "account.wrong_password": m.error_wrong_password,
  "admin.access_required": m.error_access_required,
  "admin.code_required": m.error_code_required,
  "admin.wrong_code": m.error_wrong_code,
  "auth.forbidden": m.error_forbidden,
  "auth.unauthorized": m.error_unauthorized,
  "billing.already_subscribed": m.error_already_subscribed,
  "billing.no_customer": m.error_no_customer,
  "billing.no_subscription": m.error_no_subscription,
  "billing.not_configured": m.error_billing_not_configured,
  "experiment.already_running": m.error_experiment_running,
  "file.check_unavailable": m.error_image_check_unavailable,
  "file.forbidden_image": m.error_forbidden_image,
  "file.quota_exceeded": m.error_quota_exceeded,
  "file.too_large": m.error_file_too_large,
  "file.unsupported_image": m.error_unsupported_image,
  "free.already_used": m.error_free_already_used,
  "free.sold_out": m.error_free_sold_out,
  "free.temporary_email": m.error_free_temporary_email,
  "impersonation.forbidden": m.error_impersonation,
  internal: m.error_unknown,
  not_found: m.error_not_found,
  "order.disputed": m.error_order_disputed,
  "organization.not_active": m.error_organization_not_active,
  "organization.only_one": m.error_only_organization,
  rate_limited: m.error_rate_limited,
  "request.invalid": m.error_invalid_request,
  "ticket.closed": m.error_ticket_closed,
  "turnstile.failed": m.error_turnstile,
  "webhook.in_progress": m.error_webhook_in_progress,
  "webhook.invalid_signature": m.error_unknown,
  "webhook.processing_failed": m.error_webhook_failed,
  "withdrawal.not_available": m.error_withdrawal_not_available,
  ...saasErrorMessages,
};

/** Message of the Better Auth errors that a user can meet. The others show a general message. */
const authMessages: Record<string, () => string> = {
  ...apiMessages,
  BANNED_USER: m.error_banned,
  EMAIL_NOT_VERIFIED: m.error_email_not_verified,
  INVALID_EMAIL: m.error_invalid_request,
  INVALID_EMAIL_OR_PASSWORD: m.error_invalid_credentials,
  INVALID_PASSWORD: m.error_wrong_password,
  INVALID_TOKEN: m.reset_invalid,
  INVITATION_LIMIT_REACHED: m.error_no_place_left,
  INVITATION_NOT_FOUND: m.invitation_missing,
  ORGANIZATION_MEMBERSHIP_LIMIT_REACHED: m.error_organization_full,
  PASSWORD_COMPROMISED: m.error_leaked_password,
  PASSWORD_TOO_LONG: m.error_password_length,
  PASSWORD_TOO_SHORT: m.error_password_length,
  SESSION_EXPIRED: m.error_unauthorized,
  TOKEN_EXPIRED: m.reset_invalid,
  USER_IS_ALREADY_A_MEMBER_OF_THIS_ORGANIZATION: m.error_already_member,
  USER_IS_ALREADY_INVITED_TO_THIS_ORGANIZATION: m.error_already_invited,
  VALIDATION_ERROR: m.error_invalid_request,
  YOU_ARE_NOT_THE_RECIPIENT_OF_THE_INVITATION: m.invitation_missing,
  YOU_CANNOT_LEAVE_THE_ORGANIZATION_AS_THE_ONLY_OWNER: m.error_only_owner,
  YOU_CANNOT_LEAVE_THE_ORGANIZATION_WITHOUT_AN_OWNER: m.error_only_owner,
};

/** Translates any error caught by the interface. */
export function getErrorMessage(error: unknown): string {
  if (error instanceof ApiRequestError) return apiMessages[error.code]();
  if (error instanceof AuthRequestError) return (authMessages[error.code] ?? m.error_unknown)();
  // `fetch` throws a TypeError when the server cannot be reached.
  if (error instanceof TypeError) return m.error_network();
  return m.error_unknown();
}
