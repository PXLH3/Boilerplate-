---

summary: English and French texts of the site, the app, the emails and the errors, compiled with Paraglide.
code: packages/i18n/messages/, packages/i18n/src/format.ts, scripts/check-translations.ts, apps/app/src/client/components/LanguageSelect.tsx, apps/web/src/components/LanguageSwitcher.astro
---

# Languages

Every text that a user sees is in `packages/i18n/messages/en.json` and `fr.json`. A key missing in one language, or with other placeholders, blocks the commit.

- The app, the emails and Stripe Checkout use the language saved on the account. The public site uses the one of its address.
- `format.ts` formats the prices, dates and sizes with `Intl`.

## Use it

A SaaS writes its texts in `packages/i18n/saas`: a key that starts with `saas_`, or the name of a common key to replace its text. Run `pnpm i18n` after a change.
