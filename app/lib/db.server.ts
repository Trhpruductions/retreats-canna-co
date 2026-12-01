// The database: its tables, and the steps that bring an empty or older
// database up to date.
//
// The site keeps everything in one SQLite database (Cloudflare D1). There is
// no separate "run the migrations" chore: the first request after a deploy
// checks which numbered steps below have been applied and applies the rest,
// each one all-or-nothing. To change the database, add a NEW step at the end;
// never edit a step that has already shipped.

import { env } from "~/lib/env.server";
import { SEED_STATEMENTS } from "~/lib/seed.server";

export type Statement = { sql: string; args?: unknown[] };

type Migration = { id: number; name: string; statements: Statement[] };

const s = (sql: string): Statement => ({ sql });

const MIGRATIONS: Migration[] = [
  {
    id: 1,
    name: "initial tables",
    statements: [
      // People who can sign in to the admin area.
      s(`CREATE TABLE users (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        email TEXT NOT NULL UNIQUE COLLATE NOCASE,
        name TEXT NOT NULL,
        role TEXT NOT NULL CHECK (role IN ('owner','admin','editor','relations','viewer')),
        password_hash TEXT NOT NULL,
        disabled INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        last_login_at TEXT
      )`),
      // Signed-in sessions. Only a hash of each session token is stored.
      s(`CREATE TABLE sessions (
        token_hash TEXT PRIMARY KEY,
        user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        created_at TEXT NOT NULL,
        expires_at TEXT NOT NULL,
        ip_hash TEXT,
        user_agent TEXT
      )`),
      s(`CREATE INDEX sessions_user ON sessions(user_id)`),
      // Counters behind the limits on sign-in attempts and form submissions.
      s(`CREATE TABLE rate_limits (
        bucket TEXT NOT NULL,
        key TEXT NOT NULL,
        window_start INTEGER NOT NULL,
        count INTEGER NOT NULL,
        PRIMARY KEY (bucket, key, window_start)
      )`),
      // Uploaded files. The bytes live in media_chunks, in pieces of up to 1 MB.
      s(`CREATE TABLE media (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        public_id TEXT NOT NULL UNIQUE,
        filename TEXT NOT NULL,
        content_type TEXT NOT NULL,
        size INTEGER NOT NULL,
        width INTEGER,
        height INTEGER,
        kind TEXT NOT NULL CHECK (kind IN ('logo','product','background','graphic','news','other')),
        alt TEXT NOT NULL DEFAULT '',
        sha256 TEXT NOT NULL,
        created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
        created_at TEXT NOT NULL
      )`),
      s(`CREATE TABLE media_chunks (
        media_id INTEGER NOT NULL REFERENCES media(id) ON DELETE CASCADE,
        seq INTEGER NOT NULL,
        data BLOB NOT NULL,
        PRIMARY KEY (media_id, seq)
      )`),
      s(`CREATE TABLE categories (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        slug TEXT NOT NULL UNIQUE,
        name TEXT NOT NULL,
        description TEXT NOT NULL DEFAULT '',
        sort_order INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      )`),
      s(`CREATE TABLE products (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        slug TEXT NOT NULL UNIQUE,
        name TEXT NOT NULL,
        category_id INTEGER REFERENCES categories(id) ON DELETE SET NULL,
        summary TEXT NOT NULL DEFAULT '',
        description TEXT NOT NULL DEFAULT '',
        additional_info TEXT NOT NULL DEFAULT '',
        image_media_id INTEGER REFERENCES media(id) ON DELETE SET NULL,
        image_alt TEXT NOT NULL DEFAULT '',
        dev_status TEXT NOT NULL DEFAULT 'planned'
          CHECK (dev_status IN ('planned','research','development','awaiting_regulatory_approval','approved_for_publication')),
        availability TEXT NOT NULL DEFAULT 'not_available'
          CHECK (availability IN ('not_available','coming_soon','available')),
        sort_order INTEGER NOT NULL DEFAULT 0,
        published INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      )`),
      s(`CREATE INDEX products_public ON products(published, sort_order)`),
      s(`CREATE TABLE news_posts (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        slug TEXT NOT NULL UNIQUE,
        title TEXT NOT NULL,
        category TEXT NOT NULL DEFAULT 'business'
          CHECK (category IN ('business','website','product','partnership','community','milestone')),
        excerpt TEXT NOT NULL DEFAULT '',
        body TEXT NOT NULL DEFAULT '',
        cover_media_id INTEGER REFERENCES media(id) ON DELETE SET NULL,
        cover_alt TEXT NOT NULL DEFAULT '',
        status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','published')),
        published_at TEXT,
        author_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      )`),
      s(`CREATE INDEX news_public ON news_posts(status, published_at)`),
      s(`CREATE TABLE announcements (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        title TEXT NOT NULL,
        message TEXT NOT NULL DEFAULT '',
        link_url TEXT,
        link_label TEXT,
        active INTEGER NOT NULL DEFAULT 0,
        starts_at TEXT,
        ends_at TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      )`),
      s(`CREATE TABLE faqs (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        question TEXT NOT NULL,
        answer TEXT NOT NULL,
        sort_order INTEGER NOT NULL DEFAULT 0,
        published INTEGER NOT NULL DEFAULT 1,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      )`),
      // Everything sent through the website's forms. Private: admin area only.
      s(`CREATE TABLE inquiries (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        kind TEXT NOT NULL CHECK (kind IN ('manufacturer','supplier','investor','general')),
        name TEXT NOT NULL,
        email TEXT NOT NULL,
        company TEXT NOT NULL DEFAULT '',
        details TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'new' CHECK (status IN ('new','read','in_progress','closed','spam')),
        notes TEXT NOT NULL DEFAULT '',
        ip_hash TEXT,
        user_agent TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      )`),
      s(`CREATE INDEX inquiries_inbox ON inquiries(status, created_at)`),
      s(`CREATE INDEX inquiries_kind ON inquiries(kind, created_at)`),
      // Edits to page text made in the admin area. Anything not here uses the built-in wording.
      s(`CREATE TABLE content_overrides (
        page TEXT NOT NULL,
        key TEXT NOT NULL,
        value TEXT NOT NULL,
        updated_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
        updated_at TEXT NOT NULL,
        PRIMARY KEY (page, key)
      )`),
      s(`CREATE TABLE settings (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL,
        updated_at TEXT NOT NULL
      )`),
      // Who changed what, and when.
      s(`CREATE TABLE activity_log (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
        user_email TEXT NOT NULL,
        action TEXT NOT NULL,
        entity_type TEXT NOT NULL,
        entity_id TEXT,
        summary TEXT NOT NULL,
        ip_hash TEXT,
        created_at TEXT NOT NULL
      )`),
      s(`CREATE INDEX activity_recent ON activity_log(created_at)`),
    ],
  },
  { id: 2, name: "starting content", statements: SEED_STATEMENTS },
  {
    id: 3,
    name: "product details, lab results and the launch list",
    statements: [
      // Product facts a cannabis catalog shows. All optional: a field left
      // empty is simply not shown on the website.
      s(`ALTER TABLE products ADD COLUMN product_format TEXT NOT NULL DEFAULT ''`),
      s(`ALTER TABLE products ADD COLUMN net_quantity TEXT NOT NULL DEFAULT ''`),
      s(`ALTER TABLE products ADD COLUMN strain_type TEXT NOT NULL DEFAULT ''`),
      // The certificate of analysis (lab report) for the product, as an uploaded PDF.
      s(`ALTER TABLE products ADD COLUMN coa_media_id INTEGER REFERENCES media(id) ON DELETE SET NULL`),
      s(`ALTER TABLE products ADD COLUMN coa_label TEXT NOT NULL DEFAULT ''`),
      // People who asked to hear when the company launches. Private: admin area only.
      s(`CREATE TABLE launch_signups (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        email TEXT NOT NULL UNIQUE COLLATE NOCASE,
        interests TEXT NOT NULL DEFAULT '',
        consent_text TEXT NOT NULL,
        ip_hash TEXT,
        created_at TEXT NOT NULL
      )`),
      s(`CREATE INDEX launch_recent ON launch_signups(created_at)`),
    ],
  },
  {
    id: 4,
    name: "session idle timeout, forced password change, protected activity log",
    statements: [
      // When a session was last used, so an idle session can expire.
      s(`ALTER TABLE sessions ADD COLUMN last_seen_at TEXT`),
      // Set when someone else chose this person's password; they must pick their own.
      s(`ALTER TABLE users ADD COLUMN must_change_password INTEGER NOT NULL DEFAULT 0`),
      // The activity log is a record, not a document: nothing may rewrite or
      // remove a line. The one change allowed is the one the database makes
      // itself when an account is deleted (user_id becomes empty; the email
      // stays, so the history still says who did it).
      s(`CREATE TRIGGER activity_log_no_delete BEFORE DELETE ON activity_log
         BEGIN SELECT RAISE(ABORT, 'The activity log cannot be changed.'); END`),
      s(`CREATE TRIGGER activity_log_no_update BEFORE UPDATE ON activity_log
         WHEN NOT (
           NEW.user_id IS NULL AND OLD.user_id IS NOT NULL
           AND NEW.id = OLD.id AND NEW.user_email = OLD.user_email AND NEW.action = OLD.action
           AND NEW.entity_type = OLD.entity_type AND NEW.entity_id IS OLD.entity_id
           AND NEW.summary = OLD.summary AND NEW.ip_hash IS OLD.ip_hash AND NEW.created_at = OLD.created_at
         )
         BEGIN SELECT RAISE(ABORT, 'The activity log cannot be changed.'); END`),
      s(`CREATE INDEX activity_entity ON activity_log(entity_type, entity_id)`),
    ],
  },
  {
    id: 5,
    name: "two-step sign-in",
    statements: [
      // The authenticator secret (base32), whether it is switched on, the last
      // 30-second step used (so no code works twice), and hashed recovery codes.
      s(`ALTER TABLE users ADD COLUMN totp_secret TEXT`),
      s(`ALTER TABLE users ADD COLUMN totp_enabled INTEGER NOT NULL DEFAULT 0`),
      s(`ALTER TABLE users ADD COLUMN totp_last_step INTEGER NOT NULL DEFAULT 0`),
      s(`ALTER TABLE users ADD COLUMN recovery_codes TEXT NOT NULL DEFAULT ''`),
      // The short pause between a correct password and the code.
      s(`CREATE TABLE login_challenges (
        token_hash TEXT PRIMARY KEY,
        user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        next TEXT NOT NULL DEFAULT '/admin',
        tries INTEGER NOT NULL DEFAULT 0,
        ip_hash TEXT NOT NULL,
        created_at TEXT NOT NULL,
        expires_at TEXT NOT NULL
      )`),
      s(`CREATE INDEX login_challenges_user ON login_challenges(user_id)`),
    ],
  },
  {
    id: 6,
    name: "member accounts",
    statements: [
      // Public visitors' accounts. Entirely separate from the team's `users`:
      // different table, sessions and cookie, so a member can never reach the
      // admin area, whatever their account says.
      s(`CREATE TABLE members (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        email TEXT NOT NULL UNIQUE COLLATE NOCASE,
        name TEXT NOT NULL,
        password_hash TEXT NOT NULL,
        email_verified_at TEXT,
        age_confirmed_at TEXT NOT NULL,
        terms_accepted_at TEXT NOT NULL,
        launch_updates INTEGER NOT NULL DEFAULT 0,
        disabled INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        last_login_at TEXT
      )`),
      s(`CREATE TABLE member_sessions (
        token_hash TEXT PRIMARY KEY,
        member_id INTEGER NOT NULL REFERENCES members(id) ON DELETE CASCADE,
        created_at TEXT NOT NULL,
        last_seen_at TEXT NOT NULL,
        expires_at TEXT NOT NULL,
        ip_hash TEXT,
        user_agent TEXT
      )`),
      s(`CREATE INDEX member_sessions_member ON member_sessions(member_id)`),
      // Single-use links sent by email: confirm an address, reset a password.
      s(`CREATE TABLE member_tokens (
        token_hash TEXT PRIMARY KEY,
        member_id INTEGER NOT NULL REFERENCES members(id) ON DELETE CASCADE,
        purpose TEXT NOT NULL CHECK (purpose IN ('verify','reset')),
        created_at TEXT NOT NULL,
        expires_at TEXT NOT NULL
      )`),
      s(`CREATE INDEX member_tokens_member ON member_tokens(member_id, purpose)`),
      s(`CREATE TABLE member_saved_products (
        member_id INTEGER NOT NULL REFERENCES members(id) ON DELETE CASCADE,
        product_slug TEXT NOT NULL,
        created_at TEXT NOT NULL,
        PRIMARY KEY (member_id, product_slug)
      )`),
    ],
  },
];

