---

summary: Gives the free plan and the trial to one organization per person, and caps what they cost each month.
features: limitFreeUse
tables: free_claim
code: apps/app/src/server/lib/free-use.ts, apps/app/src/server/lib/temporary-email-domains.json
---

# Free plan, once per person

`lib/free-use.ts` compares four things: the account, the mailbox behind the email address, the browser, through a cookie, and the network, which can start three organizations in 30 days. `free_claim` only holds keyed hashes of them. An address of a throwaway service is refused too.

- Nothing is asked at signup. A refused organization still works, can join a team and can buy a plan. The check happens when something free is about to be given: a file, a trial, or what costs money in the SaaS.
- The row of a deleted organization stays 30 days, so that a new account gives nothing more.
- An admin repairs a mistake by offering an access to the organization.

## Use it

- `requireFreeUse(c, plan)` before a route spends anything. It does nothing on a paid plan.
- `findFreeRefusal(c)` to warn beforehand. It writes nothing.

## Settings

- `features.limitFreeUse`.
- `freeOrganizationsPerMonth` in `commerce.ts` is the real protection of the budget, because someone patient can always pass for two people. The admins get an alert when the last place is taken.

## Limits

- The people of one school or office share a network: the fourth one is refused by mistake.
- Have a lawyer confirm that the cookie needs no consent in your case.
- The list of throwaway services, `lib/temporary-email-domains.json`, is a copy of [disposable-email-domains](https://github.com/disposable-email-domains/disposable-email-domains) (CC0). Copy it again from time to time.
