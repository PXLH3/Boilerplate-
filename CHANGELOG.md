# Changelog

What each version of the boilerplate brings to a SaaS. A version always has the sections that apply to it, in this order:

- **Security**: merge it now, in every SaaS.
- **Action required**: what to do in each SaaS besides the merge, such as a Stripe setting or a new secret.
- **New**: a new module is off until `features.ts` turns it on.
- **Fixed**

## 0.9.2 (2026-12-29)

### Action required

- If `pnpm common:check` lists files after the merge, remove them from `boilerplate-exceptions.json`: this version, or an earlier one, already brings their repair.

### New

- In a SaaS, Claude Code cannot edit a common file any more. It is told to repair it in the boilerplate, instead of learning it at the commit.
- `pnpm common:check` refuses an exception that is no longer needed, and shows the others with their reason.

## 0.9.1 (2026-12-29)

### Fixed

- A SaaS that sells no one-time product compiles: `products` can be empty in `commerce.ts`.
- The storage test reads the limit of the free plan, instead of supposing 50 MB.

## 0.9.0 (2026-12-28)

First numbered version. It becomes 1.0.0 once it has run on a real Cloudflare account and taken a test payment on Stripe.

### Action required

- Add the events `charge.dispute.created`, `charge.dispute.updated` and `charge.dispute.closed` to the Stripe webhook. The whole list is in `README.md`.

### New

- Payment disputes: the admin panel shows them with their deadline, a lost one takes back a plan bought for life, and a refund is refused meanwhile.
- One place for the code, tables, texts and pages of each SaaS: the `saas` folders.
- `pnpm common:check` refuses a change of the common code in a SaaS.
- The tests run with every module on, then off.

### Fixed

- A subscription sale is recorded under its own plan, instead of always `pro`.
