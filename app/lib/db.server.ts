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
  {
    id: 7,
    name: "company management: tasks, journal, documents, contacts, vendors, inquiry workflow",
    statements: [
      // ── Inquiry workflow ── The directive's statuses (the old ones mapped
      // across: read → reviewed, closed → completed), plus who it is assigned
      // to. SQLite cannot change a CHECK rule in place, so the table is
      // rebuilt: copy every row, swap, recreate the indexes.
      s(`CREATE TABLE inquiries_v2 (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        kind TEXT NOT NULL CHECK (kind IN ('manufacturer','supplier','investor','general')),
        name TEXT NOT NULL,
        email TEXT NOT NULL,
        company TEXT NOT NULL DEFAULT '',
        details TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'new' CHECK (status IN ('new','reviewed','contact_required','in_progress','awaiting_response','completed','archived','spam')),
        notes TEXT NOT NULL DEFAULT '',
        assigned_to INTEGER REFERENCES users(id) ON DELETE SET NULL,
        ip_hash TEXT,
        user_agent TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      )`),
      s(`INSERT INTO inquiries_v2 (id, kind, name, email, company, details, status, notes, ip_hash, user_agent, created_at, updated_at)
         SELECT id, kind, name, email, company, details,
                CASE status WHEN 'read' THEN 'reviewed' WHEN 'closed' THEN 'completed' ELSE status END,
                notes, ip_hash, user_agent, created_at, updated_at
         FROM inquiries`),
      s(`DROP TABLE inquiries`),
      s(`ALTER TABLE inquiries_v2 RENAME TO inquiries`),
      s(`CREATE INDEX inquiries_inbox ON inquiries(status, created_at)`),
      s(`CREATE INDEX inquiries_kind ON inquiries(kind, created_at)`),
      // ── Private files ── Company documents and attachments. Stored like
      // media (in chunks) but never public: only served by /admin/files/<id>
      // after a permission check.
      s(`CREATE TABLE private_files (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        filename TEXT NOT NULL,
        content_type TEXT NOT NULL,
        size INTEGER NOT NULL,
        sha256 TEXT NOT NULL,
        created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
        created_at TEXT NOT NULL
      )`),
      s(`CREATE TABLE private_file_chunks (
        file_id INTEGER NOT NULL REFERENCES private_files(id) ON DELETE CASCADE,
        seq INTEGER NOT NULL,
        data BLOB NOT NULL,
        PRIMARY KEY (file_id, seq)
      )`),
      // Files attached to any record (task, journal entry, contact, vendor, inquiry).
      s(`CREATE TABLE attachments (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        entity_type TEXT NOT NULL,
        entity_id INTEGER NOT NULL,
        file_id INTEGER NOT NULL REFERENCES private_files(id) ON DELETE CASCADE,
        created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
        created_at TEXT NOT NULL
      )`),
      s(`CREATE INDEX attachments_entity ON attachments(entity_type, entity_id)`),
      // Dated notes on any record, kept as a history (never overwritten).
      s(`CREATE TABLE record_notes (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        entity_type TEXT NOT NULL,
        entity_id INTEGER NOT NULL,
        body TEXT NOT NULL,
        user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
        user_name TEXT NOT NULL,
        created_at TEXT NOT NULL
      )`),
      s(`CREATE INDEX record_notes_entity ON record_notes(entity_type, entity_id, created_at)`),

      // ── Tasks ──
      s(`CREATE TABLE tasks (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        title TEXT NOT NULL,
        description TEXT NOT NULL DEFAULT '',
        status TEXT NOT NULL DEFAULT 'not_started' CHECK (status IN ('not_started','in_progress','waiting','under_review','blocked','completed','cancelled')),
        priority TEXT NOT NULL DEFAULT 'normal' CHECK (priority IN ('low','normal','high','urgent')),
        category TEXT NOT NULL DEFAULT 'general',
        due_date TEXT,
        assignee_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
        related_type TEXT,
        related_id INTEGER,
        created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        completed_at TEXT
      )`),
      s(`CREATE INDEX tasks_open ON tasks(status, due_date)`),
      s(`CREATE INDEX tasks_related ON tasks(related_type, related_id)`),
      // What happened to each task, in order (created, status changes, edits).
      s(`CREATE TABLE task_events (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        task_id INTEGER NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
        user_name TEXT NOT NULL,
        summary TEXT NOT NULL,
        created_at TEXT NOT NULL
      )`),
      s(`CREATE INDEX task_events_task ON task_events(task_id, created_at)`),

      // ── Journal & milestones ──
      s(`CREATE TABLE journal_entries (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        entry_date TEXT NOT NULL,
        title TEXT NOT NULL,
        category TEXT NOT NULL DEFAULT 'milestone',
        body TEXT NOT NULL DEFAULT '',
        tags TEXT NOT NULL DEFAULT '',
        visibility TEXT NOT NULL DEFAULT 'team' CHECK (visibility IN ('team','owners')),
        archived INTEGER NOT NULL DEFAULT 0,
        created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      )`),
      s(`CREATE INDEX journal_date ON journal_entries(archived, entry_date)`),

      // ── Documents ──
      s(`CREATE TABLE documents (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        title TEXT NOT NULL,
        description TEXT NOT NULL DEFAULT '',
        category TEXT NOT NULL DEFAULT 'other',
        status TEXT NOT NULL DEFAULT 'current' CHECK (status IN ('draft','current','needs_review','expired','archived')),
        version TEXT NOT NULL DEFAULT '',
        review_date TEXT,
        expiry_date TEXT,
        restricted INTEGER NOT NULL DEFAULT 0,
        file_id INTEGER REFERENCES private_files(id) ON DELETE SET NULL,
        created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      )`),
      s(`CREATE INDEX documents_list ON documents(status, category)`),

      // ── Contacts & vendors ──
      s(`CREATE TABLE contacts (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL,
        organization TEXT NOT NULL DEFAULT '',
        kind TEXT NOT NULL DEFAULT 'person' CHECK (kind IN ('person','company')),
        contact_type TEXT NOT NULL DEFAULT 'other',
        email TEXT NOT NULL DEFAULT '',
        phone TEXT NOT NULL DEFAULT '',
        website TEXT NOT NULL DEFAULT '',
        address TEXT NOT NULL DEFAULT '',
        relationship TEXT NOT NULL DEFAULT 'new' CHECK (relationship IN ('new','active','follow_up','inactive','archived')),
        follow_up_date TEXT,
        notes TEXT NOT NULL DEFAULT '',
        inquiry_id INTEGER REFERENCES inquiries(id) ON DELETE SET NULL,
        created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      )`),
      s(`CREATE INDEX contacts_list ON contacts(relationship, name)`),
      s(`CREATE TABLE vendors (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL,
        category TEXT NOT NULL DEFAULT 'other',
        status TEXT NOT NULL DEFAULT 'prospect' CHECK (status IN ('prospect','under_review','contacted','approved','active','inactive','archived')),
        contact_name TEXT NOT NULL DEFAULT '',
        email TEXT NOT NULL DEFAULT '',
        phone TEXT NOT NULL DEFAULT '',
        website TEXT NOT NULL DEFAULT '',
        notes TEXT NOT NULL DEFAULT '',
        follow_up_date TEXT,
        contact_id INTEGER REFERENCES contacts(id) ON DELETE SET NULL,
        created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      )`),
      s(`CREATE INDEX vendors_list ON vendors(status, name)`),

    ],
  },
  {
    id: 8,
    name: "the 51-product lineup (planned, hidden) and the count in stored text",
    statements: [
      // Three more planned categories, after the first six.
      {
        sql: "INSERT OR IGNORE INTO categories (slug, name, description, sort_order, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)",
        args: ["beverages", "Beverages", "A planned category. Details will be published as products are finalized.", 7, "2026-12-01T00:00:00.000Z", "2026-12-01T00:00:00.000Z"],
      },
      {
        sql: "INSERT OR IGNORE INTO categories (slug, name, description, sort_order, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)",
        args: ["tinctures-capsules", "Tinctures & Capsules", "A planned category. Details will be published as products are finalized.", 8, "2026-12-01T00:00:00.000Z", "2026-12-01T00:00:00.000Z"],
      },
      {
        sql: "INSERT OR IGNORE INTO categories (slug, name, description, sort_order, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)",
        args: ["topicals", "Topicals", "A planned category. Details will be published as products are finalized.", 9, "2026-12-01T00:00:00.000Z", "2026-12-01T00:00:00.000Z"],
      },
      // The owner's 51 planned products and accessories (from the product lineup
      // concept art, 2026-12-01). Every one is "planned", hidden and not
      // available: nothing appears on the website until the owner publishes it
      // in the admin. No summaries, strengths or claims are added here.
      {
        sql: `INSERT OR IGNORE INTO products (slug, name, category_id, summary, description, additional_info, dev_status, availability, sort_order, published, product_format, net_quantity, strain_type, created_at, updated_at)
              VALUES (?, ?, (SELECT id FROM categories WHERE slug = ?), '', '', '', 'planned', 'not_available', ?, 0, ?, ?, ?, ?, ?)`,
        args: ["premium-cannabis-flower", "Premium Cannabis Flower", "flower", 1, "Pouch", "", "not_applicable", "2026-12-01T00:00:00.000Z", "2026-12-01T00:00:00.000Z"],
      },
      {
        sql: `INSERT OR IGNORE INTO products (slug, name, category_id, summary, description, additional_info, dev_status, availability, sort_order, published, product_format, net_quantity, strain_type, created_at, updated_at)
              VALUES (?, ?, (SELECT id FROM categories WHERE slug = ?), '', '', '', 'planned', 'not_available', ?, 0, ?, ?, ?, ?, ?)`,
        args: ["indica-flower", "Indica Flower", "flower", 2, "Jar", "", "indica", "2026-12-01T00:00:00.000Z", "2026-12-01T00:00:00.000Z"],
      },
      {
        sql: `INSERT OR IGNORE INTO products (slug, name, category_id, summary, description, additional_info, dev_status, availability, sort_order, published, product_format, net_quantity, strain_type, created_at, updated_at)
              VALUES (?, ?, (SELECT id FROM categories WHERE slug = ?), '', '', '', 'planned', 'not_available', ?, 0, ?, ?, ?, ?, ?)`,
        args: ["sativa-flower", "Sativa Flower", "flower", 3, "Jar", "", "sativa", "2026-12-01T00:00:00.000Z", "2026-12-01T00:00:00.000Z"],
      },
      {
        sql: `INSERT OR IGNORE INTO products (slug, name, category_id, summary, description, additional_info, dev_status, availability, sort_order, published, product_format, net_quantity, strain_type, created_at, updated_at)
              VALUES (?, ?, (SELECT id FROM categories WHERE slug = ?), '', '', '', 'planned', 'not_available', ?, 0, ?, ?, ?, ?, ?)`,
        args: ["hybrid-flower", "Hybrid Flower", "flower", 4, "Jar", "", "hybrid", "2026-12-01T00:00:00.000Z", "2026-12-01T00:00:00.000Z"],
      },
      {
        sql: `INSERT OR IGNORE INTO products (slug, name, category_id, summary, description, additional_info, dev_status, availability, sort_order, published, product_format, net_quantity, strain_type, created_at, updated_at)
              VALUES (?, ?, (SELECT id FROM categories WHERE slug = ?), '', '', '', 'planned', 'not_available', ?, 0, ?, ?, ?, ?, ?)`,
        args: ["pre-rolls-7-pack", "Pre-Rolls 7-Pack", "pre-rolls", 5, "Box", "7 count", "not_applicable", "2026-12-01T00:00:00.000Z", "2026-12-01T00:00:00.000Z"],
      },
      {
        sql: `INSERT OR IGNORE INTO products (slug, name, category_id, summary, description, additional_info, dev_status, availability, sort_order, published, product_format, net_quantity, strain_type, created_at, updated_at)
              VALUES (?, ?, (SELECT id FROM categories WHERE slug = ?), '', '', '', 'planned', 'not_available', ?, 0, ?, ?, ?, ?, ?)`,
        args: ["pre-rolls-5-pack-indica", "Pre-Rolls 5-Pack Indica", "pre-rolls", 6, "Tube", "5 count", "indica", "2026-12-01T00:00:00.000Z", "2026-12-01T00:00:00.000Z"],
      },
      {
        sql: `INSERT OR IGNORE INTO products (slug, name, category_id, summary, description, additional_info, dev_status, availability, sort_order, published, product_format, net_quantity, strain_type, created_at, updated_at)
              VALUES (?, ?, (SELECT id FROM categories WHERE slug = ?), '', '', '', 'planned', 'not_available', ?, 0, ?, ?, ?, ?, ?)`,
        args: ["pre-rolls-5-pack-sativa", "Pre-Rolls 5-Pack Sativa", "pre-rolls", 7, "Tube", "5 count", "sativa", "2026-12-01T00:00:00.000Z", "2026-12-01T00:00:00.000Z"],
      },
      {
        sql: `INSERT OR IGNORE INTO products (slug, name, category_id, summary, description, additional_info, dev_status, availability, sort_order, published, product_format, net_quantity, strain_type, created_at, updated_at)
              VALUES (?, ?, (SELECT id FROM categories WHERE slug = ?), '', '', '', 'planned', 'not_available', ?, 0, ?, ?, ?, ?, ?)`,
        args: ["pre-rolls-5-pack-hybrid", "Pre-Rolls 5-Pack Hybrid", "pre-rolls", 8, "Tube", "5 count", "hybrid", "2026-12-01T00:00:00.000Z", "2026-12-01T00:00:00.000Z"],
      },
      {
        sql: `INSERT OR IGNORE INTO products (slug, name, category_id, summary, description, additional_info, dev_status, availability, sort_order, published, product_format, net_quantity, strain_type, created_at, updated_at)
              VALUES (?, ?, (SELECT id FROM categories WHERE slug = ?), '', '', '', 'planned', 'not_available', ?, 0, ?, ?, ?, ?, ?)`,
        args: ["single-pre-roll", "Single Pre-Roll", "pre-rolls", 9, "Tube", "1g", "not_applicable", "2026-12-01T00:00:00.000Z", "2026-12-01T00:00:00.000Z"],
      },
      {
        sql: `INSERT OR IGNORE INTO products (slug, name, category_id, summary, description, additional_info, dev_status, availability, sort_order, published, product_format, net_quantity, strain_type, created_at, updated_at)
              VALUES (?, ?, (SELECT id FROM categories WHERE slug = ?), '', '', '', 'planned', 'not_available', ?, 0, ?, ?, ?, ?, ?)`,
        args: ["gummies-sativa", "Gummies Sativa", "edibles", 10, "Pouch", "", "sativa", "2026-12-01T00:00:00.000Z", "2026-12-01T00:00:00.000Z"],
      },
      {
        sql: `INSERT OR IGNORE INTO products (slug, name, category_id, summary, description, additional_info, dev_status, availability, sort_order, published, product_format, net_quantity, strain_type, created_at, updated_at)
              VALUES (?, ?, (SELECT id FROM categories WHERE slug = ?), '', '', '', 'planned', 'not_available', ?, 0, ?, ?, ?, ?, ?)`,
        args: ["gummies-indica", "Gummies Indica", "edibles", 11, "Pouch", "", "indica", "2026-12-01T00:00:00.000Z", "2026-12-01T00:00:00.000Z"],
      },
      {
        sql: `INSERT OR IGNORE INTO products (slug, name, category_id, summary, description, additional_info, dev_status, availability, sort_order, published, product_format, net_quantity, strain_type, created_at, updated_at)
              VALUES (?, ?, (SELECT id FROM categories WHERE slug = ?), '', '', '', 'planned', 'not_available', ?, 0, ?, ?, ?, ?, ?)`,
        args: ["gummies-hybrid", "Gummies Hybrid", "edibles", 12, "Pouch", "", "hybrid", "2026-12-01T00:00:00.000Z", "2026-12-01T00:00:00.000Z"],
      },
      {
        sql: `INSERT OR IGNORE INTO products (slug, name, category_id, summary, description, additional_info, dev_status, availability, sort_order, published, product_format, net_quantity, strain_type, created_at, updated_at)
              VALUES (?, ?, (SELECT id FROM categories WHERE slug = ?), '', '', '', 'planned', 'not_available', ?, 0, ?, ?, ?, ?, ?)`,
        args: ["chocolate", "Chocolate", "edibles", 13, "Pouch", "", "not_applicable", "2026-12-01T00:00:00.000Z", "2026-12-01T00:00:00.000Z"],
      },
      {
        sql: `INSERT OR IGNORE INTO products (slug, name, category_id, summary, description, additional_info, dev_status, availability, sort_order, published, product_format, net_quantity, strain_type, created_at, updated_at)
              VALUES (?, ?, (SELECT id FROM categories WHERE slug = ?), '', '', '', 'planned', 'not_available', ?, 0, ?, ?, ?, ?, ?)`,
        args: ["lozenges-honey-lemon", "Lozenges Honey Lemon", "edibles", 14, "Pouch", "", "not_applicable", "2026-12-01T00:00:00.000Z", "2026-12-01T00:00:00.000Z"],
      },
      {
        sql: `INSERT OR IGNORE INTO products (slug, name, category_id, summary, description, additional_info, dev_status, availability, sort_order, published, product_format, net_quantity, strain_type, created_at, updated_at)
              VALUES (?, ?, (SELECT id FROM categories WHERE slug = ?), '', '', '', 'planned', 'not_available', ?, 0, ?, ?, ?, ?, ?)`,
        args: ["dark-chocolate-bar", "Dark Chocolate Bar", "edibles", 15, "Box", "", "not_applicable", "2026-12-01T00:00:00.000Z", "2026-12-01T00:00:00.000Z"],
      },
      {
        sql: `INSERT OR IGNORE INTO products (slug, name, category_id, summary, description, additional_info, dev_status, availability, sort_order, published, product_format, net_quantity, strain_type, created_at, updated_at)
              VALUES (?, ?, (SELECT id FROM categories WHERE slug = ?), '', '', '', 'planned', 'not_available', ?, 0, ?, ?, ?, ?, ?)`,
        args: ["beverage-mix", "Beverage Mix", "beverages", 16, "Box", "", "not_applicable", "2026-12-01T00:00:00.000Z", "2026-12-01T00:00:00.000Z"],
      },
      {
        sql: `INSERT OR IGNORE INTO products (slug, name, category_id, summary, description, additional_info, dev_status, availability, sort_order, published, product_format, net_quantity, strain_type, created_at, updated_at)
              VALUES (?, ?, (SELECT id FROM categories WHERE slug = ?), '', '', '', 'planned', 'not_available', ?, 0, ?, ?, ?, ?, ?)`,
        args: ["sleep-gummies", "Sleep Gummies", "edibles", 17, "Jar", "30 count", "not_applicable", "2026-12-01T00:00:00.000Z", "2026-12-01T00:00:00.000Z"],
      },
      {
        sql: `INSERT OR IGNORE INTO products (slug, name, category_id, summary, description, additional_info, dev_status, availability, sort_order, published, product_format, net_quantity, strain_type, created_at, updated_at)
              VALUES (?, ?, (SELECT id FROM categories WHERE slug = ?), '', '', '', 'planned', 'not_available', ?, 0, ?, ?, ?, ?, ?)`,
        args: ["focus-gummies", "Focus Gummies", "edibles", 18, "Jar", "30 count", "not_applicable", "2026-12-01T00:00:00.000Z", "2026-12-01T00:00:00.000Z"],
      },
      {
        sql: `INSERT OR IGNORE INTO products (slug, name, category_id, summary, description, additional_info, dev_status, availability, sort_order, published, product_format, net_quantity, strain_type, created_at, updated_at)
              VALUES (?, ?, (SELECT id FROM categories WHERE slug = ?), '', '', '', 'planned', 'not_available', ?, 0, ?, ?, ?, ?, ?)`,
        args: ["balance-gummies", "Balance Gummies", "edibles", 19, "Jar", "30 count", "cbd_dominant", "2026-12-01T00:00:00.000Z", "2026-12-01T00:00:00.000Z"],
      },
      {
        sql: `INSERT OR IGNORE INTO products (slug, name, category_id, summary, description, additional_info, dev_status, availability, sort_order, published, product_format, net_quantity, strain_type, created_at, updated_at)
              VALUES (?, ?, (SELECT id FROM categories WHERE slug = ?), '', '', '', 'planned', 'not_available', ?, 0, ?, ?, ?, ?, ?)`,
        args: ["sparkling-water-tropical-punch", "Sparkling Water Tropical Punch", "beverages", 20, "Can", "", "not_applicable", "2026-12-01T00:00:00.000Z", "2026-12-01T00:00:00.000Z"],
      },
      {
        sql: `INSERT OR IGNORE INTO products (slug, name, category_id, summary, description, additional_info, dev_status, availability, sort_order, published, product_format, net_quantity, strain_type, created_at, updated_at)
              VALUES (?, ?, (SELECT id FROM categories WHERE slug = ?), '', '', '', 'planned', 'not_available', ?, 0, ?, ?, ?, ?, ?)`,
        args: ["sparkling-water-blue-razz", "Sparkling Water Blue Razz", "beverages", 21, "Can", "", "not_applicable", "2026-12-01T00:00:00.000Z", "2026-12-01T00:00:00.000Z"],
      },
      {
        sql: `INSERT OR IGNORE INTO products (slug, name, category_id, summary, description, additional_info, dev_status, availability, sort_order, published, product_format, net_quantity, strain_type, created_at, updated_at)
              VALUES (?, ?, (SELECT id FROM categories WHERE slug = ?), '', '', '', 'planned', 'not_available', ?, 0, ?, ?, ?, ?, ?)`,
        args: ["sparkling-water-watermelon-lime", "Sparkling Water Watermelon Lime", "beverages", 22, "Can", "", "not_applicable", "2026-12-01T00:00:00.000Z", "2026-12-01T00:00:00.000Z"],
      },
      {
        sql: `INSERT OR IGNORE INTO products (slug, name, category_id, summary, description, additional_info, dev_status, availability, sort_order, published, product_format, net_quantity, strain_type, created_at, updated_at)
              VALUES (?, ?, (SELECT id FROM categories WHERE slug = ?), '', '', '', 'planned', 'not_available', ?, 0, ?, ?, ?, ?, ?)`,
        args: ["sparkling-water-4-pack", "Sparkling Water 4-Pack", "beverages", 23, "Box", "4 cans", "not_applicable", "2026-12-01T00:00:00.000Z", "2026-12-01T00:00:00.000Z"],
      },
      {
        sql: `INSERT OR IGNORE INTO products (slug, name, category_id, summary, description, additional_info, dev_status, availability, sort_order, published, product_format, net_quantity, strain_type, created_at, updated_at)
              VALUES (?, ?, (SELECT id FROM categories WHERE slug = ?), '', '', '', 'planned', 'not_available', ?, 0, ?, ?, ?, ?, ?)`,
        args: ["vape-cartridge-indica", "Vape Cartridge Indica", "vapes", 24, "Cartridge", "", "indica", "2026-12-01T00:00:00.000Z", "2026-12-01T00:00:00.000Z"],
      },
      {
        sql: `INSERT OR IGNORE INTO products (slug, name, category_id, summary, description, additional_info, dev_status, availability, sort_order, published, product_format, net_quantity, strain_type, created_at, updated_at)
              VALUES (?, ?, (SELECT id FROM categories WHERE slug = ?), '', '', '', 'planned', 'not_available', ?, 0, ?, ?, ?, ?, ?)`,
        args: ["vape-cartridge-sativa", "Vape Cartridge Sativa", "vapes", 25, "Cartridge", "", "sativa", "2026-12-01T00:00:00.000Z", "2026-12-01T00:00:00.000Z"],
      },
      {
        sql: `INSERT OR IGNORE INTO products (slug, name, category_id, summary, description, additional_info, dev_status, availability, sort_order, published, product_format, net_quantity, strain_type, created_at, updated_at)
              VALUES (?, ?, (SELECT id FROM categories WHERE slug = ?), '', '', '', 'planned', 'not_available', ?, 0, ?, ?, ?, ?, ?)`,
        args: ["vape-cartridge-hybrid", "Vape Cartridge Hybrid", "vapes", 26, "Cartridge", "", "hybrid", "2026-12-01T00:00:00.000Z", "2026-12-01T00:00:00.000Z"],
      },
      {
        sql: `INSERT OR IGNORE INTO products (slug, name, category_id, summary, description, additional_info, dev_status, availability, sort_order, published, product_format, net_quantity, strain_type, created_at, updated_at)
              VALUES (?, ?, (SELECT id FROM categories WHERE slug = ?), '', '', '', 'planned', 'not_available', ?, 0, ?, ?, ?, ?, ?)`,
        args: ["live-resin-cartridge-indica", "Live Resin Cartridge Indica", "vapes", 27, "Cartridge", "", "indica", "2026-12-01T00:00:00.000Z", "2026-12-01T00:00:00.000Z"],
      },
      {
        sql: `INSERT OR IGNORE INTO products (slug, name, category_id, summary, description, additional_info, dev_status, availability, sort_order, published, product_format, net_quantity, strain_type, created_at, updated_at)
              VALUES (?, ?, (SELECT id FROM categories WHERE slug = ?), '', '', '', 'planned', 'not_available', ?, 0, ?, ?, ?, ?, ?)`,
        args: ["live-resin-cartridge-sativa", "Live Resin Cartridge Sativa", "vapes", 28, "Cartridge", "", "sativa", "2026-12-01T00:00:00.000Z", "2026-12-01T00:00:00.000Z"],
      },
      {
        sql: `INSERT OR IGNORE INTO products (slug, name, category_id, summary, description, additional_info, dev_status, availability, sort_order, published, product_format, net_quantity, strain_type, created_at, updated_at)
              VALUES (?, ?, (SELECT id FROM categories WHERE slug = ?), '', '', '', 'planned', 'not_available', ?, 0, ?, ?, ?, ?, ?)`,
        args: ["live-resin-cartridge-hybrid", "Live Resin Cartridge Hybrid", "vapes", 29, "Cartridge", "", "hybrid", "2026-12-01T00:00:00.000Z", "2026-12-01T00:00:00.000Z"],
      },
      {
        sql: `INSERT OR IGNORE INTO products (slug, name, category_id, summary, description, additional_info, dev_status, availability, sort_order, published, product_format, net_quantity, strain_type, created_at, updated_at)
              VALUES (?, ?, (SELECT id FROM categories WHERE slug = ?), '', '', '', 'planned', 'not_available', ?, 0, ?, ?, ?, ?, ?)`,
        args: ["disposable-vape-indica", "Disposable Vape Indica", "vapes", 30, "Disposable", "", "indica", "2026-12-01T00:00:00.000Z", "2026-12-01T00:00:00.000Z"],
      },
      {
        sql: `INSERT OR IGNORE INTO products (slug, name, category_id, summary, description, additional_info, dev_status, availability, sort_order, published, product_format, net_quantity, strain_type, created_at, updated_at)
              VALUES (?, ?, (SELECT id FROM categories WHERE slug = ?), '', '', '', 'planned', 'not_available', ?, 0, ?, ?, ?, ?, ?)`,
        args: ["disposable-vape-sativa", "Disposable Vape Sativa", "vapes", 31, "Disposable", "", "sativa", "2026-12-01T00:00:00.000Z", "2026-12-01T00:00:00.000Z"],
      },
      {
        sql: `INSERT OR IGNORE INTO products (slug, name, category_id, summary, description, additional_info, dev_status, availability, sort_order, published, product_format, net_quantity, strain_type, created_at, updated_at)
              VALUES (?, ?, (SELECT id FROM categories WHERE slug = ?), '', '', '', 'planned', 'not_available', ?, 0, ?, ?, ?, ?, ?)`,
        args: ["disposable-vape-hybrid", "Disposable Vape Hybrid", "vapes", 32, "Disposable", "", "hybrid", "2026-12-01T00:00:00.000Z", "2026-12-01T00:00:00.000Z"],
      },
      {
        sql: `INSERT OR IGNORE INTO products (slug, name, category_id, summary, description, additional_info, dev_status, availability, sort_order, published, product_format, net_quantity, strain_type, created_at, updated_at)
              VALUES (?, ?, (SELECT id FROM categories WHERE slug = ?), '', '', '', 'planned', 'not_available', ?, 0, ?, ?, ?, ?, ?)`,
        args: ["vape-battery", "Vape Battery", "accessories", 33, "Device", "", "not_applicable", "2026-12-01T00:00:00.000Z", "2026-12-01T00:00:00.000Z"],
      },
      {
        sql: `INSERT OR IGNORE INTO products (slug, name, category_id, summary, description, additional_info, dev_status, availability, sort_order, published, product_format, net_quantity, strain_type, created_at, updated_at)
              VALUES (?, ?, (SELECT id FROM categories WHERE slug = ?), '', '', '', 'planned', 'not_available', ?, 0, ?, ?, ?, ?, ?)`,
        args: ["live-resin-badder", "Live Resin Badder", "concentrates", 34, "Jar", "1g", "not_applicable", "2026-12-01T00:00:00.000Z", "2026-12-01T00:00:00.000Z"],
      },
      {
        sql: `INSERT OR IGNORE INTO products (slug, name, category_id, summary, description, additional_info, dev_status, availability, sort_order, published, product_format, net_quantity, strain_type, created_at, updated_at)
              VALUES (?, ?, (SELECT id FROM categories WHERE slug = ?), '', '', '', 'planned', 'not_available', ?, 0, ?, ?, ?, ?, ?)`,
        args: ["live-rosin-badder", "Live Rosin Badder", "concentrates", 35, "Jar", "1g", "not_applicable", "2026-12-01T00:00:00.000Z", "2026-12-01T00:00:00.000Z"],
      },
      {
        sql: `INSERT OR IGNORE INTO products (slug, name, category_id, summary, description, additional_info, dev_status, availability, sort_order, published, product_format, net_quantity, strain_type, created_at, updated_at)
              VALUES (?, ?, (SELECT id FROM categories WHERE slug = ?), '', '', '', 'planned', 'not_available', ?, 0, ?, ?, ?, ?, ?)`,
        args: ["live-resin-sugar", "Live Resin Sugar", "concentrates", 36, "Jar", "1g", "not_applicable", "2026-12-01T00:00:00.000Z", "2026-12-01T00:00:00.000Z"],
      },
      {
        sql: `INSERT OR IGNORE INTO products (slug, name, category_id, summary, description, additional_info, dev_status, availability, sort_order, published, product_format, net_quantity, strain_type, created_at, updated_at)
              VALUES (?, ?, (SELECT id FROM categories WHERE slug = ?), '', '', '', 'planned', 'not_available', ?, 0, ?, ?, ?, ?, ?)`,
        args: ["live-rosin", "Live Rosin", "concentrates", 37, "Jar", "", "not_applicable", "2026-12-01T00:00:00.000Z", "2026-12-01T00:00:00.000Z"],
      },
      {
        sql: `INSERT OR IGNORE INTO products (slug, name, category_id, summary, description, additional_info, dev_status, availability, sort_order, published, product_format, net_quantity, strain_type, created_at, updated_at)
              VALUES (?, ?, (SELECT id FROM categories WHERE slug = ?), '', '', '', 'planned', 'not_available', ?, 0, ?, ?, ?, ?, ?)`,
        args: ["tincture", "Tincture", "tinctures-capsules", 38, "Dropper bottle", "", "not_applicable", "2026-12-01T00:00:00.000Z", "2026-12-01T00:00:00.000Z"],
      },
      {
        sql: `INSERT OR IGNORE INTO products (slug, name, category_id, summary, description, additional_info, dev_status, availability, sort_order, published, product_format, net_quantity, strain_type, created_at, updated_at)
              VALUES (?, ?, (SELECT id FROM categories WHERE slug = ?), '', '', '', 'planned', 'not_available', ?, 0, ?, ?, ?, ?, ?)`,
        args: ["capsules-indica", "Capsules Indica", "tinctures-capsules", 39, "Jar", "", "indica", "2026-12-01T00:00:00.000Z", "2026-12-01T00:00:00.000Z"],
      },
      {
        sql: `INSERT OR IGNORE INTO products (slug, name, category_id, summary, description, additional_info, dev_status, availability, sort_order, published, product_format, net_quantity, strain_type, created_at, updated_at)
              VALUES (?, ?, (SELECT id FROM categories WHERE slug = ?), '', '', '', 'planned', 'not_available', ?, 0, ?, ?, ?, ?, ?)`,
        args: ["capsules-sativa", "Capsules Sativa", "tinctures-capsules", 40, "Jar", "", "sativa", "2026-12-01T00:00:00.000Z", "2026-12-01T00:00:00.000Z"],
      },
      {
        sql: `INSERT OR IGNORE INTO products (slug, name, category_id, summary, description, additional_info, dev_status, availability, sort_order, published, product_format, net_quantity, strain_type, created_at, updated_at)
              VALUES (?, ?, (SELECT id FROM categories WHERE slug = ?), '', '', '', 'planned', 'not_available', ?, 0, ?, ?, ?, ?, ?)`,
        args: ["capsules-hybrid", "Capsules Hybrid", "tinctures-capsules", 41, "Jar", "", "hybrid", "2026-12-01T00:00:00.000Z", "2026-12-01T00:00:00.000Z"],
      },
      {
        sql: `INSERT OR IGNORE INTO products (slug, name, category_id, summary, description, additional_info, dev_status, availability, sort_order, published, product_format, net_quantity, strain_type, created_at, updated_at)
              VALUES (?, ?, (SELECT id FROM categories WHERE slug = ?), '', '', '', 'planned', 'not_available', ?, 0, ?, ?, ?, ?, ?)`,
        args: ["topical-cream", "Topical Cream", "topicals", 42, "Tube", "", "not_applicable", "2026-12-01T00:00:00.000Z", "2026-12-01T00:00:00.000Z"],
      },
      {
        sql: `INSERT OR IGNORE INTO products (slug, name, category_id, summary, description, additional_info, dev_status, availability, sort_order, published, product_format, net_quantity, strain_type, created_at, updated_at)
              VALUES (?, ?, (SELECT id FROM categories WHERE slug = ?), '', '', '', 'planned', 'not_available', ?, 0, ?, ?, ?, ?, ?)`,
        args: ["topical-gel", "Topical Gel", "topicals", 43, "Tube", "", "not_applicable", "2026-12-01T00:00:00.000Z", "2026-12-01T00:00:00.000Z"],
      },
      {
        sql: `INSERT OR IGNORE INTO products (slug, name, category_id, summary, description, additional_info, dev_status, availability, sort_order, published, product_format, net_quantity, strain_type, created_at, updated_at)
              VALUES (?, ?, (SELECT id FROM categories WHERE slug = ?), '', '', '', 'planned', 'not_available', ?, 0, ?, ?, ?, ?, ?)`,
        args: ["rolling-papers", "Rolling Papers", "accessories", 44, "Pack", "32 leaves", "not_applicable", "2026-12-01T00:00:00.000Z", "2026-12-01T00:00:00.000Z"],
      },
      {
        sql: `INSERT OR IGNORE INTO products (slug, name, category_id, summary, description, additional_info, dev_status, availability, sort_order, published, product_format, net_quantity, strain_type, created_at, updated_at)
              VALUES (?, ?, (SELECT id FROM categories WHERE slug = ?), '', '', '', 'planned', 'not_available', ?, 0, ?, ?, ?, ?, ?)`,
        args: ["hemp-cones", "Hemp Cones", "accessories", 45, "Pack", "3 count", "not_applicable", "2026-12-01T00:00:00.000Z", "2026-12-01T00:00:00.000Z"],
      },
      {
        sql: `INSERT OR IGNORE INTO products (slug, name, category_id, summary, description, additional_info, dev_status, availability, sort_order, published, product_format, net_quantity, strain_type, created_at, updated_at)
              VALUES (?, ?, (SELECT id FROM categories WHERE slug = ?), '', '', '', 'planned', 'not_available', ?, 0, ?, ?, ?, ?, ?)`,
        args: ["rolling-tray", "Rolling Tray", "accessories", 46, "Tray", "", "not_applicable", "2026-12-01T00:00:00.000Z", "2026-12-01T00:00:00.000Z"],
      },
      {
        sql: `INSERT OR IGNORE INTO products (slug, name, category_id, summary, description, additional_info, dev_status, availability, sort_order, published, product_format, net_quantity, strain_type, created_at, updated_at)
              VALUES (?, ?, (SELECT id FROM categories WHERE slug = ?), '', '', '', 'planned', 'not_available', ?, 0, ?, ?, ?, ?, ?)`,
        args: ["glass-water-pipe", "Glass Water Pipe", "accessories", 47, "Glass", "", "not_applicable", "2026-12-01T00:00:00.000Z", "2026-12-01T00:00:00.000Z"],
      },
      {
        sql: `INSERT OR IGNORE INTO products (slug, name, category_id, summary, description, additional_info, dev_status, availability, sort_order, published, product_format, net_quantity, strain_type, created_at, updated_at)
              VALUES (?, ?, (SELECT id FROM categories WHERE slug = ?), '', '', '', 'planned', 'not_available', ?, 0, ?, ?, ?, ?, ?)`,
        args: ["grinder", "Grinder", "accessories", 48, "Metal", "", "not_applicable", "2026-12-01T00:00:00.000Z", "2026-12-01T00:00:00.000Z"],
      },
      {
        sql: `INSERT OR IGNORE INTO products (slug, name, category_id, summary, description, additional_info, dev_status, availability, sort_order, published, product_format, net_quantity, strain_type, created_at, updated_at)
              VALUES (?, ?, (SELECT id FROM categories WHERE slug = ?), '', '', '', 'planned', 'not_available', ?, 0, ?, ?, ?, ?, ?)`,
        args: ["dab-tool", "Dab Tool", "accessories", 49, "Metal", "", "not_applicable", "2026-12-01T00:00:00.000Z", "2026-12-01T00:00:00.000Z"],
      },
      {
        sql: `INSERT OR IGNORE INTO products (slug, name, category_id, summary, description, additional_info, dev_status, availability, sort_order, published, product_format, net_quantity, strain_type, created_at, updated_at)
              VALUES (?, ?, (SELECT id FROM categories WHERE slug = ?), '', '', '', 'planned', 'not_available', ?, 0, ?, ?, ?, ?, ?)`,
        args: ["lighter", "Lighter", "accessories", 50, "Lighter", "", "not_applicable", "2026-12-01T00:00:00.000Z", "2026-12-01T00:00:00.000Z"],
      },
      {
        sql: `INSERT OR IGNORE INTO products (slug, name, category_id, summary, description, additional_info, dev_status, availability, sort_order, published, product_format, net_quantity, strain_type, created_at, updated_at)
              VALUES (?, ?, (SELECT id FROM categories WHERE slug = ?), '', '', '', 'planned', 'not_available', ?, 0, ?, ?, ?, ?, ?)`,
        args: ["storage-tin", "Storage Tin", "accessories", 51, "Tin", "", "not_applicable", "2026-12-01T00:00:00.000Z", "2026-12-01T00:00:00.000Z"],
      },
      // Starting content already stored by step 2 said "42". Step 2 itself now
      // says 51 for new databases; these bring existing ones in line.
      s(`UPDATE faqs SET
           question = REPLACE(question, 'What are the 42 planned products?', 'What are the 51 planned products?'),
           answer = REPLACE(answer, 'Forty-two is the size of the lineup', 'Fifty-one is the size of the lineup')
         WHERE question = 'What are the 42 planned products?'`),
      s(`UPDATE news_posts SET
           excerpt = REPLACE(excerpt, 'Forty-two products are planned', 'Fifty-one products are planned'),
           body = REPLACE(REPLACE(body, 'We have 42 products planned.', 'We have 51 products planned.'), 'manufacturing all 42, we are waiting', 'manufacturing all 51, we are waiting')
         WHERE slug = 'big-things-are-in-the-works'`),
      s(`UPDATE news_posts SET
           excerpt = REPLACE(excerpt, 'a catalog ready for 42 planned products', 'a catalog ready for 51 planned products'),
           body = REPLACE(body, 'See how the planned 42-product lineup will be presented.', 'See how the planned 51-product lineup will be presented.')
         WHERE slug = 'a-new-home-for-retreats-canna-co'`),
      s(`UPDATE announcements SET
           message = REPLACE(message, '42 products are being planned', '51 products are being planned')
         WHERE link_url = '/news/big-things-are-in-the-works'`),
    ],
  },
  {
    id: 9,
    name: "two-step codes by email, text and Discord; sign in with Discord or Google",
    statements: [
      // Which extra ways each person may receive a sign-in code, and their verified mobile number.
      s(`ALTER TABLE users ADD COLUMN email_2fa INTEGER NOT NULL DEFAULT 0`),
      s(`ALTER TABLE users ADD COLUMN sms_2fa INTEGER NOT NULL DEFAULT 0`),
      s(`ALTER TABLE users ADD COLUMN phone TEXT`),
      s(`ALTER TABLE users ADD COLUMN discord_2fa INTEGER NOT NULL DEFAULT 0`),
      // How the first step was done (password, discord, google), so the second
      // step never accepts a code sent through the same outside account.
      s(`ALTER TABLE login_challenges ADD COLUMN via TEXT NOT NULL DEFAULT 'password'`),
      // Codes sent by email (only a keyed hash is kept) and records of codes
      // sent by text (Twilio Verify holds those; code_hash is empty).
      s(`CREATE TABLE login_codes (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        purpose TEXT NOT NULL CHECK (purpose IN ('signin','enroll_email','enroll_sms','enroll_discord','confirm')),
        channel TEXT NOT NULL CHECK (channel IN ('email','sms','discord')),
        destination TEXT NOT NULL,
        code_hash TEXT,
        tries INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL,
        expires_at TEXT NOT NULL
      )`),
      s(`CREATE INDEX login_codes_user ON login_codes(user_id, purpose, channel)`),
      // Accounts at Discord or Google linked to a team account ('user') or a
      // member account ('member'). One outside account links to one account here.
      s(`CREATE TABLE oauth_identities (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        provider TEXT NOT NULL CHECK (provider IN ('discord','google')),
        subject TEXT NOT NULL,
        account_type TEXT NOT NULL CHECK (account_type IN ('user','member')),
        account_id INTEGER NOT NULL,
        email TEXT NOT NULL DEFAULT '',
        display_name TEXT NOT NULL DEFAULT '',
        created_at TEXT NOT NULL,
        last_used_at TEXT,
        UNIQUE (provider, subject, account_type),
        UNIQUE (provider, account_type, account_id)
      )`),
      s(`CREATE INDEX oauth_account ON oauth_identities(account_type, account_id)`),
      // Removing an account removes its links (there is no single parent table to cascade from).
      s(`CREATE TRIGGER oauth_user_gone AFTER DELETE ON users
         BEGIN DELETE FROM oauth_identities WHERE account_type = 'user' AND account_id = OLD.id; END`),
      s(`CREATE TRIGGER oauth_member_gone AFTER DELETE ON members
         BEGIN DELETE FROM oauth_identities WHERE account_type = 'member' AND account_id = OLD.id; END`),
    ],
  },
  {
    id: 10,
    name: "authenticator app for everyone",
    statements: [
      // The owner's decision (2026-12-01): an account is email + password +
      // a code from an authenticator app (Authy), for the team and members
      // alike, and resetting a password needs that code too. Codes by email,
      // text or Discord and "Log in with Discord/Google" are gone; their
      // migration-9 columns and tables stay (never edit a shipped migration)
      // but are switched off and emptied here.
      s(`UPDATE users SET email_2fa = 0, sms_2fa = 0, discord_2fa = 0, phone = NULL`),
      s(`DELETE FROM login_codes`),
      s(`DELETE FROM oauth_identities`),
      s(`ALTER TABLE members ADD COLUMN totp_secret TEXT`),
      s(`ALTER TABLE members ADD COLUMN totp_enabled INTEGER NOT NULL DEFAULT 0`),
      s(`ALTER TABLE members ADD COLUMN totp_last_step INTEGER NOT NULL DEFAULT 0`),
      s(`ALTER TABLE members ADD COLUMN recovery_codes TEXT NOT NULL DEFAULT ''`),
      s(`CREATE TABLE member_login_challenges (
        token_hash TEXT PRIMARY KEY,
        member_id INTEGER NOT NULL REFERENCES members(id) ON DELETE CASCADE,
        next TEXT NOT NULL DEFAULT '/account',
        tries INTEGER NOT NULL DEFAULT 0,
        ip_hash TEXT NOT NULL,
        created_at TEXT NOT NULL,
        expires_at TEXT NOT NULL
      )`),
      s(`CREATE INDEX member_login_challenges_member ON member_login_challenges(member_id)`),
      // Emailed password-reset links for team accounts (only hashes stored).
      s(`CREATE TABLE user_tokens (
        token_hash TEXT PRIMARY KEY,
        user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        purpose TEXT NOT NULL CHECK (purpose IN ('reset')),
        created_at TEXT NOT NULL,
        expires_at TEXT NOT NULL
      )`),
      s(`CREATE INDEX user_tokens_user ON user_tokens(user_id)`),
    ],
  },
  {
    id: 11,
    name: "monitoring: errors, email and sign-in events",
    statements: [
      // Errors, grouped: the same problem in the same place is one row with a
      // count, so a flood of one error cannot bury the others. Context is
      // sanitised before it gets here (no passwords, tokens, cookies, codes).
      s(`CREATE TABLE error_events (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        fingerprint TEXT NOT NULL UNIQUE,
        severity TEXT NOT NULL CHECK (severity IN ('critical','error','warning')),
        category TEXT NOT NULL,
        message TEXT NOT NULL,
        location TEXT NOT NULL DEFAULT '',
        endpoint TEXT NOT NULL DEFAULT '',
        method TEXT NOT NULL DEFAULT '',
        status INTEGER,
        environment TEXT NOT NULL DEFAULT '',
        stack TEXT NOT NULL DEFAULT '',
        context TEXT NOT NULL DEFAULT '{}',
        root_cause TEXT NOT NULL DEFAULT '',
        count INTEGER NOT NULL DEFAULT 1,
        first_seen TEXT NOT NULL,
        last_seen TEXT NOT NULL,
        last_request_id TEXT NOT NULL DEFAULT ''
      )`),
      s(`CREATE INDEX error_events_seen ON error_events(last_seen)`),
      // Every email the site tries to send: what kind, to whom (masked), how, and what happened.
      s(`CREATE TABLE email_events (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        created_at TEXT NOT NULL,
        kind TEXT NOT NULL,
        recipient TEXT NOT NULL,
        transport TEXT NOT NULL,
        status TEXT NOT NULL CHECK (status IN ('sent','failed')),
        error_code TEXT NOT NULL DEFAULT '',
        error_detail TEXT NOT NULL DEFAULT '',
        request_id TEXT NOT NULL DEFAULT ''
      )`),
      s(`CREATE INDEX email_events_created ON email_events(created_at)`),
      // Sign-up, sign-in, verification and reset events for members and the team.
      s(`CREATE TABLE auth_events (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        created_at TEXT NOT NULL,
        account_type TEXT NOT NULL CHECK (account_type IN ('member','team')),
        event TEXT NOT NULL,
        outcome TEXT NOT NULL CHECK (outcome IN ('ok','fail')),
        detail TEXT NOT NULL DEFAULT '',
        ip_hash TEXT NOT NULL DEFAULT '',
        request_id TEXT NOT NULL DEFAULT ''
      )`),
      s(`CREATE INDEX auth_events_created ON auth_events(created_at)`),
    ],
  },
  {
    id: 12,
    name: "finance: expenses, startup budget, capital contributions",
    statements: [
      s(`CREATE TABLE budget_items (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL,
        category TEXT NOT NULL DEFAULT 'other',
        vendor_id INTEGER REFERENCES vendors(id) ON DELETE SET NULL,
        vendor_name TEXT NOT NULL DEFAULT '',
        planned_cents INTEGER NOT NULL DEFAULT 0 CHECK (planned_cents >= 0),
        stage TEXT NOT NULL DEFAULT 'estimated' CHECK (stage IN ('estimated','quoted','approved','purchased','paid','cancelled')),
        priority TEXT NOT NULL DEFAULT 'normal' CHECK (priority IN ('low','normal','high','critical')),
        verified INTEGER NOT NULL DEFAULT 0,
        source TEXT NOT NULL DEFAULT '',
        notes TEXT NOT NULL DEFAULT '',
        created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      )`),
      // Money is stored in whole cents. Receipts are attachments on the record.
      s(`CREATE TABLE expenses (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        txn_date TEXT NOT NULL,
        description TEXT NOT NULL,
        category TEXT NOT NULL DEFAULT 'other',
        vendor_id INTEGER REFERENCES vendors(id) ON DELETE SET NULL,
        vendor_name TEXT NOT NULL DEFAULT '',
        amount_cents INTEGER NOT NULL CHECK (amount_cents > 0),
        payment_method TEXT NOT NULL DEFAULT 'unknown' CHECK (payment_method IN ('card','bank_transfer','cash','check','paypal','other','unknown')),
        reference TEXT NOT NULL DEFAULT '',
        status TEXT NOT NULL DEFAULT 'paid' CHECK (status IN ('paid','pending','refunded','void')),
        reimbursable INTEGER NOT NULL DEFAULT 0,
        reimbursed_on TEXT,
        tax_notes TEXT NOT NULL DEFAULT '',
        asset TEXT NOT NULL DEFAULT '',
        notes TEXT NOT NULL DEFAULT '',
        budget_item_id INTEGER REFERENCES budget_items(id) ON DELETE SET NULL,
        created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      )`),
      s(`CREATE TABLE contributions (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        contrib_date TEXT NOT NULL,
        contributor TEXT NOT NULL,
        amount_cents INTEGER NOT NULL CHECK (amount_cents > 0),
        classification TEXT NOT NULL DEFAULT 'unclassified' CHECK (classification IN ('unclassified','capital_contribution','loan','reimbursement','revenue','founder_compensation','business_expense')),
        description TEXT NOT NULL DEFAULT '',
        needs_review INTEGER NOT NULL DEFAULT 1,
        notes TEXT NOT NULL DEFAULT '',
        created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      )`),
      s(`CREATE INDEX expenses_date ON expenses(txn_date)`),
      s(`CREATE INDEX expenses_vendor ON expenses(vendor_id)`),
      s(`CREATE INDEX expenses_budget ON expenses(budget_item_id)`),
      s(`CREATE INDEX contributions_date ON contributions(contrib_date)`),
      // (Phase 5 tables are in migration 13.)
      // The two figures the owner supplied (2026-11-30), as ESTIMATES: not
      // verified, not spent. They become real only when receipts are attached
      // and the expenses are recorded against them. The $10,581.06 combined
      // figure is their sum, so it is calculated, never stored.
      {
        sql: `INSERT INTO budget_items (name, category, planned_cents, stage, priority, verified, source, notes, created_at, updated_at)
         SELECT ?, 'equipment', 297367, 'estimated', 'normal', 0, ?, ?, ?, ?`,
        args: [
          "Four priced supplier items",
          "Figure supplied by the owner (Nov 30, 2026). Not yet verified against quotes or receipts.",
          "Historical figure. Attach the quotes or receipts and record the actual expenses against this line to verify it.",
          "2026-12-01T00:00:00.000Z",
          "2026-12-01T00:00:00.000Z",
        ],
      },
      {
        sql: `INSERT INTO budget_items (name, category, planned_cents, stage, priority, verified, source, notes, created_at, updated_at)
         SELECT ?, 'cultivation', 760739, 'estimated', 'normal', 0, ?, ?, ?, ?`,
        args: [
          "Cultivator kit and six-tent figure",
          "Figure supplied by the owner (Nov 30, 2026). Not yet verified against quotes or receipts.",
          "Historical figure. Attach the quotes or receipts and record the actual expenses against this line to verify it.",
          "2026-12-01T00:00:00.000Z",
          "2026-12-01T00:00:00.000Z",
        ],
      },
    ],
  },
  {
    id: 13,
    name: "operations: assets, compliance tracker, calendar, risks, incidents",
    statements: [
      s(`CREATE TABLE assets (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL,
        category TEXT NOT NULL DEFAULT 'other',
        status TEXT NOT NULL DEFAULT 'planned' CHECK (status IN ('planned','ordered','received','active','maintenance','retired','disposed')),
        purchase_date TEXT,
        vendor_id INTEGER REFERENCES vendors(id) ON DELETE SET NULL,
        vendor_name TEXT NOT NULL DEFAULT '',
        cost_cents INTEGER CHECK (cost_cents IS NULL OR cost_cents >= 0),
        expense_id INTEGER REFERENCES expenses(id) ON DELETE SET NULL,
        warranty_until TEXT,
        serial TEXT NOT NULL DEFAULT '',
        location TEXT NOT NULL DEFAULT '',
        condition TEXT NOT NULL DEFAULT 'unknown' CHECK (condition IN ('new','good','fair','poor','broken','unknown')),
        assigned_to INTEGER REFERENCES users(id) ON DELETE SET NULL,
        notes TEXT NOT NULL DEFAULT '',
        created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      )`),
      s(`CREATE INDEX assets_list ON assets(status, category)`),
      // Maintenance history: kept, never overwritten.
      s(`CREATE TABLE asset_maintenance (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        asset_id INTEGER NOT NULL REFERENCES assets(id) ON DELETE CASCADE,
        done_on TEXT NOT NULL,
        description TEXT NOT NULL,
        cost_cents INTEGER CHECK (cost_cents IS NULL OR cost_cents >= 0),
        next_due TEXT,
        user_name TEXT NOT NULL DEFAULT '',
        created_at TEXT NOT NULL
      )`),
      s(`CREATE INDEX asset_maintenance_asset ON asset_maintenance(asset_id, done_on)`),
      s(`CREATE TABLE compliance_items (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        requirement TEXT NOT NULL,
        category TEXT NOT NULL DEFAULT 'general',
        responsible_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
        status TEXT NOT NULL DEFAULT 'not_started' CHECK (status IN ('not_started','research','awaiting_review','awaiting_docs','in_progress','verified','complete','blocked','not_applicable')),
        deadline TEXT,
        review_date TEXT,
        evidence_type TEXT NOT NULL DEFAULT 'none' CHECK (evidence_type IN ('none','personal_research','professional')),
        verification_source TEXT NOT NULL DEFAULT '',
        reviewer TEXT NOT NULL DEFAULT '',
        last_verified TEXT,
        notes TEXT NOT NULL DEFAULT '',
        created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      )`),
      s(`CREATE INDEX compliance_list ON compliance_items(status, deadline)`),
      s(`CREATE TABLE calendar_events (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        title TEXT NOT NULL,
        category TEXT NOT NULL DEFAULT 'other',
        event_date TEXT NOT NULL,
        event_time TEXT,
        end_date TEXT,
        recurrence TEXT NOT NULL DEFAULT 'none' CHECK (recurrence IN ('none','weekly','monthly','yearly')),
        repeat_until TEXT,
        location TEXT NOT NULL DEFAULT '',
        notes TEXT NOT NULL DEFAULT '',
        created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      )`),
      s(`CREATE INDEX calendar_events_date ON calendar_events(event_date)`),
      s(`CREATE TABLE risks (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        title TEXT NOT NULL,
        category TEXT NOT NULL DEFAULT 'other',
        description TEXT NOT NULL DEFAULT '',
        severity TEXT NOT NULL DEFAULT 'medium' CHECK (severity IN ('low','medium','high','critical')),
        likelihood TEXT NOT NULL DEFAULT 'possible' CHECK (likelihood IN ('rare','unlikely','possible','likely','almost_certain')),
        status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open','monitoring','mitigated','accepted','closed')),
        mitigation TEXT NOT NULL DEFAULT '',
        owner_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
        identified_on TEXT NOT NULL,
        review_date TEXT,
        notes TEXT NOT NULL DEFAULT '',
        created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      )`),
      s(`CREATE TABLE incidents (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        occurred_on TEXT NOT NULL,
        title TEXT NOT NULL,
        severity TEXT NOT NULL DEFAULT 'medium' CHECK (severity IN ('low','medium','high','critical')),
        description TEXT NOT NULL DEFAULT '',
        impact TEXT NOT NULL DEFAULT '',
        immediate_response TEXT NOT NULL DEFAULT '',
        corrective_actions TEXT NOT NULL DEFAULT '',
        follow_up TEXT NOT NULL DEFAULT '',
        follow_up_date TEXT,
        status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open','investigating','resolved','closed')),
        risk_id INTEGER REFERENCES risks(id) ON DELETE SET NULL,
        created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      )`),
      s(`CREATE INDEX incidents_date ON incidents(occurred_on)`),
    ],
  },
  {
    id: 14,
    name: "content workflow: revisions, page-text drafts, SEO and sharing",
    statements: [
      // Every save, publish, hide and delete of public content, with a full
      // copy of the record, so any earlier version can be seen and restored.
      s(`CREATE TABLE content_revisions (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        entity_type TEXT NOT NULL,
        entity_key TEXT NOT NULL,
        action TEXT NOT NULL,
        title TEXT NOT NULL DEFAULT '',
        snapshot TEXT NOT NULL,
        user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
        user_name TEXT NOT NULL DEFAULT '',
        created_at TEXT NOT NULL
      )`),
      s(`CREATE INDEX content_revisions_entity ON content_revisions(entity_type, entity_key, id)`),
      // Unpublished edits to page text. The live text stays in content_overrides
      // until someone presses Publish.
      s(`CREATE TABLE content_drafts (
        page TEXT NOT NULL,
        key TEXT NOT NULL,
        value TEXT NOT NULL,
        updated_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
        updated_at TEXT NOT NULL,
        PRIMARY KEY (page, key)
      )`),
      // Search and sharing text for a page, article or product (empty = the built-in text).
      s(`CREATE TABLE seo_overrides (
        entity_type TEXT NOT NULL CHECK (entity_type IN ('page','news','product')),
        entity_key TEXT NOT NULL,
        title TEXT NOT NULL DEFAULT '',
        description TEXT NOT NULL DEFAULT '',
        image_media_id INTEGER REFERENCES media(id) ON DELETE SET NULL,
        image_alt TEXT NOT NULL DEFAULT '',
        updated_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
        updated_at TEXT NOT NULL,
        PRIMARY KEY (entity_type, entity_key)
      )`),
    ],
  },
  {
    id: 15,
    name: "backups: stored, compressed, fingerprinted",
    statements: [
      s(`CREATE TABLE backups (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        created_at TEXT NOT NULL,
        kind TEXT NOT NULL CHECK (kind IN ('manual','automatic','checkpoint','uploaded')),
        label TEXT NOT NULL DEFAULT '',
        includes_files INTEGER NOT NULL DEFAULT 0,
        size_bytes INTEGER NOT NULL,
        compressed_bytes INTEGER NOT NULL,
        content_sha256 TEXT NOT NULL,
        file_sha256 TEXT NOT NULL,
        row_counts TEXT NOT NULL DEFAULT '{}',
        schema_version INTEGER NOT NULL,
        created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
        user_name TEXT NOT NULL DEFAULT '',
        verified_at TEXT,
        verify_ok INTEGER
      )`),
      s(`CREATE TABLE backup_chunks (
        backup_id INTEGER NOT NULL REFERENCES backups(id) ON DELETE CASCADE,
        seq INTEGER NOT NULL,
        data BLOB NOT NULL,
        PRIMARY KEY (backup_id, seq)
      )`),
    ],
  },
  {
    id: 16,
    name: "product compliance files and the per-product approval chain",
    statements: [
      // One compliance file per product. Files (label artwork, certificates
      // of analysis) are private files attached to the product.
      s(`CREATE TABLE product_compliance (
        product_id INTEGER PRIMARY KEY REFERENCES products(id) ON DELETE CASCADE,
        classification TEXT NOT NULL DEFAULT 'undetermined'
          CHECK (classification IN ('undetermined','hemp_cbd','hemp_thc','hemp_food','marijuana','accessory')),
        classification_basis TEXT NOT NULL DEFAULT '',
        intended_use TEXT NOT NULL DEFAULT '',
        formulation TEXT NOT NULL DEFAULT '',
        manufacturer_vendor_id INTEGER REFERENCES vendors(id) ON DELETE SET NULL,
        supplier_vendor_id INTEGER REFERENCES vendors(id) ON DELETE SET NULL,
        sourcing_notes TEXT NOT NULL DEFAULT '',
        label_file_id INTEGER REFERENCES private_files(id) ON DELETE SET NULL,
        label_statements TEXT NOT NULL DEFAULT '',
        packaging_notes TEXT NOT NULL DEFAULT '',
        child_resistant TEXT NOT NULL DEFAULT 'unknown' CHECK (child_resistant IN ('unknown','yes','no','not_applicable')),
        legal_notes TEXT NOT NULL DEFAULT '',
        updated_at TEXT NOT NULL,
        updated_by INTEGER REFERENCES users(id) ON DELETE SET NULL
      )`),
      s(`CREATE TABLE product_ingredients (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        product_id INTEGER NOT NULL REFERENCES products(id) ON DELETE CASCADE,
        name TEXT NOT NULL,
        role TEXT NOT NULL DEFAULT 'other' CHECK (role IN ('active','carrier','flavor','preservative','packaging_contact','other')),
        amount TEXT NOT NULL DEFAULT '',
        supplier_vendor_id INTEGER REFERENCES vendors(id) ON DELETE SET NULL,
        notes TEXT NOT NULL DEFAULT '',
        created_at TEXT NOT NULL
      )`),
      s(`CREATE INDEX product_ingredients_product ON product_ingredients(product_id)`),
      s(`CREATE TABLE product_tests (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        product_id INTEGER NOT NULL REFERENCES products(id) ON DELETE CASCADE,
        lab_name TEXT NOT NULL,
        lab_accreditation TEXT NOT NULL DEFAULT '',
        batch_ref TEXT NOT NULL DEFAULT '',
        test_types TEXT NOT NULL DEFAULT '',
        tested_on TEXT,
        result TEXT NOT NULL DEFAULT 'pending' CHECK (result IN ('pending','pass','fail')),
        key_results TEXT NOT NULL DEFAULT '',
        coa_file_id INTEGER REFERENCES private_files(id) ON DELETE SET NULL,
        created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
        created_at TEXT NOT NULL
      )`),
      s(`CREATE INDEX product_tests_product ON product_tests(product_id)`),
      // The approval history: every decision is a new row, never an edit.
      // An area's current state is its latest row.
      s(`CREATE TABLE product_reviews (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        product_id INTEGER NOT NULL REFERENCES products(id) ON DELETE CASCADE,
        area TEXT NOT NULL CHECK (area IN ('classification','formulation','sourcing','testing','labeling','legal')),
        decision TEXT NOT NULL CHECK (decision IN ('approved','rejected','reopened')),
        notes TEXT NOT NULL DEFAULT '',
        reviewer_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
        reviewer_name TEXT NOT NULL,
        created_at TEXT NOT NULL
      )`),
      s(`CREATE INDEX product_reviews_product ON product_reviews(product_id, area, id)`),
      // 1 only while every area's latest decision is "approved". Needed (with
      // the company-wide sales switch) before a product can be "Available".
      s(`ALTER TABLE products ADD COLUMN compliance_cleared INTEGER NOT NULL DEFAULT 0`),
    ],
  },
  {
    id: 17,
    name: "compliance command center: licenses, inspections, corrective actions, regulatory alerts",
    statements: [
      s(`CREATE TABLE licenses (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL,
        kind TEXT NOT NULL DEFAULT 'other',
        jurisdiction TEXT NOT NULL DEFAULT 'texas' CHECK (jurisdiction IN ('federal','texas','county','city','other_state')),
        agency TEXT NOT NULL DEFAULT '',
        license_number TEXT NOT NULL DEFAULT '',
        holder TEXT NOT NULL DEFAULT '',
        status TEXT NOT NULL DEFAULT 'researching'
          CHECK (status IN ('researching','not_required','planned','applying','submitted','active','expired','suspended','revoked','denied')),
        applied_on TEXT,
        issued_on TEXT,
        expires_on TEXT,
        renewal_lead_days INTEGER NOT NULL DEFAULT 60,
        responsible_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
        scope TEXT NOT NULL DEFAULT '',
        source_url TEXT NOT NULL DEFAULT '',
        notes TEXT NOT NULL DEFAULT '',
        created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      )`),
      s(`CREATE TABLE license_products (
        license_id INTEGER NOT NULL REFERENCES licenses(id) ON DELETE CASCADE,
        product_id INTEGER NOT NULL REFERENCES products(id) ON DELETE CASCADE,
        PRIMARY KEY (license_id, product_id)
      )`),
      s(`CREATE TABLE inspections (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        license_id INTEGER REFERENCES licenses(id) ON DELETE SET NULL,
        agency TEXT NOT NULL,
        kind TEXT NOT NULL DEFAULT 'routine' CHECK (kind IN ('routine','pre_license','complaint','follow_up','self_audit','other')),
        scheduled_on TEXT,
        completed_on TEXT,
        inspector TEXT NOT NULL DEFAULT '',
        result TEXT NOT NULL DEFAULT 'scheduled' CHECK (result IN ('scheduled','passed','passed_with_findings','failed','cancelled')),
        findings TEXT NOT NULL DEFAULT '',
        notes TEXT NOT NULL DEFAULT '',
        created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      )`),
      s(`CREATE TABLE corrective_actions (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        title TEXT NOT NULL,
        source_type TEXT NOT NULL DEFAULT 'other' CHECK (source_type IN ('inspection','incident','compliance','product','audit','other')),
        source_id INTEGER,
        description TEXT NOT NULL DEFAULT '',
        root_cause TEXT NOT NULL DEFAULT '',
        action_plan TEXT NOT NULL DEFAULT '',
        owner_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
        due_on TEXT,
        status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open','in_progress','completed','verified','cancelled')),
        completed_on TEXT,
        verified_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
        verified_on TEXT,
        verification_notes TEXT NOT NULL DEFAULT '',
        created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      )`),
      s(`CREATE INDEX corrective_actions_source ON corrective_actions(source_type, source_id)`),
      s(`CREATE TABLE regulatory_alerts (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        title TEXT NOT NULL,
        jurisdiction TEXT NOT NULL DEFAULT 'texas' CHECK (jurisdiction IN ('federal','texas','county','city','other_state')),
        source_url TEXT NOT NULL,
        published_on TEXT,
        effective_on TEXT,
        summary TEXT NOT NULL DEFAULT '',
        impact_assessment TEXT NOT NULL DEFAULT '',
        status TEXT NOT NULL DEFAULT 'new' CHECK (status IN ('new','reviewing','action_needed','actioned','no_impact')),
        created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      )`),
      s(`CREATE TABLE alert_products (
        alert_id INTEGER NOT NULL REFERENCES regulatory_alerts(id) ON DELETE CASCADE,
        product_id INTEGER NOT NULL REFERENCES products(id) ON DELETE CASCADE,
        PRIMARY KEY (alert_id, product_id)
      )`),
    ],
  },
  {
    id: 18,
    name: "legal research center: authorities library, research history, source monitoring",
    statements: [
      // One legal authority (statute, rule, guidance…) from its official source.
      s(`CREATE TABLE legal_authorities (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        title TEXT NOT NULL,
        jurisdiction TEXT NOT NULL DEFAULT 'texas' CHECK (jurisdiction IN ('federal','texas','county','city','other_state')),
        authority_type TEXT NOT NULL DEFAULT 'statute'
          CHECK (authority_type IN ('statute','regulation','agency_guidance','executive_order','court_decision','proposed_rule','local_ordinance')),
        citation TEXT NOT NULL,
        official_url TEXT NOT NULL,
        effective_on TEXT,
        status TEXT NOT NULL DEFAULT 'current' CHECK (status IN ('current','pending','proposed','superseded','repealed')),
        topics TEXT NOT NULL DEFAULT '',
        summary TEXT NOT NULL DEFAULT '',
        compliance_impact TEXT NOT NULL DEFAULT '',
        confidence TEXT NOT NULL DEFAULT 'low' CHECK (confidence IN ('low','medium','high')),
        open_questions TEXT NOT NULL DEFAULT '',
        last_verified_on TEXT,
        verified_by_name TEXT NOT NULL DEFAULT '',
        attorney_status TEXT NOT NULL DEFAULT 'not_reviewed' CHECK (attorney_status IN ('not_reviewed','in_review','reviewed','needs_update')),
        attorney_name TEXT NOT NULL DEFAULT '',
        attorney_reviewed_on TEXT,
        attorney_notes TEXT NOT NULL DEFAULT '',
        source_hash TEXT NOT NULL DEFAULT '',
        source_checked_at TEXT,
        source_changed_at TEXT,
        source_check_error TEXT NOT NULL DEFAULT '',
        created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      )`),
      s(`CREATE TABLE authority_products (
        authority_id INTEGER NOT NULL REFERENCES legal_authorities(id) ON DELETE CASCADE,
        product_id INTEGER NOT NULL REFERENCES products(id) ON DELETE CASCADE,
        PRIMARY KEY (authority_id, product_id)
      )`),
      // The research history: questions asked and the answers found, with the
      // authorities each answer rests on.
      s(`CREATE TABLE research_questions (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        question TEXT NOT NULL,
        jurisdiction TEXT NOT NULL DEFAULT 'texas' CHECK (jurisdiction IN ('federal','texas','county','city','other_state')),
        status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open','answered','needs_attorney','closed')),
        answer TEXT NOT NULL DEFAULT '',
        answered_by_name TEXT NOT NULL DEFAULT '',
        answered_on TEXT,
        created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      )`),
      s(`CREATE TABLE research_question_authorities (
        question_id INTEGER NOT NULL REFERENCES research_questions(id) ON DELETE CASCADE,
        authority_id INTEGER NOT NULL REFERENCES legal_authorities(id) ON DELETE CASCADE,
        PRIMARY KEY (question_id, authority_id)
      )`),
    ],
  },
  {
    id: 19,
    name: "company intelligence: profile, ownership, contracts, insurance, IP, people, facilities, production, tax, vendor verification",
    statements: [
      // The company itself: one row, filled in only with real facts.
      s(`CREATE TABLE company_profile (
        id INTEGER PRIMARY KEY CHECK (id = 1),
        legal_name TEXT NOT NULL DEFAULT '',
        entity_type TEXT NOT NULL DEFAULT '',
        state_of_formation TEXT NOT NULL DEFAULT '',
        formation_date TEXT,
        formation_status TEXT NOT NULL DEFAULT 'planning' CHECK (formation_status IN ('planning','forming','formed','active','dissolved')),
        registered_agent TEXT NOT NULL DEFAULT '',
        principal_address TEXT NOT NULL DEFAULT '',
        fiscal_year_end TEXT NOT NULL DEFAULT '',
        notes TEXT NOT NULL DEFAULT '',
        updated_at TEXT NOT NULL,
        updated_by INTEGER REFERENCES users(id) ON DELETE SET NULL
      )`),
      s(`CREATE TABLE ownership (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL,
        kind TEXT NOT NULL DEFAULT 'individual',
        title TEXT NOT NULL DEFAULT '',
        percent_bp INTEGER NOT NULL DEFAULT 0 CHECK (percent_bp BETWEEN 0 AND 10000),
        units TEXT NOT NULL DEFAULT '',
        since TEXT,
        notes TEXT NOT NULL DEFAULT '',
        created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      )`),
      s(`CREATE TABLE contracts (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        title TEXT NOT NULL,
        kind TEXT NOT NULL DEFAULT 'other',
        counterparty TEXT NOT NULL DEFAULT '',
        vendor_id INTEGER REFERENCES vendors(id) ON DELETE SET NULL,
        status TEXT NOT NULL DEFAULT 'draft',
        signed_on TEXT,
        starts_on TEXT,
        ends_on TEXT,
        auto_renews INTEGER NOT NULL DEFAULT 0,
        notice_days INTEGER NOT NULL DEFAULT 30,
        value_cents INTEGER,
        responsible_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
        notes TEXT NOT NULL DEFAULT '',
        created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      )`),
      s(`CREATE TABLE insurance_policies (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL,
        kind TEXT NOT NULL DEFAULT 'other',
        insurer TEXT NOT NULL DEFAULT '',
        policy_number TEXT NOT NULL DEFAULT '',
        status TEXT NOT NULL DEFAULT 'researching',
        starts_on TEXT,
        ends_on TEXT,
        premium_cents INTEGER,
        limits TEXT NOT NULL DEFAULT '',
        coverage TEXT NOT NULL DEFAULT '',
        notes TEXT NOT NULL DEFAULT '',
        created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      )`),
      s(`CREATE TABLE ip_assets (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL,
        kind TEXT NOT NULL DEFAULT 'trademark',
        office TEXT NOT NULL DEFAULT '',
        registration_number TEXT NOT NULL DEFAULT '',
        status TEXT NOT NULL DEFAULT 'in_use',
        filed_on TEXT,
        registered_on TEXT,
        renewal_due TEXT,
        notes TEXT NOT NULL DEFAULT '',
        created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      )`),
      s(`CREATE TABLE people_records (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL,
        kind TEXT NOT NULL DEFAULT 'employee',
        title TEXT NOT NULL DEFAULT '',
        status TEXT NOT NULL DEFAULT 'candidate',
        email TEXT NOT NULL DEFAULT '',
        start_on TEXT,
        end_on TEXT,
        agreement_signed INTEGER NOT NULL DEFAULT 0,
        notes TEXT NOT NULL DEFAULT '',
        created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      )`),
      s(`CREATE TABLE facilities (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL,
        kind TEXT NOT NULL DEFAULT 'other',
        address TEXT NOT NULL DEFAULT '',
        status TEXT NOT NULL DEFAULT 'idea',
        contract_id INTEGER REFERENCES contracts(id) ON DELETE SET NULL,
        zoning_notes TEXT NOT NULL DEFAULT '',
        notes TEXT NOT NULL DEFAULT '',
        created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      )`),
      s(`CREATE TABLE production_plans (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        product_id INTEGER REFERENCES products(id) ON DELETE SET NULL,
        facility_id INTEGER REFERENCES facilities(id) ON DELETE SET NULL,
        planned_on TEXT,
        quantity TEXT NOT NULL DEFAULT '',
        status TEXT NOT NULL DEFAULT 'planned',
        batch_ref TEXT NOT NULL DEFAULT '',
        notes TEXT NOT NULL DEFAULT '',
        created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      )`),
      s(`CREATE TABLE tax_filings (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL,
        kind TEXT NOT NULL DEFAULT 'other',
        period TEXT NOT NULL DEFAULT '',
        due_on TEXT,
        status TEXT NOT NULL DEFAULT 'upcoming',
        filed_on TEXT,
        amount_cents INTEGER,
        notes TEXT NOT NULL DEFAULT '',
        created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      )`),
      // Supplier due diligence: one record per vendor.
      s(`CREATE TABLE vendor_verifications (
        vendor_id INTEGER PRIMARY KEY REFERENCES vendors(id) ON DELETE CASCADE,
        status TEXT NOT NULL DEFAULT 'unverified' CHECK (status IN ('unverified','in_review','verified','rejected')),
        license_type TEXT NOT NULL DEFAULT '',
        license_number TEXT NOT NULL DEFAULT '',
        checked_on TEXT,
        coa_on_file INTEGER NOT NULL DEFAULT 0,
        checked_by_name TEXT NOT NULL DEFAULT '',
        notes TEXT NOT NULL DEFAULT '',
        updated_at TEXT NOT NULL
      )`),
    ],
  },
  {
    id: 20,
    name: "AI intelligence center: conversation log and daily usage meter",
    statements: [
      // Every question asked of an assistant, its answer and what it cost.
      s(`CREATE TABLE ai_conversations (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
        user_name TEXT NOT NULL,
        assistant TEXT NOT NULL,
        question TEXT NOT NULL,
        answer TEXT NOT NULL DEFAULT '',
        citations TEXT NOT NULL DEFAULT '',
        context_refs TEXT NOT NULL DEFAULT '',
        status TEXT NOT NULL CHECK (status IN ('answered','no_source','refused','limit','error','disabled')),
        model TEXT NOT NULL DEFAULT '',
        input_tokens INTEGER NOT NULL DEFAULT 0,
        output_tokens INTEGER NOT NULL DEFAULT 0,
        neurons REAL NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL
      )`),
      s(`CREATE INDEX ai_conversations_user ON ai_conversations(user_id, created_at)`),
      // Estimated Workers AI use per UTC day (Cloudflare's free allowance resets at 00:00 UTC).
      s(`CREATE TABLE ai_usage (
        day TEXT PRIMARY KEY,
        neurons REAL NOT NULL DEFAULT 0,
        requests INTEGER NOT NULL DEFAULT 0
      )`),
      { sql: "INSERT OR IGNORE INTO settings (key, value, updated_at) VALUES ('ai_enabled', 'true', ?)", args: [new Date(0).toISOString()] },
    ],
  },
  {
    id: 21,
    name: "launch list double opt-in: an address joins only after its owner confirms by email",
    statements: [
      s(`ALTER TABLE launch_signups ADD COLUMN confirmed_at TEXT`),
      s(`ALTER TABLE launch_signups ADD COLUMN confirm_token_hash TEXT`),
      s(`ALTER TABLE launch_signups ADD COLUMN confirm_expires_at TEXT`),
      // Addresses that were on the list before confirmation existed stay on it.
      s(`UPDATE launch_signups SET confirmed_at = created_at WHERE confirmed_at IS NULL`),
      s(`CREATE INDEX launch_confirm_token ON launch_signups(confirm_token_hash)`),
    ],
  },
];

