---

summary: Signup, sign-in, password, email address and list of the connected devices, with Better Auth.
features: googleSignIn
routes: /api/account/sessions
tables: user, session, account, verification
code: apps/app/src/server/lib/auth.ts, apps/app/src/server/lib/leaked-password.ts, apps/app/src/server/lib/turnstile.ts, apps/app/src/server/routes/auth.ts, apps/app/src/server/routes/sessions.ts, apps/app/src/client/routes/login.tsx, apps/app/src/client/routes/signup.tsx, apps/app/src/client/routes/settings.tsx, apps/app/src/client/routes/forgot-password.tsx, apps/app/src/client/routes/reset-password.tsx, apps/app/src/client/components/DevicesCard.tsx, apps/app/src/client/components/GoogleButton.tsx, apps/app/src/client/components/Turnstile.tsx
---

# Accounts

Better Auth handles the accounts and the sessions, under `/api/auth/*`. These routes are not in the API contract: the front end calls them with the typed client of Better Auth. `packages/db/src/schema/auth.ts` is generated from the options of `lib/auth.ts`, through `better-auth.config.ts`.

- An email address must be confirmed before the first sign-in.
- Turnstile protects the signup, the sign-in, the password reset and the confirmation email. It is off in local. Elsewhere, a missing key refuses everyone.
- A new password that appears in a public leak is refused, at signup, on a change and on a reset. `lib/leaked-password.ts` asks Have I Been Pwned, which only receives five characters of a hash. Without an answer within 3 seconds, the password is accepted.
- A password reset closes the other sessions.
- The settings list the connected devices and sign out the chosen ones. `routes/sessions.ts` never gives a token to the browser, unlike the routes of Better Auth.

## Settings

- `features.googleSignIn` shows the button and needs the secrets `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`. Redirect address: `<app>/api/auth/callback/google`. An address of `ADMIN_EMAILS` must still use its password.
- `turnstileSiteKeys` in `site.ts`, and the secret `TURNSTILE_SECRET_KEY`.

## Limits

- Customers have no second factor. Only the admins do.
