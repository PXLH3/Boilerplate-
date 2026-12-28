import type { ComponentType } from "react";

/** Page of the dashboard, with its entry in the main menu. */
interface SaasPage {
  /** Address without the first slash, such as `images`. */
  path: string;
  label: () => string;
  Component: ComponentType;
}

/** Pages of this SaaS only. They need an account, like every page of the dashboard. */
export const saasPages: SaasPage[] = [];
