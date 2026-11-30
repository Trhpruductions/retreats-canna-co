// Limits how often one visitor can do something (send a form, try to sign in).
// Attempts are counted per fixed window of time in the database, keyed by a
// scrambled form of the visitor's address, never the address itself.

import { database } from "~/lib/db.server";

export type RateLimitResult = {
  allowed: boolean;
  /** How many more attempts fit in the current window. */
  remaining: number;
  /** Seconds until the window resets. Meaningful when not allowed. */
  retryAfterSeconds: number;
};

/**
 * Counts one attempt and says whether it is within the limit.
 *
 * @param bucket  what is being limited, e.g. "inquiry" or "login"
 * @param key     who is being limited, e.g. a scrambled address or an email
 * @param limit   attempts allowed per window
 * @param windowSeconds  length of the window
 */
export async function rateLimit(
  bucket: string,
  key: string,
  limit: number,
  windowSeconds: number,
  now = Date.now(),
): Promise<RateLimitResult> {
  const db = await database();
  const nowSeconds = Math.floor(now / 1000);
  const windowStart = nowSeconds - (nowSeconds % windowSeconds);

  const row = await db
    .prepare(
      `INSERT INTO rate_limits (bucket, key, window_start, count) VALUES (?, ?, ?, 1)
       ON CONFLICT (bucket, key, window_start) DO UPDATE SET count = count + 1
       RETURNING count`,
    )
    .bind(bucket, key, windowStart)
    .first<{ count: number }>();
  const count = row?.count ?? 1;

  // Now and then, sweep out counters from windows that ended long ago.
  if (count === 1 && nowSeconds % 20 === 0) {
    await db.prepare("DELETE FROM rate_limits WHERE window_start < ?").bind(nowSeconds - 3 * 24 * 60 * 60).run();
  }

  return {
    allowed: count <= limit,
    remaining: Math.max(0, limit - count),
    retryAfterSeconds: windowStart + windowSeconds - nowSeconds,
  };
}

/** Clears a counter, e.g. the failed sign-in count after a successful sign-in. */
export async function clearRateLimit(bucket: string, key: string): Promise<void> {
  const db = await database();
  await db.prepare("DELETE FROM rate_limits WHERE bucket = ? AND key = ?").bind(bucket, key).run();
}

/** "in about 5 minutes", for messages shown to people who hit a limit. */
export function waitText(seconds: number): string {
  if (seconds < 90) return "in about a minute";
  if (seconds < 3600) return `in about ${Math.ceil(seconds / 60)} minutes`;
  return `in about ${Math.ceil(seconds / 3600)} hours`;
}
