import { defineConfig } from "vitest/config";

/** Tests of the scripts and of the agent hooks. The app has its own configuration. */
export default defineConfig({
  test: { include: ["scripts/**/*.test.ts", ".claude/hooks/**/*.test.ts"] },
});
