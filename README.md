# Retreats Canna Co. Website

Responsive company website and an experimental local admin dashboard built with React, Vite, and React Router.

## Requirements

- Node.js LTS (includes npm)
- Git
- Visual Studio Code (recommended)

## Run Locally

1. Open the project folder in VS Code.
2. Open **Terminal → New Terminal**.
3. Run `npm install`.
4. Run `npm run dev`.
5. Open the local URL Vite prints, normally <http://localhost:5173>.

## Website Pages

- `/` — Home
- `/about` — About
- `/philosophy` — Philosophy
- `/company` — Company
- `/journal` — Journal and company updates
- `/sustainability` — Sustainability
- `/faq` — Frequently asked questions
- `/contact` — Contact form
- `/legal` — Legal notices

## Admin Dashboard

Open `/admin` on the local site, for example <http://localhost:5173/admin>.

Features in this demo dashboard:

- Overview and content totals
- Create, edit, and delete journal posts and company updates
- Create, edit, and delete announcements
- Create, edit, and delete FAQs
- Draft, published, and active status toggles
- Content search
- Inbox display, mark as read, and delete (empty until a backend is connected)
- JSON export and import backup
- Persistent browser storage via `localStorage`

## Security Limitations

The admin dashboard is **not** a production CMS or secured administrator portal.

- There is no authentication or server-side authorization.
- There is no backend or database.
- Content is stored only in the current browser's `localStorage`.
- Dashboard changes are not synchronized with the public website.
- Do not enter confidential or customer information.

Before production use, connect a backend and database, add secure authentication and authorization, validate inputs server-side, and wire publishing and contact form submissions to the backend.

## Build for Production

```bash
npm run build
```

Vite writes the production output to `dist/`. Preview the build locally with:

```bash
npm run preview
```

## Project Structure

```text
retreats-canna-vscode/
├── public/
│   └── favicon.svg
├── src/
│   ├── admin/
│   │   └── AdminDashboard.jsx
│   ├── components/
│   │   ├── Layout.jsx
│   │   └── Sections.jsx
│   ├── pages/
│   │   └── Pages.jsx
│   ├── App.jsx
│   ├── main.jsx
│   └── styles.css
├── index.html
├── package.json
├── vite.config.js
└── README.md
```

## Deployment

The site is hosted on Cloudflare Pages and connected to the GitHub repository [Trhpruductions/retreats-canna-co](https://github.com/Trhpruductions/retreats-canna-co).

| Setting | Value |
| --- | --- |
| Production branch | `main` |
| Framework preset | Vite |
| Build command | `npm run build` |
| Build output directory | `dist` |

Every push to `main` triggers an automatic build and deployment:

```bash
git add .
git commit -m "Update Retreats Canna Co website"
git push
```

## Secrets

Never commit `.env` files, passwords, or API keys. The `.gitignore` file excludes `node_modules/`, `dist/`, `.env`, and `.env.*`.

## Copyright

© 2025 Retreats Canna Co. All rights reserved.
