// Specialization Phase 3: the Legal Research Center stays honest. Official
// sources only, dated checks, attorney sign-off by an owner, answers that
// cite their sources, and a monitor that notices when a source page changes.

import { beforeEach, describe, expect, it } from "vitest";

import { officialSourceProblem } from "~/lib/admin/legal";
import {
  authoritiesForProduct,
  getAuthority,
  getQuestion,
  monitorSources,
  normalizePageText,
  recordAttorneyReview,
  saveAuthority,
  saveQuestion,
  type AuthorityInput,
} from "~/lib/admin/legal.server";
import { createUser } from "~/lib/admin/people.server";
import { addDays, todayInCompanyZone } from "~/lib/admin/records.server";
import { createFirstOwner, getUser, type AdminUser } from "~/lib/auth.server";
import type { TestD1 } from "./d1";
import { freshDatabase, siteRequest } from "./setup-db";

let db: TestD1;
let owner: AdminUser;
let admin: AdminUser;
const req = () => siteRequest("/admin", { method: "POST" });
const today = () => todayInCompanyZone();

const entry = (over: Partial<AuthorityInput> = {}): AuthorityInput => ({
  title: "Federal definition of hemp",
  jurisdiction: "federal",
  authorityType: "statute",
  citation: "7 U.S.C. § 1639o",
  officialUrl: "https://uscode.house.gov/view.xhtml?req=granuleid:USC-prelim-title7-section1639o",
  effectiveOn: "",
  status: "current",
  topics: ["hemp", "production"],
  summary: "Defines hemp by its delta-9 THC concentration on a dry weight basis.",
  complianceImpact: "Products must stay within the federal hemp definition. Research, not legal advice.",
  confidence: "high",
  openQuestions: "",
  lastVerifiedOn: today(),
  productIds: [],
  ...over,
});

beforeEach(async () => {
  db = await freshDatabase();
  const setup = await createFirstOwner(siteRequest("/admin/setup", { method: "POST" }), { name: "Founder", email: "founder@example.com", password: "a-long-owner-passphrase-42", setupCode: "test-setup-code-123456" });
  if (!setup.ok) throw new Error("setup");
  owner = (await getUser(siteRequest("/admin", { cookie: setup.cookie.split(";")[0] })))!;
  const made = await createUser(req(), owner, { name: "Ada Admin", email: "admin@example.com", role: "admin", password: "another-long-passphrase-77" });
  if (!made.ok) throw new Error("user");
  admin = { id: made.id, email: "admin@example.com", name: "Ada Admin", role: "admin", disabled: false, createdAt: "", lastLoginAt: null, mustChangePassword: false, twoStepEnabled: true } as AdminUser;
});

describe("official sources only", () => {
  it("accepts government addresses and refuses everything else", () => {
    expect(officialSourceProblem("https://uscode.house.gov/view.xhtml")).toBeNull();
    expect(officialSourceProblem("https://www.ecfr.gov/current/title-7/part-990")).toBeNull();
    expect(officialSourceProblem("https://statutes.capitol.texas.gov/Docs/HS/htm/HS.443.htm")).toBeNull();
    expect(officialSourceProblem("https://texreg.sos.state.tx.us/public/readtac$ext.ViewTAC")).toBeNull();
    expect(officialSourceProblem("https://www.dshs.texas.gov/consumable-hemp-program")).toBeNull();
    expect(officialSourceProblem("https://someblog.com/texas-hemp-law")).toMatch(/official government source/);
    expect(officialSourceProblem("https://www.law.cornell.edu/uscode/text/7/1639o")).toMatch(/official/);
    expect(officialSourceProblem("not a url")).toBeTruthy();
  });

  it("an entry 'in effect' needs a summary and the date it was checked", async () => {
    const r = await saveAuthority(req(), owner, null, entry({ summary: "", lastVerifiedOn: "" }));
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.errors.summary).toBeTruthy();
      expect(r.errors.lastVerifiedOn).toBeTruthy();
    }
    expect((await saveAuthority(req(), owner, null, entry({ officialUrl: "https://example.com/x" }))).ok).toBe(false);
    expect((await saveAuthority(req(), owner, null, entry())).ok).toBe(true);
  });
});

