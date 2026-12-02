# Phase 8: Final quality assurance report

Date: 2026-12-01 · Commit `92e6d7c` · Live version `4becddea` on https://retreatscannaco.com

## Result

Release gate: **READY**: 39 pass, 0 fail, 3 warnings (listed below).

| Suite | Result |
| --- | --- |
| Unit, integration and migration tests (vitest, real SQLite) | 176 / 176 |
| Sign-in end to end (`npm run dev:test:auth`) | 156 / 156 |
| Email end to end through Mailpit (`npm run dev:test:email`) | 44 / 44 |
| **New:** site quality end to end (`npm run dev:test:qa`) | 155 / 155 |
| Mobile layout at 375 px, in a real browser | 56 pages checked, no sideways scrolling |
| Live production checks after deploy | all green |

## What each directive item was checked with

| Directive item | How it was tested |
| --- | --- |
| Every public page | All 26 public addresses, one article, one product and the 404 page. Each must answer 200 and have a title, description, canonical link, `lang`, viewport tag, the 21+ notice, the disclaimer link, exactly one `<h1>` and alt text on every image. It must also show no `undefined`, `null`, `NaN` or `Invalid Date`. The account pages must be `noindex`. |
| Every link | All 71 internal links (including the sitemap's) and every image and script on the public site resolve. The 4 old addresses redirect permanently. |
| Every form | Public forms: each of the 4 inquiry forms rejects an empty submission and saves a complete one. The spam trap and the "too fast" check work. The launch list needs 21+ consent. Admin forms: all 21 "new …" forms answer an empty submission with validation messages, never a crash. Sign-in, reset, Authy, backup and restore forms are covered by the sign-in suite. |
| Every button / admin module | All 50 admin pages open for the owner without broken values. They are never cached and are kept out of search engines. |
| Every role | A real account was created for each role. Each was forced to change its temporary password and set up Authy, then checked against all 50 admin pages: exactly the allowed pages open and the rest are refused. Writes outside the role (expenses, users, tasks, news, settings, backups) were posted directly and refused by the server. An admin cannot create an owner or restore. Signed out, every admin page leads to sign-in. |
| Mobile layouts | Built-in browser at 375×812 with a signed-in test owner: 24 public pages and 32 admin pages, all within the screen width. |
| Database persistence | Created, edited and re-read a task. The changes are stored, shown in the list and written to the audit log. |
| Backups | Make, verify, download (password), tamper detection, restore, checkpoint undo and the daily schedule: 9 unit tests plus the end-to-end restore in the sign-in suite. |
| Security | CSP with frame-ancestors, X-Frame-Options DENY, nosniff, Referrer-Policy, HSTS (live), request IDs. Forms from another site are refused (403). Password guessing is rate-limited. Private files, exports and backup downloads are refused when signed out. No stack traces are shown. Over HTTPS the session cookie is `__Host-`, HttpOnly, Secure and SameSite (unit test). A secret scan of every tracked file is clean. |
| Automated tests | All of the above now run in `npm run release:check`, which `npm run deploy` requires. |
| Deployment configuration | `wrangler.jsonc`: production SITE_URL, D1 binding, custom domains, observability on, daily cron `0 9 * * *` (03:00 Texas). |
| Production deployment | Live after deploy: public pages 200, `/health` green on database, email, sign-in and config. `/health/all` refused signed out (403). Admin and finance pages redirect to sign-in. Security headers present. |

## Defects found and fixed

1. **Viewers and business-relations users could open the empty "new product" and "new article" forms.** Saving was already refused by the server, so no data was at risk. The forms now require publishing rights.
2. **The Finance year picker shrank to "20." on phones.** It now keeps room for the full year.
3. **The daily-backup scheduler code had been deployed but never committed.** It was missing from git, so a fresh deploy from GitHub would have lost the nightly backup. It is now committed.
4. **The test copy of the app could stall or drop out when the regular dev server was also running**, because both shared Vite's dependency cache. This caused an intermittent email-suite failure. The test copy now has its own cache.
5. **Secure-cookie flags had no test.** They are now covered over HTTPS.

## Open items (not defects)

- **HEALTH_TOKEN is not set.** Optional. Setting it lets the release gate run the detailed live checks (SMTP login, database) against production.
- **No linter is configured.** TypeScript strict mode is the static check.
- **First manual backup.** Make a complete backup in Admin → Backups and download it somewhere off the site.
- **Product names that make health claims.** Rename them before products are published (noted earlier).
