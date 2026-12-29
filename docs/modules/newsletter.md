---

summary: Signup form in the footer of the public site, confirmed by email, with an unsubscribe link.
features: newsletter
routes: /api/newsletter, /api/admin/subscribers
tables: newsletter_subscriber
code: apps/app/src/server/routes/newsletter.ts, apps/web/src/components/Newsletter.astro, apps/app/src/client/admin/newsletter.tsx
---

# Newsletter

The public site posts the address to the API, which emails a link. Nothing else is sent before the person confirms.

- The links open a page with one button: mail scanners follow links, and would confirm in place of the person.
- The answer never tells if an address is already subscribed, and a known address gets no second email.
- An address that is not confirmed is deleted after 7 days.
- The admin panel lists the confirmed addresses.

## Settings

- `features.newsletter`. Off, its routes answer `not_found`.

## Limits

- It collects the addresses but does not send the newsletter itself.