describe("attorney review", () => {
  it("only an owner records it, with the attorney's name and date", async () => {
    const made = await saveAuthority(req(), owner, null, entry());
    if (!made.ok) throw new Error("save");
    expect((await recordAttorneyReview(req(), admin, made.id, { status: "reviewed", attorneyName: "A. Lawyer", reviewedOn: today(), notes: "" })).ok).toBe(false);
    expect((await recordAttorneyReview(req(), owner, made.id, { status: "reviewed", attorneyName: "", reviewedOn: "", notes: "" })).ok).toBe(false);
    expect((await recordAttorneyReview(req(), owner, made.id, { status: "reviewed", attorneyName: "A. Lawyer, Example LLP", reviewedOn: today(), notes: "Accurate." })).ok).toBe(true);
    expect((await getAuthority(owner, made.id))?.attorneyStatus).toBe("reviewed");
  });

  it("changing what the entry says afterwards marks it 'changed since the attorney's review'", async () => {
    const made = await saveAuthority(req(), owner, null, entry());
    if (!made.ok) throw new Error("save");
    await recordAttorneyReview(req(), owner, made.id, { status: "reviewed", attorneyName: "A. Lawyer", reviewedOn: today(), notes: "" });
    // Adding a topic is not a change to what it says.
    await saveAuthority(req(), owner, made.id, entry({ topics: ["hemp", "production", "testing"] }));
    expect((await getAuthority(owner, made.id))?.attorneyStatus).toBe("reviewed");
    await saveAuthority(req(), owner, made.id, entry({ summary: "Rewritten summary." }));
    expect((await getAuthority(owner, made.id))?.attorneyStatus).toBe("needs_update");
  });
});

describe("keeping entries current", () => {
  it("flags entries not checked in 180 days", async () => {
    const made = await saveAuthority(req(), owner, null, entry({ lastVerifiedOn: addDays(today(), -200) }));
    if (!made.ok) throw new Error("save");
    expect((await getAuthority(owner, made.id))?.reverifyDue).toBe(true);
    await saveAuthority(req(), owner, made.id, entry({ lastVerifiedOn: today() }));
    expect((await getAuthority(owner, made.id))?.reverifyDue).toBe(false);
  });

  it("the monitor notices a changed source page, ignoring dates that change on every visit", async () => {
    expect(normalizePageText("<p>Updated 12/01/2026 at 10:30 am</p><p>Hemp means…</p>")).toBe(normalizePageText("<p>Updated 12/02/2026 at 4:05 pm</p><p>Hemp means…</p>"));
    const made = await saveAuthority(req(), owner, null, entry());
    if (!made.ok) throw new Error("save");
    let page = "<html><body><p>Up to date as of 11/28/2026</p><p>Hemp means the plant Cannabis sativa L. with not more than 0.3 percent.</p></body></html>";
    const fake = (async () => new Response(page, { status: 200 })) as unknown as typeof fetch;
    expect(await monitorSources(10, fake)).toEqual({ checked: 1, changed: 0, failed: 0 });
    page = page.replace("11/28/2026", "11/30/2026");
    expect((await monitorSources(10, fake)).changed).toBe(0);
    page = page.replace("0.3 percent", "0.4 milligrams total THC per container");
    expect((await monitorSources(10, fake)).changed).toBe(1);
    const a = (await getAuthority(owner, made.id))!;
    expect(a.sourceChangedAt).toBeTruthy();
    expect(a.reverifyDue).toBe(true);
    // A person reads it again and updates the check date: the flag clears.
    await saveAuthority(req(), owner, made.id, entry({ lastVerifiedOn: today(), summary: "Updated summary after re-reading." }));
    db.db.prepare("UPDATE legal_authorities SET source_changed_at = ? WHERE id = ?").run(`${addDays(today(), -1)}T12:00:00.000Z`, made.id);
    expect((await getAuthority(owner, made.id))?.reverifyDue).toBe(false);
  });

  it("an unreachable source is recorded, not hidden", async () => {
    await saveAuthority(req(), owner, null, entry());
    const failing = (async () => new Response("no", { status: 503 })) as unknown as typeof fetch;
    expect((await monitorSources(10, failing)).failed).toBe(1);
    const row = db.db.prepare("SELECT source_check_error FROM legal_authorities").get() as { source_check_error: string };
    expect(row.source_check_error).toMatch(/503/);
  });
});

describe("research history", () => {
  it("an answer must cite the library, and shows how many cited entries lack attorney review", async () => {
    const made = await saveAuthority(req(), owner, null, entry());
    if (!made.ok) throw new Error("save");
    const noCite = await saveQuestion(req(), owner, null, { question: "Can we sell hemp flower in Texas?", jurisdiction: "texas", status: "answered", answer: "Maybe.", authorityIds: [] });
    expect(noCite.ok).toBe(false);
    const ok = await saveQuestion(req(), owner, null, { question: "Can we sell hemp flower in Texas?", jurisdiction: "texas", status: "answered", answer: "See the cited definition.", authorityIds: [made.id, 99999] });
    if (!ok.ok) throw new Error(JSON.stringify(ok.errors));
    const q = (await getQuestion(owner, ok.id))!;
    expect(q.authorityIds).toEqual([made.id]);
    expect(q.unreviewedCitations).toBe(1);
    expect(q.answeredByName).toBe("Founder");
  });

  it("entries linked to a product show on its compliance file", async () => {
    const product = (db.db.prepare("SELECT id FROM products ORDER BY id LIMIT 1").get() as { id: number } | undefined)?.id;
    if (!product) return;
    await saveAuthority(req(), owner, null, entry({ productIds: [product] }));
    expect((await authoritiesForProduct(owner, product)).map((a) => a.citation)).toEqual(["7 U.S.C. § 1639o"]);
  });
});
