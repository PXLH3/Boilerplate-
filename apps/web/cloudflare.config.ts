import { getEnvironment, getUrls, site } from "@repo/config/site";
import { defineConfig } from "cf/config";

/** Worker of the public site. Every page is static, so it only serves files. */
export default defineConfig(({ mode }) => {
  const environment = getEnvironment(mode);
  return {
    worker: {
      name: `${site.slug}-web-${environment}`,
      compatibilityDate: "2026-12-01",
      assets: { notFoundHandling: "404-page", htmlHandling: "drop-trailing-slash" },
      domains: environment === "local" ? [] : [new URL(getUrls(environment).web).hostname],
      workersDev: false,
      previewUrls: false,
      observability: { enabled: true },
    },
  };
});
