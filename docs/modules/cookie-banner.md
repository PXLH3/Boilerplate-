---

summary: Asks for consent on the public site before any tracker.
features: cookieBanner
code: apps/web/src/components/CookieBanner.astro
---

# Cookie banner

Two equal buttons, to accept or refuse. The choice is kept in `localStorage.consent`, and a link in the footer opens it again.

A script that needs consent waits for `localStorage.consent === "yes"` or for the `consent` event.

## Settings

- `features.cookieBanner`. Turn it on the day a tracker is added: without one, no banner is needed.

## Limits

- It loads no tracker itself, and there is a single choice for all of them.
