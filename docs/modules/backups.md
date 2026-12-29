---

summary: Nightly copy of the files to a second bucket, kept 30 days after a deletion, and their restoration.
tables: backup_run
code: apps/app/src/server/lib/backup.ts, apps/app/src/server/workflows/backup.ts
---

# Backups

Each night at 01:30 UTC, the Workflow `BackupFiles` copies the new files to a second bucket, `BACKUPS`. It compares the two lists of keys, so nothing about it is stored elsewhere. The copy of an erased file moves to `deleted/<day>/`, and disappears 30 days after the deletion at most, as the privacy policy says.

`RestoreFiles` puts the lost files back, by hand: see [Restore the data](../restore.md). The database decides which files must exist. D1 keeps its own history with Time Travel.

The admin panel shows the last backup, and an alert is sent when two nights in a row are missing.

## Limits

- A file sent and lost on the same day has no copy.
- The copies are in the same Cloudflare account.
- Never tried on a real account.
