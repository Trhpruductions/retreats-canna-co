// The real app, run locally for the end-to-end tests (devstack/test-*.mjs):
// its own throw-away database (.devstack/e2e-state) and email through Mailpit
// over SMTP with a username and password, exactly the code path production
// uses with Gmail. Nothing leaves this computer.
//   npx react-router dev --config vite.e2e.config.ts --port 4791

import { reactRouter } from "@react-router/dev/vite";
import { cloudflare } from "@cloudflare/vite-plugin";
import { defineConfig } from "vite";

import { buildInfoDefine } from "./devstack/build-info";

export default defineConfig({
  define: buildInfoDefine(),
  // Its own dependency cache: sharing node_modules/.vite with a dev server
  // that is already running (npm run dev, port 4700) let one re-optimise the
  // cache under the other, which stalled or dropped the test app mid-run.
  cacheDir: ".devstack/vite-e2e-cache",
  plugins: [
    cloudflare({
      viteEnvironment: { name: "ssr" },
      persistState: { path: ".devstack/e2e-state" },
      config: (config) => ({
        vars: {
          ...(config.vars ?? {}),
          SITE_URL: "http://localhost:4791",
          SMTP_HOST: "127.0.0.1",
          SMTP_PORT: "1025",
          SMTP_USER: "e2e-sender@example.test",
          SMTP_PASS: "mailpit-accepts-any-login",
          SMTP_FROM: "e2e-sender@example.test",
          ADMIN_SETUP_TOKEN: "e2e-setup-code-0123456789",
        },
      }),
    }),
    reactRouter(),
  ],
  resolve: { tsconfigPaths: true },
});
