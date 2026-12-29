# Documentation of the modules

Each module has one page in [`docs/modules`](./modules). [`generated/modules.md`](./generated/modules.md) lists them all in one line each, and `CLAUDE.md` imports that list.

## What an agent reads

| What                    | When                                 | Size                   |
| ----------------------- | ------------------------------------ | ---------------------- |
| The list of the modules | At the start of each session         | One line per module    |
| The page of a module    | When the task is about it            | One screen             |
| The API contract        | To search it, never to read it whole | Several thousand lines |

The list goes with `CLAUDE.md` at the start of each session, and [Claude Code puts it in the prompt cache by itself](https://code.claude.com/docs/en/prompt-caching). A cache only serves a text that is the same to the last character. So the list holds no date and no version, and changes only when a module does. Put details in the pages: a longer list costs something at each session.

A session keeps the list that it read at its start. It reads the new one after `/clear` or `/compact`, or the next session does.

Open `claude` once in the folder and accept its question about trust. In a folder never trusted, a session started with `claude -p` read no `CLAUDE.md` at all (version 2.1.358). To see what a session has read, type `/context all`.

## Add a module

1. Write its page, `docs/modules/<name>.md`. In a SaaS, a module of its own goes in `docs/modules/saas/<name>.md`.

   ```md
   ---

   summary: What it does, in one sentence that helps to choose this page.
   features: imageCheck
   routes: /api/files
   tables: file
   code: apps/app/src/server/lib/storage.ts, apps/app/src/server/routes/files.ts
   ---

   # Files

   How it works, then the sections that apply: Use it, Settings, Limits.
   ```

2. Run `pnpm docs:modules`. It writes the list, then names what no page describes yet.

In the header, each list takes one line, and an empty one is left out. A route also covers the addresses below it. A folder ends with a slash and covers its files.

Write only what the code does not say in one place: why, how to use it, what it does not do. A copy of the code would soon be wrong.

## What keeps it true

- **A hook of Claude Code** runs after each edit of a file. It writes the list again when a page or a switch of `features.ts` changes. When the code of a module changes, it names the page to correct, once per session.
- **`pnpm docs:check`** runs before each commit and in CI, whoever wrote the change. It refuses:
  - a switch of `features.ts`, a route, a table or a file of `apps/app/src/server` or `apps/app/src/saas/server` that no page describes;
  - a page about a switch, a route, a table or a file that is gone;
  - a list that is out of date.

It cannot tell if a sentence is still true. That stays the work of the author of the change and of its review.
