/** Languages of the product. The first one is served at the root of the public site. */
export const locales = ["en", "fr"] as const;
export type Locale = (typeof locales)[number];
export const defaultLocale: Locale = "en";

/** Identity of the SaaS. `pnpm new-saas` rewrites `name`, `slug`, `domain` and the emails. */
export const site = {
  name: "Acme",
  /** Prefix of every Cloudflare resource: Workers, D1 databases and R2 buckets. */
  slug: "acme",
  domain: "example.com",
  /** Receives an email for each new customer message. */
  supportEmail: "support@example.com",
  /** Sender of every transactional email. Its domain must be enabled in Cloudflare Email Service. */
  senderEmail: "hello@example.com",
  /** Currency of all plans and KPIs, as an ISO 4217 code in lower case, like Stripe. */
  currency: "eur",
  /** Legal notice of the publisher. Fill every field before going live. */
  legal: {
    /** Hides the warning of the legal pages. Turn it on once their texts are yours and checked. */
    reviewed: false,
    company: "",
    legalForm: "",
    address: "",
    registration: "",
    vatNumber: "",
    director: "",
    host: "Cloudflare, Inc., 101 Townsend St, San Francisco, CA 94107, USA",
  },
};

/** The three environments of the project. Vite calls `local` "development", Vitest calls it "test". */
export type Environment = "local" | "staging" | "production";

/** Turns the `--mode` of Vite, Vitest or `cf` into one of the three environments. */
export function getEnvironment(mode: string | undefined): Environment {
  return mode === "staging" || mode === "production" ? mode : "local";
}

/** Origins of the public site and of the app for an environment, without a trailing slash. */
export function getUrls(environment: Environment): { web: string; app: string } {
  switch (environment) {
    case "production":
      return { web: `https://${site.domain}`, app: `https://app.${site.domain}` };
    case "staging":
      return {
        web: `https://staging.${site.domain}`,
        app: `https://app-staging.${site.domain}`,
      };
    case "local":
      return { web: "http://localhost:4321", app: "http://localhost:5173" };
  }
}

/**
 * Public Turnstile keys, one widget per deployed environment. They are not secret.
 * Turnstile is off in local. Elsewhere, sign-in is refused until both keys are set.
 */
export const turnstileSiteKeys: Record<Environment, string> = {
  local: "",
  staging: "",
  production: "",
};
