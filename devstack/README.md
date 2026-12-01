# Local dev stack, monitoring and release gate

Everything that catches problems **before** they reach retreatscannaco.com:
a local email catch-all (Mailpit), structured logs with request ids, grouped
error capture (server, database, email, browser), real health checks, a
monitoring page, end-to-end sign-in and email tests, and a release gate that
blocks a deploy when something critical is broken.

## What this project actually is (so the tooling fits it)

| Part | What it is | Locally |
| --- | --- | --- |
| App | React Router 8 (frontend + server in one) on **Cloudflare Workers** | `workerd`, Cloudflare's own runtime, via Vite |
| Database | **Cloudflare D1** (SQLite) | a local SQLite file under `.wrangler/state` |
| Email (production) | Gmail SMTP (`retreatshomeoffical@gmail.com`, app password) | **Mailpit** — nothing leaves the PC |
| Sign-in | Custom: email + password (PBKDF2) + Authy/TOTP, sessions in D1 | same code |
| Logs | JSON lines → Cloudflare logs (`wrangler tail`) | `.devstack/logs/*.log` |

There is no separate database server, Redis or worker queue, and Docker is not
installed on this PC, so the stack runs natively. `devstack/docker-compose.yml`
is there for a PC that prefers Mailpit in Docker.

## First-time setup

```powershell
npm install
npm run dev:install      # Mailpit v1.33.1 into .tools\mailpit (SHA-256 verified)
copy .dev.vars.example .dev.vars   # then fill in SESSION_SECRET (and ADMIN_SETUP_TOKEN on a fresh DB)
npm run env:check
```

## Everyday commands

| Command | PowerShell | What it does |
| --- | --- | --- |
| `npm run dev:stack` | `.\devstack\ps\dev-stack.ps1` | Starts Mailpit + the app in the background |
| `npm run dev:stop` | `.\devstack\ps\dev-stop.ps1` | Stops both |
| `npm run dev:status` | `.\devstack\ps\dev-status.ps1` | What is running |
| `npm run dev:health` | `.\devstack\ps\dev-health.ps1` | Real health checks; writes an incident report if red |
| `npm run dev:logs` | `.\devstack\ps\dev-logs.ps1` | Readable logs (see filters below) |
| `npm run dev:test` | `.\devstack\ps\dev-test.ps1` | All tests: unit + integration, sign-in e2e, email e2e |
| `npm run dev:test:auth` | | Sign-in end-to-end only |
| `npm run dev:test:email` | | Email end-to-end only |
| `npm run dev:reset` | `.\devstack\ps\dev-reset.ps1` | Clears Mailpit, test DB, logs, reports (`-- --all` also wipes the local dev DB, after a backup) |
| `npm run env:check` | `.\devstack\ps\env-check.ps1` | Local settings (names only, never values) |
| `npm run env:check:prod` | `.\devstack\ps\env-check.ps1 -Prod` | Production Cloudflare secrets (names only) |
| `npm run release:check` | `.\devstack\ps\release-check.ps1` | The release gate |
| `npm run deploy` | | **Runs the release gate first**; deploys only if it passes |
| `npm run deploy:unsafe` | | Emergency deploy without the gate |

### Addresses while the stack runs

- App: http://localhost:4700 — Admin: http://localhost:4700/admin
- **Monitoring page:** http://localhost:4700/admin/system
- Health JSON: http://localhost:4700/health/all (also `/health/database`, `/health/email`, `/health/auth`, `/health/config`, `/health/frontend`, `/health/services`)
- **Mailpit inbox:** http://localhost:8025 — every email the app sends in development, with HTML, text, headers, links; searchable.

### Logs

```powershell
npm run dev:logs                              # last 200 lines of the app log
npm run dev:logs -- --level error             # errors only
npm run dev:logs -- --request 8F2A1C...       # everything for one request id
npm run dev:logs -- --grep forgot --lines 50
npm run dev:logs -- --service mailpit
```

Each response carries an `X-Request-Id` header; the same id appears in the log
lines, on recorded errors, on email and sign-in events, and in error reports
sent from the browser, so one failing click can be followed from the browser
through the server into the database or mail server. Log files rotate daily
and at 20 MB; 14 days are kept (`.devstack/logs`).

## How errors are caught

- **Server:** every request is wrapped (`workers/app.ts`): unhandled
  exceptions, every 5xx, and 401/403/409/422/429 answers are recorded.
  Page-rendering errors via `handleError` (`app/entry.server.tsx`).
- **Database:** every failed query (the SQL shape, never the values) and any
  failed migration (`app/lib/db.server.ts`).
