# French electronic invoices

Written in December 2026 for a seller established in France, with a focus on a micro-entreprise that does not charge VAT. Nothing here is done by the code. Check the dates with an accountant or on [impots.gouv.fr](https://www.impots.gouv.fr/facturation-electronique-et-plateformes-agreees) before you act.

## What the law asks

| Since or from    | Who                                         | What                                                                                                                  |
| ---------------- | ------------------------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| 1 September 2026 | Every company, micro-entreprises included   | Be able to **receive** electronic invoices, through an approved platform ("plateforme agréée")                        |
| 1 September 2027 | Small companies, micro-entreprises included | **Send** the invoices to French companies through that platform, and **report** the other sales, individuals included |

A seller in the "franchise en base de TVA" reports its sales [once every two months](https://stripe.com/fr/resources/more/e-reporting-in-france). There is no free public platform: each company picks an approved one.

Stripe is not an approved platform. Its invoices stay valid for the customers, but they do not fulfil this duty alone.

## What to do

1. **Now:** if the company exists, choose an approved platform to receive the invoices of your suppliers. Some offer a free plan for a micro-entreprise. The [official list](https://www.impots.gouv.fr/facturation-electronique-et-plateformes-agreees) is the only one to trust.
2. **In the middle of 2027:** choose the platform that sends your sales, and connect it to Stripe. [Billit](https://www.billit.eu/fr-fr/tarifs/) is a partner of Stripe and needs no code: compare it with the platform of step 1, which may also connect to Stripe.
3. **Before 1 September 2027:** check in the platform that a test sale to a company and one to an individual both arrive.

## Which seller to choose

`seller` in `packages/config/src/commerce.ts` decides who collects the tax.

- **`"self"`**: the invoices are yours. A micro-entreprise without VAT prints the exemption on them. Above the thresholds of the exemption, or 10,000 € a year of digital sales to individuals of other EU countries, this is no longer enough: ask an accountant.
- **`"stripe"`**: Stripe Managed Payments charges the tax of each country, declares it, and sends the receipts. You stay the seller for the customer: the withdrawal button, the terms and the support are still yours.

Before you choose `"stripe"`:

- Turn on Managed Payments in the Stripe dashboard, where Stripe reviews your company, and give each product an eligible tax code.
- Compare the money left. Stripe takes the VAT out of a price that includes it, and its fee is higher. A micro-entreprise without VAT keeps that part when it sells by itself.
- Read the terms about self-billing: Stripe writes the invoice of your sale to Stripe. How the French reform treats it was not verified. Ask Stripe and an accountant.
