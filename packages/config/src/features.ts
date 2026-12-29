/** Features that a SaaS can turn on or off. The data model stays the same either way. */
export const features = {
  /** Shows teams and roles, and lets owners invite members. */
  teams: true,
  /** Sells the `products` of `commerce.ts`, paid once. */
  oneTimePurchases: true,
  /** Sells physical products: shipping address, fixed rate and manual tracking. */
  shipping: false,
  /** Signup form of the newsletter in the footer of the public site. */
  newsletter: false,
  /** Asks for consent. Turn it on the day a tracker is added. */
  cookieBanner: false,
  /** Needs the `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` secrets. */
  googleSignIn: false,
  /** Asks Workers AI to check each uploaded image, and refuses the forbidden ones. */
  imageCheck: false,
  /**
   * Gives the free plan and the trial to one organization per person, and limits their number with
   * `freeOrganizationsPerMonth` of `commerce.ts`. Sets a cookie.
   */
  limitFreeUse: false,
};