- **Email:** every attempt is recorded in `email_events`; every failure is a
  critical `smtp`/`email` error with a plain-English root cause (for example
  "Gmail rejected the login: the app password is wrong or revoked").
- **Browser:** JavaScript errors, unhandled promise rejections, React crashes,
  failed requests (5xx and network failures) and `console.error`, sent to
  `/api/client-error` (`app/lib/client-errors.ts`).
- **Sign-in:** registration, verification, password, code, reset and setup
  outcomes in `auth_events`.

Errors are grouped by fingerprint (category + message + location), with a
count, first/last seen and the latest request id. Passwords, hashes, tokens,
codes, cookies and secrets are stripped before anything is stored; email
addresses are masked (`j•••@gmail.com`). All of it shows on **/admin/system**,
with a copyable incident report for each error.

## Health checks are real

| Check | What it actually does |
| --- | --- |
| database | runs a query; compares applied schema steps with the code; counts recent DB errors |
| email | **logs in to the mail server** (Gmail in production, Mailpit locally) without sending; last attempt; failures in 24 h |
| auth | session secret present; hashes and checks a password; RFC 6238 test vector; sign-in tables exist; an owner with Authy exists |
| config | required settings present and sane (names only) |
| frontend | errors reported by visitors' browsers in 24 h |
| services | build/commit, environment, Mailpit (locally), critical errors in the last hour |

`/health` (public) gives only the lights. Details need the local stack, a
signed-in owner/admin, or `Authorization: Bearer <HEALTH_TOKEN>` (optional
production secret: `npx wrangler secret put HEALTH_TOKEN`).

## The release gate (`npm run release:check`)

Runs, in order: dependencies (+ `npm audit`), environment (local + production
secret names), build, type check, lint (reported as a warning: no linter is
configured — not faked), unit + integration tests, **migrations against a copy
of the newest production backup**, the sign-in end-to-end suite, the email
end-to-end suite, a secret scan of tracked files, production configuration,
and production `/health`.

Any critical failure prints **RELEASE BLOCKED**, writes an incident report and
exits 1, so `npm run deploy` stops. Reports: `.devstack/reports/`
(`release-check-latest.md`, plus Markdown + JSON per run; incidents in
`.devstack/reports/incidents/`).

## Troubleshooting

| Symptom | Check | Fix |
| --- | --- | --- |
| No emails locally | `npm run dev:status` | `npm run dev:stack` (Mailpit must run); remove any `SMTP_*` from `.dev.vars` |
| Emails fail in production | /admin/system → Email, or `/health/email` | "535 / BadCredentials" = Gmail app password wrong or revoked: make a new one, then `Get-Clipboard \| npx wrangler secret put SMTP_PASS` |
| Sign-in fails | /admin/system → Sign-in monitor (reason per attempt) | team vs member sign-in are separate pages; "wrong code" = check phone time sync |
| Page error | the error page / response header `X-Request-Id` | `npm run dev:logs -- --request <id>` or /admin/system |
| Schema error ("no such table") | `/health/database` | a migration failed; see the `migration` error; restore from `D:\retreats-canna-co-backups` if needed |
| App will not start | `.devstack/logs/app-*.log` | port 4700 busy? `npm run dev:stop`, then `npm run dev:stack` |
| e2e tests fail to start | `.devstack/logs/e2e-app-*.log` | port 4791 busy, or Mailpit missing (`npm run dev:install`) |
| Release blocked | `.devstack/reports/release-check-latest.md` | fix each FAIL row, run again |

## Folder layout

```
devstack/            the tooling (committed)
  cli.mjs            up / down / status / health / logs / reset / install
  lib.mjs            shared helpers (processes, logs, Mailpit API, reports, incidents)
  e2e-app.mjs        starts a throw-away copy of the app for the e2e suites
  test-auth.mjs      sign-in end-to-end + security tests
  test-email.mjs     email end-to-end tests
  env-check.mjs      configuration checker
  release-check.mjs  the release gate
  build-info.ts      commit/branch/time baked into each build
  ps/*.ps1           PowerShell wrappers
  docker-compose.yml optional Mailpit in Docker
vite.e2e.config.ts   the app wired to Mailpit with a throw-away database
.devstack/           runtime data, ignored by git (logs, reports, Mailpit DB, test DB, pids)
.tools/              Mailpit binary, ignored by git
app/lib/log.server.ts       logger, request context, error/email/sign-in recording
app/lib/health.server.ts    the health checks
app/lib/client-errors.ts    browser error reporting
app/routes/health.ts        /health endpoints
app/routes/admin/system.tsx the monitoring page
```
