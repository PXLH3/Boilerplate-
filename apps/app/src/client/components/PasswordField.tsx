import { features } from "@repo/config/features";
import { m } from "@repo/i18n/messages";
import { Input } from "@repo/ui/input";
import { Field } from "./Field.tsx";

/** Current password, that confirms a deletion. An account created with Google has none. */
export function PasswordField() {
  return (
    <Field label={m.settings_password_current()}>
      <Input
        name="password"
        type="password"
        autoComplete="current-password"
        required={!features.googleSignIn}
      />
    </Field>
  );
}
