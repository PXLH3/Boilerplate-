# Create and update a SaaS

Each SaaS has its own repository, database and deployment. It keeps a git link to the boilerplate, and receives its new versions by a merge.

## Create it

Do not use the **Fork** button of GitHub: a fork of a public repository is public too, and so would be the code of your SaaS. Create an empty **private** repository, then:

```sh
git clone --origin boilerplate https://github.com/PXLH3/Boilerplate-.git my-saas
cd my-saas
git switch -C main v0.9.0                          # the latest version of CHANGELOG.md
git remote set-url --push boilerplate no_push      # nothing of the SaaS can leave by mistake
git remote add origin <address of the private repository>
pnpm install
pnpm new-saas
pnpm openapi
pnpm docs:modules
```

Replace `README.md` with your own, and delete `LICENSE`: it would let anyone reuse the code of your SaaS. Commit, then `git push -u origin main`.

From now on, `pnpm check` refuses a change of the common code. [Common code and SaaS code](./architecture.md#common-code-and-saas-code) tells where to put yours.

## Update it

1. Read the new sections of [`CHANGELOG.md`](https://github.com/PXLH3/Boilerplate-/blob/main/CHANGELOG.md), above all **Security** and **Action required**. The version that a SaaS uses is at the top of its `boilerplate.json`.
2. Merge the version, never `main`, on a branch:

   ```sh
   git fetch boilerplate --tags
   git switch -c update-boilerplate
   git merge v0.9.1
   pnpm install
   pnpm openapi
   pnpm docs:modules
   pnpm check
   ```

3. Open a pull request. Its merge deploys staging. Check there what the changelog announces, then deploy production by hand.

### If the merge conflicts

The common files cannot conflict, since the SaaS did not change them. The others can:

| File                                             | What to keep                                                        |
| ------------------------------------------------ | ------------------------------------------------------------------- |
| `packages/config/src`                            | Your values, plus the new settings. A new module comes turned off.  |
| `package.json`                                   | Both lists of dependencies, and the highest version of each         |
| `pnpm-lock.yaml`                                 | Theirs: `git checkout --theirs pnpm-lock.yaml`, then `pnpm install` |
| `docs/generated`                                 | Anything: `pnpm openapi` and `pnpm docs:modules` write it again     |
| `README.md`, `LICENSE`, home page, colors, texts | Yours: `git checkout --ours <file>`                                 |

## Repair the common code in an emergency

Repair it in the boilerplate and release a version: every SaaS needs it. If a SaaS cannot wait, change the file there too and give the reason in `boilerplate-exceptions.json`:

```json
{ "apps/app/src/server/lib/stripe.ts": "Webhook repair, waiting for 0.9.2" }
```

Remove the line after the update that brings the repair: `pnpm check` fails until then, because the file would stay unprotected.

## Release a version of the boilerplate

1. Finish the work on `main`, and add a section to `CHANGELOG.md`.
2. Write the list of the common files, commit it, then tag that commit:

   ```sh
   git add --all          # the list is made from the staged files
   pnpm release 0.9.1
   git commit -am "chore: release 0.9.1"
   git tag v0.9.1
   git push origin main v0.9.1
   ```

While the version starts with 0, any of them may ask for some work. From 1.0.0 on, the first number changes when a SaaS has more to do than the merge, the second one for something new, and the last one for a repair.
