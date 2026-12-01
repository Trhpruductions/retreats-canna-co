// Starts the real app on port 4791 with a fresh, throw-away database and email
// through Mailpit (vite.e2e.config.ts), for the end-to-end tests.

import { rmSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";

import { DATA, E2E_PORT, findSqlite, killTree, reactRouterCli, sleep, startDetached, startMailpit, waitForHttp } from "./lib.mjs";

export const E2E_BASE = `http://localhost:${E2E_PORT}`;
const STATE = join(DATA, "e2e-state");

export async function startE2eApp() {
  await startMailpit();
  rmSync(STATE, { recursive: true, force: true });
  const { pid, file } = startDetached("e2e-app", ...reactRouterCli(["dev", "--config", "vite.e2e.config.ts", "--port", String(E2E_PORT), "--strictPort"]));
  const up = await waitForHttp(`${E2E_BASE}/health`, 150_000);
  if (!up) {
    killTree(pid);
    throw new Error(`The test copy of the app did not start. See ${file}`);
  }
  // First request runs the database migrations; wait for a healthy answer.
  for (let i = 0; i < 30; i++) {
    const r = await fetch(`${E2E_BASE}/health`).catch(() => null);
    if (r && r.status < 500) break;
    await sleep(1000);
  }
  return {
    pid,
    logFile: file,
    stop: () => killTree(pid),
    /** Runs SQL directly against the test database (to age tokens or sessions, or inspect rows). */
    sql(statement, ...args) {
      const file = findSqlite(STATE);
      if (!file) throw new Error("Test database file not found");
      const db = new DatabaseSync(file);
      try {
        const st = db.prepare(statement);
        return /^\s*select/i.test(statement) ? st.all(...args) : st.run(...args);
      } finally {
        db.close();
      }
    },
  };
}
