// Gives a test file a fresh, fully migrated database and the secrets the
// server code needs. Call `freshDatabase()` in beforeEach.

import { env } from "cloudflare:workers";

import { resetDatabaseState, database } from "~/lib/db.server";
import { TestD1 } from "./d1";

const vars = env as unknown as Record<string, unknown>;

export async function freshDatabase(): Promise<TestD1> {
  const db = new TestD1();
  vars.DB = db;
  vars.SESSION_SECRET = "test-session-secret-that-is-long-enough-0123456789";
  vars.ADMIN_SETUP_TOKEN = "test-setup-code-123456";
  vars.SITE_URL = "";
  resetDatabaseState();
  await database();
  return db;
}

/** A request as a browser on the site would send it. */
export function siteRequest(path = "/admin", init: RequestInit & { cookie?: string } = {}): Request {
  const headers = new Headers(init.headers);
  headers.set("Origin", "https://retreatscannaco.com");
  if (!headers.has("CF-Connecting-IP")) headers.set("CF-Connecting-IP", "203.0.113.7");
  if (init.cookie) headers.set("Cookie", init.cookie);
  return new Request(`https://retreatscannaco.com${path}`, { ...init, headers });
}
