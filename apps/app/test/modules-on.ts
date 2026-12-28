import { features as configured } from "../../../packages/config/src/features.ts";

/** Every module turned on, for `pnpm test:modules`. */
export const features = Object.fromEntries(
  Object.keys(configured).map((name) => [name, true]),
) as typeof configured;
