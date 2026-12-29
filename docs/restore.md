# Restore the data

What to do after an accident: files erased by a bug, a bad migration, a wrong command. The commands below are for production. Replace `production` with `staging` to practise.

## What is kept

| Data     | Where                                           | For how long                                    |
| -------- | ----------------------------------------------- | ----------------------------------------------- |
| Files    | Second R2 bucket, `<slug>-backup-<environment>` | While the file exists, then 30 days at most     |
| Database | Time Travel, included in D1                     | 30 days on Workers Paid, 7 days on Workers Free |

The files are copied each night at 01:30 UTC: a file sent and lost on the same day has no copy. The system page of the admin panel shows the last backup, and an alert is sent when two nights in a row are missing.

Everything is in the same Cloudflare account. Someone who takes over that account, or its closure, takes the copies away too: protect it with a security key, and keep its recovery codes offline.

## Restore the files

The database says which files must exist. The restoration puts back the ones that lost their content, and touches neither the files that are still there nor those that a customer erased.

If the database was damaged too, restore it first. Then, from `apps/app`:

```sh
npx cf workflows instances create <slug>-restore-files-production
npx cf workflows instances list --workflow-name <slug>-restore-files-production
npx cf workflows instances get <instance-id> --workflow-name <slug>-restore-files-production
```

The result gives `restored`, the files put back, and `missing`, the ones without any copy. Running it again is safe: it only handles what is still missing. One run can put back about 60,000 files, set by `limits` in `cloudflare.config.ts`.

Do it soon: the copies of lost files are erased after 30 days, like those of erased files.

## Restore the database

This rewinds the whole database. Everything written since that moment is lost, so prefer a correction by hand when only a few rows are wrong.

```sh
npx cf d1 list
npx cf d1 time-travel get-bookmark <database-id>              # to come back if needed: write it down
npx cf d1 time-travel restore <database-id> --timestamp 2027-03-01T09:30:00Z
```

Then:

1. Restore the files, as above: the ones erased since that moment are listed again.
2. In Stripe, open **Developers > Webhooks** and send again the events received since that moment. Processing one twice changes nothing.
3. Erase again the accounts deleted since that moment: their owners asked for it.

## Practise

A backup that was never restored proves nothing. Before the launch, then twice a year, do it on staging: send a file, start `<slug>-backup-files-staging` with `instances create`, erase the file from the bucket in the Cloudflare dashboard, start the restoration, then open the file in the app.

On your machine, `pnpm dev` runs the same Workflows. Start them from the local explorer that it prints, because `cf --local` does not see those of the dev server.
