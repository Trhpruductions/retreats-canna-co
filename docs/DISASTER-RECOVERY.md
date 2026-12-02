# Disaster recovery

How to get retreatscannaco.com back after something goes wrong. The site runs
entirely on Cloudflare (Worker `retreats-canna-co`, D1 `retreats-canna-co`,
D1 `retreats-canna-co-offsite`). It never depends on the office PC. The PC
only matters for deploying and for holding copies of keys and restore points.

## What protects what

| Layer | What it covers | Kept for | Where |
| --- | --- | --- | --- |
| Worker versions | A bad deploy | Recent versions | Cloudflare |
| D1 Time Travel | Any database change, to the minute | 30 days | Cloudflare, plus the bookmark log `D:\retreats-canna-co-backups\restore-points.log`, written before every deploy |
| Automatic backups | Records, verified with fingerprints | Last 7 (daily, 09:00 UTC) | Main database, **Admin → Backups** |
| Off-site copies | The main database being damaged or wiped | Last 30 | Separate database `retreats-canna-co-offsite`, encrypted with `DATA_KEY` |
| Manual backups | Anything, before a risky change | Until deleted | **Admin → Backups** (download to keep a copy elsewhere) |

## 1. A deploy broke the site

1. List recent versions: `npx wrangler deployments list`
2. Go back one: `npx wrangler rollback` (or `npx wrangler rollback <version-id>`)
3. Check `https://retreatscannaco.com/health`.

Rolling back the code does not undo database changes. Schema steps (migrations)
only add tables and columns, so older code keeps working on a newer database.

## 2. Data was changed or deleted by mistake

**A few records.** Use **Admin → Backups**: restore the newest backup from
before the mistake. A checkpoint of the current state is taken first, so the
restore itself can be undone.

**Many records, or you need an exact moment.** Use Time Travel:

1. Find the bookmark: the line in `restore-points.log` from before the deploy,
   or a time: `npx wrangler d1 time-travel info retreats-canna-co --timestamp=2026-12-01T18:00:00Z`
2. Restore: `npx wrangler d1 time-travel restore retreats-canna-co --bookmark=<bookmark>`
3. Everything after that moment is undone. The command prints a bookmark for
   the state just before the restore, so it can be reversed the same way.

Never use `wrangler d1 export` on production. It locks the live database while
it runs and visitors get errors.

## 3. The main database is wiped or unusable

If Time Travel can still bring it back (within 30 days), use step 2 above. If it can't:

1. Point the Worker at a new, empty database. Create it with
   `npx wrangler d1 create retreats-canna-co-2`, put the new `database_id` in
   `wrangler.jsonc`, then deploy. The schema builds itself on the first request.
2. Set `ADMIN_SETUP_TOKEN` again (`npx wrangler secret put ADMIN_SETUP_TOKEN`)
   and create an owner at `/admin/setup`.
3. Go to **Admin → Backups → Off-site copies**, choose the newest copy and click
   **Bring back**. It is decrypted, then checked (fingerprints) before it is
   listed.
4. Restore that backup. The old accounts come back with it, so sign in again
   with your usual account. Delete the temporary owner, then delete
   `ADMIN_SETUP_TOKEN`.

**If the site itself won't run,** pull the copy down from this PC instead:

```
node devstack/offsite-fetch.mjs --list
node devstack/offsite-fetch.mjs <copy id> --key-file D:\retreats-canna-co-backups\DATA_KEY-production.txt
```

This writes a normal `.json.gz` backup file. Upload it on the Backups page once
the site runs again. The key is never printed.

## 4. Keys

| Secret | If lost |
| --- | --- |
| `DATA_KEY` | Encrypted fields can't be read (Authy secrets, policy numbers, contract and tax notes, people contact details, vendor licence numbers) and neither can off-site copies. **Cloudflare cannot show it again.** The only copies are `D:\retreats-canna-co-backups\DATA_KEY-production.txt` and your password manager. Keep both. |
| `SESSION_SECRET` | Everyone is signed out. Set a new one; nothing else is lost. |
| `HEALTH_TOKEN` | Set a new one in the Worker and in `.dev.vars`. |
| `SMTP_PASS` (Gmail app password, fallback only) | Make a new app password in the Google account. |

Never change `DATA_KEY` while encrypted data exists. A new key can't read data
that was encrypted with the old one.

## 5. Account, domain, email

- **Cloudflare account:** the Worker, both databases, DNS and Email Routing are
  all in one account. Protect it with two-step sign-in and a recovery code kept
  offline. An off-site copy guards against a damaged database, not against
  losing the account. For that, download a backup from **Admin → Backups** every
  month and keep it off the account.
- **Domain:** `retreatscannaco.com` uses Cloudflare DNS. Wherever it is
  registered, keep auto-renew on and the payment method current; an expired
  domain takes the site and the company email down together.
- **Email:** company addresses forward through Cloudflare Email Routing.
  Outgoing mail uses Cloudflare Email, with Gmail as the fallback. Check it
  on `/health/all` (the email check).

## Restore drill

`tests/restore-drill.test.ts` runs on every release check against the newest
production export. It:

1. backs the data up with files and copies the backup off-site, encrypted;
2. throws the main database away;
3. creates an owner on an empty database, brings the copy back and restores it;
4. checks that every table has the same rows and the foreign keys are intact,
   and times the recovery.

| Date | Data | Result | Time |
| --- | --- | --- | --- |
| 2026-12-01 | Production export of 2026-12-02 (95 rows in 17 checked tables) | All rows back, no broken links | 0.07 s for the recovery steps |

The drill times the software steps only. A real recovery also includes the
Cloudflare commands above and signing in, so plan for **about 15–30 minutes**
from deciding to recover to the site serving restored data.
