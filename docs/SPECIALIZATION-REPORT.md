# Specialization directive: final report

Retreats Canna Co. · retreatscannaco.com · completed 2026-12-02

All seven phases of the specialization plan are built, tested, deployed and
committed (branches `website-rebuild` and `main` are identical). Everything
runs on the existing Cloudflare Workers Paid plan ($5/month). No new paid
service was added and the live site does not depend on the office PC.

Nothing in the site or its assistants states that the company or any product
is licensed, approved or allowed to sell. Today the records show **0 of 51**
planned products with an approved compliance file and the company-wide sales
switch **off**.

## What was built

| Phase | What it gives the company | Where |
| --- | --- | --- |
| 1 Product Intelligence | A compliance file per product: classification, ingredients, supplier, lab tests and COAs, label review, legal review. Only an owner approves, each review needs its evidence, legal comes last, and any edit reopens the file. A product can only show as available when its file is cleared **and** the sales switch is on. | Admin → Products → Compliance |
| 2 Compliance Command Center | Licences and permits with renewals, inspections (findings open corrective actions automatically), corrective actions, regulatory alerts linked to products, and deadlines on the calendar. | Admin → Compliance Center |
| 3 Legal Research Center | Library of legal authorities from official sources only (.gov, .mil, state .us), with citation, effective date, last-verified date, impact, confidence and attorney status. Research questions must cite the library. Official pages are re-checked daily and changes flagged. Seeded with 20 federal and Texas authorities. | Admin → Legal |
| 4 Company Intelligence | Company profile, ownership, contracts, insurance, IP, people, facilities, production plans and tax filings, plus vendor verification and an Executive Command Center over all of it. | Admin → Company, Admin → Executive |
| 5 AI Intelligence Center | Eight assistants on Cloudflare Workers AI's free daily allowance, with a hard stop before any charge (7,000 of the 10,000 free units a day, 40 questions per person). They see only what the person's role allows, must cite library entries, never change records, and log every question. An owner can switch them off. | Admin → AI |
| 6 Enterprise Security | Sensitive fields encrypted (Authy secrets, policy numbers, contract, tax and ownership notes, people's contact details, vendor licence data). Daily encrypted off-site backup copies in a separate database. A disaster-recovery runbook, a restore drill on every release, and a live security probe. | `docs/DISASTER-RECOVERY.md`, Admin → Backups |
| 7 Presentation | The public page **How we approach compliance**, with live counts from the records, linked from the About menu, footer, sitemap and Regulatory Disclosures. Every public page audited at six screen widths. | retreatscannaco.com/compliance |

## Live figures (2026-12-02)

| Record | Value |
| --- | --- |
| Planned products with an approved compliance file | 0 of 51 |
| Legal authorities tracked | 20, federal and Texas |
| Reviewed by an attorney | 0 of 20 |
| Last checked against an official source | 2026-12-01 |
| Company-wide sales switch | Off |

## Quality and security evidence

- **Release gate:** READY with 0 failures (2026-12-02). It ran 242 unit tests,
  156 sign-in checks, 44 email checks and 183 QA checks (every admin page for
  each of 5 roles, links, forms and security). It also ran migrations and the
  restore drill on a copy of production, plus the live security probe and
  production health.
- **Public pages:** 19 pages plus sign-in and account pages, at 320, 390, 768,
  1024, 1440 and 1920 px. Every one passed the axe WCAG 2.1 A/AA,
  overflow, tap-target and alt-text checks.
- **Live security probe:** 17 of 17 checks passed. No source or secret files
  are served and there are no open redirects. Headers in place: strict CSP
  with nonces, HSTS, nosniff. Cross-site form posts and other sites' CORS
  requests are refused, private pages need sign-in, and errors show no
  internals.
- **Dependencies:** `npm audit` reports 0 vulnerabilities.
- **Restore drill:** the main database was thrown away and recovered from the
  encrypted off-site copy, with every row back and no broken links.

## Deploys

Each deploy recorded a Time Travel restore point first (`D:\retreats-canna-co-backups\restore-points.log`).

| Phase | Version | Commit |
| --- | --- | --- |
| 1 | 620b761e | 8ee68ae |
| 2 | 9722deb9 | 809b4f5 |
| 3 | 96da5140 | f6c3ec1 |
| 4 | fe143916 | 44094c9 |
| 5 | (not recorded) | e013d7a |
| 6 | 90932242 | c093fc5 |
| 7 | 67c0128f | 53a0443 |

Each push to GitHub `main` is also rebuilt and deployed about a minute
later by Cloudflare (Workers Builds, from the same commit), so the live
version ID can be newer than the ones above. That rebuild records no restore
point; the local deploy before it does.

## After the report (2026-12-02)

- **Passwords may be any length** (owner decision); only an empty password,
  one that is a common word, or one containing the email name is refused.
- **Owner account #2 was deleted** at the owner's request, after a restore
  point. A new setup code is in `D:\retreats-canna-co-backups\SETUP-CODE.txt`;
  the owner creates the new account at `/admin/setup`, then the code is removed.

## For the owner

1. **Keep the encryption key safe.** Copy
   `D:\retreats-canna-co-backups\DATA_KEY-production.txt` into a password
   manager. Cloudflare cannot show it again, and without it the encrypted
   fields and off-site copies can't be read.
2. **Sign in once.** Your Authy secret is encrypted the first time you sign in
   after Phase 6. If the code step fails, report it.
3. **Fill the records with real facts as they exist:** entity details,
   ownership, insurers, suppliers, licences applied for. Empty is better than
   invented, and every status needs its evidence attached.
4. **Attorney review stays optional.** The 20 legal entries are labelled "not
   reviewed by an attorney" everywhere until you record a real review.
5. **Turning on sales is your decision alone.** Do it only once the company
   holds the licences and approvals the law requires, and record them on
   Regulatory Disclosures.

## Still open

- Which states beyond Texas the legal library should cover.
- Google Workspace (reply-as-company email) is on hold until you sign up.
- The yellow health lights clear by themselves within 24 hours. They come
  from a database blip during the Phase 5 deploy and from the security
  probe's own refused requests.
