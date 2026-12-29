---

summary: Upload, list, download and deletion of the files of an organization, stored in R2 within the limit of the plan.
routes: /api/files
tables: file
code: apps/app/src/server/lib/storage.ts, apps/app/src/server/routes/files.ts, apps/app/src/client/components/FilesCard.tsx
---

# Files

The browser uploads to the API, which checks the size and the quota, writes the content to R2, then the row to D1. If the row fails, the content is deleted. Downloads go through the API, which checks the organization.

- A file has 10 MB at most, because the Worker reads it whole to check it.
- A download is always an attachment: an uploaded HTML page would otherwise run with the session of the reader.
- Its author or a manager deletes a file.

## Use it

A SaaS that stores a file itself adds a row to `file` and puts the content under `getFileKey` of `lib/storage.ts`. Otherwise the quota, the deletion of an account and the [backups](./backups.md) do not know it.

## Settings

- `limits.storageBytes` of each plan in `plans.ts`.