// ── Access ───────────────────────────────────────────────────────────────────

let ready: Promise<void> | null = null;

/** The database, guaranteed to have every table. Await this before any query. */
export async function database(): Promise<D1Database> {
  ready ??= migrate().catch((error) => {
    ready = null;
    throw error;
  });
  await ready;
  return env.DB;
}

async function appliedIds(db: D1Database): Promise<Set<number>> {
  const { results } = await db.prepare("SELECT id FROM schema_migrations").all<{ id: number }>();
  return new Set(results.map((row) => row.id));
}

async function migrate(): Promise<void> {
  const db = env.DB;
  if (!db) throw new Error("The database is not connected. Check the DB binding in wrangler.jsonc.");

  await db
    .prepare("CREATE TABLE IF NOT EXISTS schema_migrations (id INTEGER PRIMARY KEY, name TEXT NOT NULL, applied_at TEXT NOT NULL)")
    .run();

  let done = await appliedIds(db);
  for (const migration of MIGRATIONS) {
    if (done.has(migration.id)) continue;
    const batch = migration.statements.map(({ sql, args }) => db.prepare(sql).bind(...(args ?? [])));
    batch.push(
      db
        .prepare("INSERT INTO schema_migrations (id, name, applied_at) VALUES (?, ?, ?)")
        .bind(migration.id, migration.name, new Date().toISOString()),
    );
    try {
      await db.batch(batch);
    } catch (error) {
      // Two requests can race on a fresh database. The loser's batch is rolled
      // back whole, so if the step is recorded now, the other request did it.
      done = await appliedIds(db);
      if (!done.has(migration.id)) throw error;
    }
  }
}

/** For tests: forget that the schema was checked, so a new database is set up again. */
export function resetDatabaseState(): void {
  ready = null;
}

export const nowIso = (): string => new Date().toISOString();

/** Runs one statement and returns every row. */
export async function all<T>(sql: string, ...args: unknown[]): Promise<T[]> {
  const db = await database();
  const { results } = await db.prepare(sql).bind(...args).all<T>();
  return results;
}

/** Runs one statement and returns the first row, or null. */
export async function first<T>(sql: string, ...args: unknown[]): Promise<T | null> {
  const db = await database();
  return db.prepare(sql).bind(...args).first<T>();
}

/** Runs one statement that changes data. Returns the new row id and how many rows changed. */
export async function run(sql: string, ...args: unknown[]): Promise<{ id: number; changes: number }> {
  const db = await database();
  const result = await db.prepare(sql).bind(...args).run();
  return { id: Number(result.meta.last_row_id ?? 0), changes: Number(result.meta.changes ?? 0) };
}

/** Runs several statements as one all-or-nothing unit. */
export async function transaction(statements: Statement[]): Promise<void> {
  if (!statements.length) return;
  const db = await database();
  await db.batch(statements.map(({ sql, args }) => db.prepare(sql).bind(...(args ?? []))));
}