// ── Access ───────────────────────────────────────────────────────────────────

let ready: Promise<void> | null = null;

/**
 * D1 reports brief connection drops ("Network connection lost", storage
 * resets) that Cloudflare advises retrying. Used for reads and for the
 * schema update, which are safe to repeat; never for writes, which might
 * already have been applied.
 */
const TRANSIENT = /Network connection lost|storage (operation|caused object)|reset because|Internal error|temporarily unavailable|timed out/i;
export async function withRetry<T>(fn: () => Promise<T>, attempts = 3): Promise<T> {
  for (let i = 1; ; i++) {
    try {
      return await fn();
    } catch (error) {
      if (i >= attempts || !TRANSIENT.test(String((error as Error)?.message ?? error))) throw error;
      await new Promise((r) => setTimeout(r, 150 * 2 ** i));
    }
  }
}

/** The database, guaranteed to have every table. Await this before any query. */
export async function database(): Promise<D1Database> {
  ready ??= withRetry(migrate).catch(async (error) => {
    ready = null;
    const { captureError } = await import("~/lib/log.server");
    await captureError(error, { severity: "critical", category: "migration" });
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

/** Which schema steps the code has, and which the database has applied (health checks). */
export async function migrationStatus(): Promise<{ expected: number[]; applied: number[]; missing: number[] }> {
  const db = await database();
  const applied = [...(await appliedIds(db))].sort((a, b) => a - b);
  const expected = MIGRATIONS.map((m) => m.id);
  return { expected, applied, missing: expected.filter((id) => !applied.includes(id)) };
}

/** Records a failed query (with the SQL shape, never the values), then lets the error continue. */
async function failedQuery(error: unknown, sql: string): Promise<never> {
  const { captureError } = await import("~/lib/log.server");
  await captureError(error, { severity: "error", category: "database", context: { sql: sql.replace(/\s+/g, " ").slice(0, 300) } });
  throw error;
}

/** For tests: forget that the schema was checked, so a new database is set up again. */
export function resetDatabaseState(): void {
  ready = null;
}

export const nowIso = (): string => new Date().toISOString();

/** Runs one statement and returns every row. */
export async function all<T>(sql: string, ...args: unknown[]): Promise<T[]> {
  const db = await database();
  try {
    const { results } = await withRetry(() => db.prepare(sql).bind(...args).all<T>());
    return results;
  } catch (error) {
    return failedQuery(error, sql);
  }
}

/** Runs one statement and returns the first row, or null. */
export async function first<T>(sql: string, ...args: unknown[]): Promise<T | null> {
  const db = await database();
  try {
    return await withRetry(() => db.prepare(sql).bind(...args).first<T>());
  } catch (error) {
    return failedQuery(error, sql);
  }
}

/** Runs one statement that changes data. Returns the new row id and how many rows changed. */
export async function run(sql: string, ...args: unknown[]): Promise<{ id: number; changes: number }> {
  const db = await database();
  try {
    const result = await db.prepare(sql).bind(...args).run();
    return { id: Number(result.meta.last_row_id ?? 0), changes: Number(result.meta.changes ?? 0) };
  } catch (error) {
    return failedQuery(error, sql);
  }
}

/** Runs several statements as one all-or-nothing unit. */
export async function transaction(statements: Statement[]): Promise<void> {
  if (!statements.length) return;
  const db = await database();
  await db.batch(statements.map(({ sql, args }) => db.prepare(sql).bind(...(args ?? []))));
}
