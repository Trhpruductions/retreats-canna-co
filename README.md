# Retreats Canna Co. — official website

**Find Your Retreat.** 51 planned products. One vision. One growing family.

The official website of Retreats Canna Co.: a multi-page brand site with a
product catalog built for the 51 planned products, working business inquiry
forms, and a secure admin dashboard for managing everything.

The company is in development. The site is built to say so everywhere it
matters: products are shown as planned or in development, no purchasing exists,
and nothing claims a facility, license or approval the company does not hold.

## What is in it

**Public pages:** Home, About Us, Our Products (catalog and a page per
product), Cultivation & Production, Partnerships, Investor & Business
Inquiries, Community, News & Updates, Careers & Opportunities, Contact, FAQ,
and Legal (Privacy Policy, Terms and Conditions, Website Disclaimer, Age
Verification, Regulatory Disclosures). Visitors confirm they are 21 or older
on their first visit.

**Inquiry forms:** manufacturer, supplier, investor and general. Every
submission is checked on the server, screened for automated spam, limited per
visitor, and stored privately for the admin inbox.

**Admin dashboard** at `/admin`:

| Area | What you can do |
| --- | --- |
| Products | Add, edit, delete, hide or publish; development status; availability; images; categories |
| Website content | Edit homepage, About and company text; news articles; announcements; FAQs |
| Inquiries | Read, mark status, keep internal notes, reply by email, delete, download as a spreadsheet |
| Media | Upload and manage logo copies, product images, backgrounds and graphics |
| Administration | Users with roles, settings, dashboard layout, activity log, content backups |

**Roles:**

| Role | Can do |
| --- | --- |
| Owner | Everything, including other owners and the compliance switches |
| Administrator | Everything except managing owners and the compliance switches |
| Editor | Products, news, announcements, FAQs, page text and media |
| Business relations | Reads and manages inquiries; can view content |
| Viewer | Can look, cannot change anything |

**Two compliance switches (owners only, in Settings):**
- *Legal pages reviewed* removes the "working draft" notice from the legal pages.
  Turn it on only after a qualified attorney has reviewed them.
- *Sales authorized* allows a product to be marked "Available". It adds no
  checkout. Turn it on only when the business holds every license and approval
  it needs.

## The official logo

The original artwork is kept untouched at
`brand/retreats-canna-co-emblem-original.png`. Every copy the site uses
(header, footer, favicon, share image, age check) is the whole emblem resized,
made by `python scripts/brand-assets.py`. Never edit the copies by hand:
rebuild them from the original.

## Run it on your computer

Requires Node.js 22 or newer.

```bash
npm install
cp .dev.vars.example .dev.vars    # then fill in the two values (see below)
npm run dev                       # http://localhost:5173
```

The first time you open `/admin`, it asks you to create the owner account.
You need the `ADMIN_SETUP_TOKEN` from `.dev.vars` for that.

Other commands:

| Command | What it does |
| --- | --- |
| `npm test` | Unit tests for the validation, permission and wording rules |
| `npm run typecheck` | Type checks the whole project |
| `npm run build` | Production build |
| `node scripts/capture.mjs --paths /,/about --sizes 1440x900,390x844` | Opens pages in a hidden browser, checks them and saves screenshots |

## Secrets

Two values, never committed (`.dev.vars` is ignored by git):

- `SESSION_SECRET`: at least 32 random characters. Protects sign-in sessions and form tokens.
- `ADMIN_SETUP_TOKEN`: a code you choose, needed once to create the first owner account.

Generate a strong value with:

```bash
node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"
```

## Put it online (Cloudflare)

The site runs on Cloudflare Workers with a Cloudflare D1 database. The
database tables are created automatically on the first visit.

1. `npx wrangler login`
2. `npx wrangler d1 create retreats-canna-co` and paste the `database_id` it prints into `wrangler.jsonc`.
3. Set the secrets: `npx wrangler secret put SESSION_SECRET` and `npx wrangler secret put ADMIN_SETUP_TOKEN`.
4. Set `SITE_URL` in `wrangler.jsonc` to the real address once the domain is chosen.
5. `npm run deploy`, then open `/admin` on the live site and create the owner account.

This replaces the earlier Cloudflare Pages setup (a static Vite build). The new
site needs a server for the forms, database and admin area, so it deploys as a
Worker instead.

## Before going public

The admin dashboard keeps this checklist; the short version:

- Add the finalized product list (the catalog is ready for all 51).
- Set the public contact email and social links in Settings.
- Fill in the company facts in `app/content/legal-facts.ts` (legal name, address, governing law and more).
- Have a qualified attorney review the legal pages, then record it in Settings.
- Give a second trusted person an account.

## Project layout

```text
app/
  routes/          one file per page; routes.ts lists every address
  routes/admin/    the admin dashboard
  components/      shared pieces (header, footer, forms, emblem, scene)
  content/         editable page text and its built-in wording
  lib/             data, security, validation, permissions (*.server.ts never reach the browser)
  styles/          design tokens, base styles, one stylesheet per page
brand/             the original emblem and the share-card source
public/            the emblem copies, icons and share card
scripts/           asset builders and the page checker
tests/             unit tests
workers/app.ts     the server entry point (security headers, cross-site protection)
```

© Retreats Canna Co. All rights reserved.
