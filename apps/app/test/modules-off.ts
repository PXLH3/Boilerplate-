import { features as configured } from "../../../packages/config/src/features.ts";

/** Every module turned off, for `pnpm test:modules`. */
export const features = Object.fromEntries(
  Object.keys(configured).map((name) => [name, false]),
) as typeof configured;
