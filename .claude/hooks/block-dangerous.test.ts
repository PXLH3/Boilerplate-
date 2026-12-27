import { expect, it } from "vitest";
import { judge } from "./block-dangerous.ts";

it.each([
  "git push --force",
  "git push -f origin main",
  "git push --force-with-lease origin main",
  "git push origin +main",
  "git -C apps/app push origin main --force",
  "pnpm lint && git push -uf origin main",
  "git push \\\n  --force",
  "git commit --amend",
  'git commit --amend -m "x"',
  "git rebase main",
  "git pull --rebase",
  "git reset --hard origin/main",
  "git reset HEAD~1",
  "git merge --squash feature",
  "git commit -m 'x' --no-verify",
  "git commit -nm 'x'",
  "LEFTHOOK=0 git commit -m 'x'",
  "git -c core.hooksPath=/dev/null commit -m 'x'",
])("denies %s", (command) => {
  expect(judge(command)?.permission).toBe("deny");
});

it.each([
  "cat apps/app/.dev.vars",
  "cat .dev.vars.staging",
  "cp .env.production /tmp",
  "cf workers secrets update X --worker w --text v",
  "pnpm --filter @repo/app run deploy --mode production",
  "cf deploy --mode=production",
  "pnpm provision production",
  "gh workflow run deploy.yml",
  "cf d1 delete some-id",
  "cf d1 query some-id --sql 'select 1'",
  "cf dns records create --type A",
])("asks before %s", (command) => {
  expect(judge(command)?.permission).toBe("ask");
});

it.each([
  "git push -u origin feature-force",
  "git push origin fix/production-form",
  "git commit -m 'fix: forbid git push --force and --no-verify'",
  'git commit -m "docs: explain .dev.vars"',
  "git log --oneline -n 5",
  "git reset apps/app/package.json",
  "cp .dev.vars.example README.md",
  "grep -rn process.env src",
  "cf d1 migrations apply some-id --local --dir migrations",
  "cf d1 list",
  "cf build --mode production",
  "pnpm test",
])("lets %s through", (command) => {
  expect(judge(command)).toBeNull();
});
