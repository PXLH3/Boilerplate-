import { Alert } from "@repo/ui/alert";
import { getErrorMessage } from "../lib/errors.ts";

/** Shows a translated error, or nothing when there is none. */
export function ErrorAlert({ error }: { error: unknown }) {
  if (!error) return null;
  return <Alert variant="destructive">{getErrorMessage(error)}</Alert>;
}
