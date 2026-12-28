declare namespace Cloudflare {
  interface Env {
    /** Migrations given by `vitest.config.ts`. */
    TEST_MIGRATIONS: import("cloudflare:test").D1Migration[];
    TEST_SAAS_MIGRATIONS: import("cloudflare:test").D1Migration[];
  }
}
