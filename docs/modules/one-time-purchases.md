---

summary: Products paid once, such as an access for life or a parcel, with a shipping address and a tracking number.
features: oneTimePurchases, shipping
routes: /api/billing/purchase, /api/admin/orders/{id}/ship
code: apps/app/src/client/components/Purchases.tsx
---

# One-time purchases and shipping

The products of `commerce.ts` are sold on the billing page through Stripe Checkout. The webhook records the sale: see [Sales, refunds and disputes](./sales.md).

- A product with a `plan` gives it for life. It is refused while the organization already has that plan.
- A physical product asks for an address and adds a fixed shipping price. An admin marks it as shipped with a tracking number, which the buyer reads on the billing page.
- The publisher always sells the physical products, even when Stripe sells the rest.

## Settings

- `features.oneTimePurchases` sells the products.
- `features.shipping` also sells the physical ones. `shippingCountries` and `shippingPrice` are in `commerce.ts`.
- Each product needs a Stripe price whose lookup key is its ID, and a name in `packages/i18n/saas/names.ts`.

## Limits

- One shipping price, no stock, no carrier and no tracking of the delivery.
