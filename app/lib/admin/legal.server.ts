// Legal Research Center (Specialization Phase 3).
//
// A library of legal authorities taken from official sources, a research
// history of questions and the authorities each answer rests on, an attorney
// sign-off on each entry, and a daily check of every official source page
// that flags entries whose source changed.
//
// Rules:
//   • Official sources only (.gov, .mil, state .us). Blogs and summaries are refused.
//   • "In effect" needs a summary and the date it was last checked against the source.
//   • Only an owner records an attorney's review, with the attorney's name and date.
//   • Changing what an entry says after an attorney reviewed it marks it
//     "changed since the attorney's review".
//   • An answered research question must cite at least one library entry.
//   • Nothing here is legal advice, and nothing here says the company may sell.

import { recordActivity, assertCan, can, type AdminUser } from "~/lib/auth.server";
import { all, first, nowIso, run } from "~/lib/db.server";
import type { FormErrors } from "~/lib/admin/forms";
import {
  ATTORNEY_STATUS_LABELS,
  ATTORNEY_STATUSES,
  AUTHORITY_STATUS_LABELS,
  AUTHORITY_STATUSES,
  AUTHORITY_TYPES,
  authorityCode,
  CONFIDENCES,
  officialSourceProblem,
  QUESTION_STATUSES,
  questionCode,
  REVERIFY_AFTER_DAYS,
  TOPICS,
  type AttorneyStatus,
  type AuthorityStatus,
  type AuthorityType,
  type Confidence,
  type QuestionStatus,
  type Topic,
} from "~/lib/admin/legal";
import { JURISDICTIONS, type Jurisdiction } from "~/lib/admin/compliance-center";
import { addDays, deleteAttachmentsOf, parseDate, todayInCompanyZone } from "~/lib/admin/records.server";
import { log } from "~/lib/log.server";

const oneOf = <T extends string>(list: readonly T[], value: string): T | null => ((list as readonly string[]).includes(value) ? (value as T) : null);
const text = (value: string, max: number, field: string, errors: FormErrors, label = "This") => {
  const v = value.trim();
  if (v.length > max) errors[field] = `${label} can be up to ${max.toLocaleString()} characters.`;
  return v.slice(0, max);
};
const dateField = (value: string, field: string, errors: FormErrors): string | null => {
  const d = parseDate(value);
  if (d === undefined) {
    errors[field] = "Use a real date.";
    return null;
  }
  return d;
};
async function validIds(table: string, ids: number[]): Promise<number[]> {
  const unique = [...new Set(ids.filter((n) => Number.isInteger(n) && n > 0))].slice(0, 300);
  if (!unique.length) return [];
  const rows = await all<{ id: number }>(`SELECT id FROM ${table} WHERE id IN (${unique.map(() => "?").join(",")})`, ...unique);
  return rows.map((r) => r.id);
}

// ═════════════════════════════════════════════════════════════════════════════
// Authorities
// ═════════════════════════════════════════════════════════════════════════════

export type Authority = {
  id: number;
  code: string;
  title: string;
  jurisdiction: Jurisdiction;
  authorityType: AuthorityType;
  citation: string;
  officialUrl: string;
  effectiveOn: string | null;
  status: AuthorityStatus;
  topics: Topic[];
  summary: string;
  complianceImpact: string;
  confidence: Confidence;
  openQuestions: string;
  lastVerifiedOn: string | null;
  verifiedByName: string;
  /** Not checked against its source for REVERIFY_AFTER_DAYS, or the source page changed since. */
  reverifyDue: boolean;
  attorneyStatus: AttorneyStatus;
  attorneyName: string;
  attorneyReviewedOn: string | null;
  attorneyNotes: string;
  sourceCheckedAt: string | null;
  sourceChangedAt: string | null;
  sourceCheckError: string;
  productIds: number[];
  updatedAt: string;
};

type AuthorityRow = {
  id: number;
  title: string;
  jurisdiction: Jurisdiction;
  authority_type: AuthorityType;
  citation: string;
  official_url: string;
  effective_on: string | null;
  status: AuthorityStatus;
  topics: string;
  summary: string;
  compliance_impact: string;
  confidence: Confidence;
  open_questions: string;
  last_verified_on: string | null;
  verified_by_name: string;
  attorney_status: AttorneyStatus;
  attorney_name: string;
  attorney_reviewed_on: string | null;
  attorney_notes: string;
  source_checked_at: string | null;
  source_changed_at: string | null;
  source_check_error: string;
  product_ids: string | null;
  updated_at: string;
};

const AUTHORITY_SELECT = `SELECT a.*, (SELECT group_concat(product_id) FROM authority_products ap WHERE ap.authority_id = a.id) AS product_ids FROM legal_authorities a`;

const toAuthority = (r: AuthorityRow, today: string): Authority => {
  const stale = !r.last_verified_on || r.last_verified_on < addDays(today, -REVERIFY_AFTER_DAYS);
  const changedSince = Boolean(r.source_changed_at && (!r.last_verified_on || r.source_changed_at.slice(0, 10) >= r.last_verified_on));
  return {
    id: r.id,
    code: authorityCode(r.id),
    title: r.title,
    jurisdiction: r.jurisdiction,
    authorityType: r.authority_type,
    citation: r.citation,
    officialUrl: r.official_url,
    effectiveOn: r.effective_on,
    status: r.status,
    topics: r.topics.split(",").filter((t): t is Topic => (TOPICS as readonly string[]).includes(t)),
    summary: r.summary,
    complianceImpact: r.compliance_impact,
    confidence: r.confidence,
    openQuestions: r.open_questions,
    lastVerifiedOn: r.last_verified_on,
    verifiedByName: r.verified_by_name,
    reverifyDue: r.status !== "repealed" && r.status !== "superseded" && (stale || changedSince),
    attorneyStatus: r.attorney_status,
    attorneyName: r.attorney_name,
    attorneyReviewedOn: r.attorney_reviewed_on,
    attorneyNotes: r.attorney_notes,
    sourceCheckedAt: r.source_checked_at,
    sourceChangedAt: changedSince ? r.source_changed_at : null,
    sourceCheckError: r.source_check_error,
    productIds: (r.product_ids ?? "").split(",").filter(Boolean).map(Number),
    updatedAt: r.updated_at,
  };
};

export type AuthorityFilter = { q: string; jurisdiction: string; topic: string; status: string; flag: string };

export async function listAuthorities(actor: AdminUser, filter: Partial<AuthorityFilter> = {}): Promise<Authority[]> {
  assertCan(actor, "operations.read");
  const where: string[] = [];
  const args: unknown[] = [];
  if (filter.q) {
    where.push("(a.title LIKE ? OR a.citation LIKE ? OR a.summary LIKE ?)");
    const like = `%${filter.q.replace(/[%_]/g, "")}%`;
    args.push(like, like, like);
  }
  const jurisdiction = oneOf(JURISDICTIONS, filter.jurisdiction ?? "");
  if (jurisdiction) {
    where.push("a.jurisdiction = ?");
    args.push(jurisdiction);
  }
  const status = oneOf(AUTHORITY_STATUSES, filter.status ?? "");
  if (status) {
    where.push("a.status = ?");
    args.push(status);
  }
  const topic = oneOf(TOPICS, filter.topic ?? "");
  if (topic) {
    where.push("(',' || a.topics || ',') LIKE ?");
    args.push(`%,${topic},%`);
  }
  const today = todayInCompanyZone();
  const rows = await all<AuthorityRow>(
    `${AUTHORITY_SELECT} ${where.length ? `WHERE ${where.join(" AND ")}` : ""} ORDER BY CASE a.jurisdiction WHEN 'federal' THEN 0 WHEN 'texas' THEN 1 ELSE 2 END, a.citation`,
    ...args,
  );
  let list = rows.map((r) => toAuthority(r, today));
  if (filter.flag === "reverify") list = list.filter((a) => a.reverifyDue);
  if (filter.flag === "unreviewed") list = list.filter((a) => a.attorneyStatus !== "reviewed");
  return list;
}

export async function getAuthority(actor: AdminUser, id: number): Promise<Authority | null> {
  assertCan(actor, "operations.read");
  const r = await first<AuthorityRow>(`${AUTHORITY_SELECT} WHERE a.id = ?`, id);
  return r ? toAuthority(r, todayInCompanyZone()) : null;
}

export type AuthorityInput = {
  title: string;
  jurisdiction: string;
  authorityType: string;
  citation: string;
  officialUrl: string;
  effectiveOn: string;
  status: string;
  topics: string[];
  summary: string;
  complianceImpact: string;
  confidence: string;
  openQuestions: string;
  lastVerifiedOn: string;
  productIds: number[];
};

type Saved = { ok: true; id: number } | { ok: false; errors: FormErrors };

export async function saveAuthority(request: Request, actor: AdminUser, id: number | null, input: AuthorityInput): Promise<Saved> {
  assertCan(actor, "operations.write");
  const errors: FormErrors = {};
  const title = text(input.title, 300, "title", errors, "The title");
  if (title.length < 3) errors.title = "Give the entry a short title.";
  const jurisdiction = oneOf(JURISDICTIONS, input.jurisdiction);
  if (!jurisdiction) errors.jurisdiction = "Choose a jurisdiction.";
  const authorityType = oneOf(AUTHORITY_TYPES, input.authorityType);
  if (!authorityType) errors.authorityType = "Choose what kind of authority it is.";
  const status = oneOf(AUTHORITY_STATUSES, input.status);
  if (!status) errors.status = "Choose a status.";
  const confidence = oneOf(CONFIDENCES, input.confidence);
  if (!confidence) errors.confidence = "Choose a confidence level.";
  const citation = text(input.citation, 300, "citation", errors, "The citation");
  if (!citation) errors.citation = "Give the formal citation, for example 7 U.S.C. § 1639o.";
  const officialUrl = text(input.officialUrl, 600, "officialUrl", errors, "The link");
  const urlProblem = officialUrl ? officialSourceProblem(officialUrl) : "Link the official source.";
  if (urlProblem) errors.officialUrl = urlProblem;
  const effectiveOn = dateField(input.effectiveOn, "effectiveOn", errors);
  const lastVerifiedOn = dateField(input.lastVerifiedOn, "lastVerifiedOn", errors);
  if (lastVerifiedOn && lastVerifiedOn > todayInCompanyZone()) errors.lastVerifiedOn = "The check date cannot be in the future.";
  const topics = input.topics.filter((t) => (TOPICS as readonly string[]).includes(t));
  const summary = text(input.summary, 8000, "summary", errors, "The summary");
  const complianceImpact = text(input.complianceImpact, 8000, "complianceImpact", errors, "The impact");
  const openQuestions = text(input.openQuestions, 8000, "openQuestions", errors, "Open questions");
  if (status === "current" && !summary) errors.summary = "Summarize what the source says before marking it In effect.";
  if (status === "current" && !lastVerifiedOn) errors.lastVerifiedOn = "Give the date you last read it on the official source.";
  const productIds = await validIds("products", input.productIds);
  if (Object.keys(errors).length || !jurisdiction || !authorityType || !status || !confidence) return { ok: false, errors };

  const now = nowIso();
  const values = [title, jurisdiction, authorityType, citation, officialUrl, effectiveOn, status, topics.join(","), summary, complianceImpact, confidence, openQuestions, lastVerifiedOn];
  let authorityId = id;
  if (id === null) {
    const made = await run(
      `INSERT INTO legal_authorities (title, jurisdiction, authority_type, citation, official_url, effective_on, status, topics, summary, compliance_impact, confidence, open_questions, last_verified_on, verified_by_name, created_by, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      ...values,
      lastVerifiedOn ? actor.name : "",
      actor.id,
      now,
      now,
    );
    authorityId = made.id;
    await recordActivity(request, actor, "created", "authority", String(made.id), `Added ${authorityCode(made.id)} ${citation}.`);
  } else {
    const before = await getAuthority(actor, id);
    if (!before) return { ok: false, errors: { form: "This entry no longer exists." } };
    // What the entry says changed: an attorney's review no longer covers it.
    const substantive =
      before.citation !== citation ||
      before.summary !== summary ||
      before.complianceImpact !== complianceImpact ||
      before.status !== status ||
      before.effectiveOn !== effectiveOn ||
      before.officialUrl !== officialUrl;
    const attorneyStatus: AttorneyStatus = substantive && before.attorneyStatus === "reviewed" ? "needs_update" : before.attorneyStatus;
    const reverified = lastVerifiedOn && lastVerifiedOn !== before.lastVerifiedOn;
    await run(
      `UPDATE legal_authorities SET title = ?, jurisdiction = ?, authority_type = ?, citation = ?, official_url = ?, effective_on = ?, status = ?, topics = ?, summary = ?,
         compliance_impact = ?, confidence = ?, open_questions = ?, last_verified_on = ?, verified_by_name = ?, attorney_status = ?,
         source_changed_at = ${reverified ? "NULL" : "source_changed_at"}, updated_at = ? WHERE id = ?`,
      ...values,
      reverified ? actor.name : before.verifiedByName,
      attorneyStatus,
      now,
      id,
    );
    await recordActivity(
      request,
      actor,
      "updated",
      "authority",
      String(id),
      `Updated ${authorityCode(id)} ${citation}${attorneyStatus !== before.attorneyStatus ? " (changed since the attorney's review)" : ""}${reverified ? `; re-checked against the source on ${lastVerifiedOn}` : ""}.`,
    );
  }
  await run("DELETE FROM authority_products WHERE authority_id = ?", authorityId);
  for (const p of productIds) await run("INSERT INTO authority_products (authority_id, product_id) VALUES (?, ?)", authorityId, p);
  return { ok: true, id: authorityId! };
}

/** Owners record an attorney's review (or send an entry to one). */
export async function recordAttorneyReview(
  request: Request,
  actor: AdminUser,
  id: number,
  input: { status: string; attorneyName: string; reviewedOn: string; notes: string },
): Promise<{ ok: true } | { ok: false; errors: FormErrors }> {
  if (!can(actor, "compliance.manage")) return { ok: false, errors: { attorney: "Only an owner can record an attorney's review." } };
  const errors: FormErrors = {};
  const status = oneOf(ATTORNEY_STATUSES, input.status);
  if (!status || status === "needs_update") errors.attorneyStatus = "Choose a review status.";
  const attorneyName = text(input.attorneyName, 200, "attorneyName", errors, "The name");
  const notes = text(input.notes, 8000, "attorneyNotes", errors, "Notes");
  const reviewedOn = dateField(input.reviewedOn, "attorneyReviewedOn", errors);
  if (status === "reviewed") {
    if (!attorneyName) errors.attorneyName = "Name the attorney or firm who reviewed it.";
    if (!reviewedOn) errors.attorneyReviewedOn = "Give the date of the review.";
    if (reviewedOn && reviewedOn > todayInCompanyZone()) errors.attorneyReviewedOn = "The review date cannot be in the future.";
  }
  if (status === "in_review" && !attorneyName) errors.attorneyName = "Name the attorney or firm it was sent to.";
  if (Object.keys(errors).length || !status) return { ok: false, errors };
  const a = await getAuthority(actor, id);
  if (!a) return { ok: false, errors: { attorney: "This entry no longer exists." } };
  await run(
    "UPDATE legal_authorities SET attorney_status = ?, attorney_name = ?, attorney_reviewed_on = ?, attorney_notes = ?, updated_at = ? WHERE id = ?",
    status,
    attorneyName,
    status === "reviewed" ? reviewedOn : null,
    notes,
    nowIso(),
    id,
  );
  await recordActivity(request, actor, "attorney review", "authority", String(id), `${a.code}: ${ATTORNEY_STATUS_LABELS[status]}${attorneyName ? ` (${attorneyName})` : ""}.`);
  return { ok: true };
}

export async function deleteAuthority(request: Request, actor: AdminUser, id: number): Promise<boolean> {
  assertCan(actor, "operations.write");
  const a = await getAuthority(actor, id);
  if (!a) return false;
  await deleteAttachmentsOf("authority", id);
  await run("DELETE FROM legal_authorities WHERE id = ?", id);
  await recordActivity(request, actor, "deleted", "authority", String(id), `Deleted ${a.code} ${a.citation}.`);
  return true;
}

export async function authorityChoices(): Promise<{ id: number; label: string }[]> {
  const rows = await all<{ id: number; citation: string; title: string }>("SELECT id, citation, title FROM legal_authorities ORDER BY citation");
  return rows.map((r) => ({ id: r.id, label: `${authorityCode(r.id)} ${r.citation}: ${r.title}` }));
}

/** The library entries linked to one product (shown on its compliance file). */
export async function authoritiesForProduct(actor: AdminUser, productId: number): Promise<Authority[]> {
  if (!can(actor, "operations.read")) return [];
  const today = todayInCompanyZone();
  const rows = await all<AuthorityRow>(`${AUTHORITY_SELECT} WHERE a.id IN (SELECT authority_id FROM authority_products WHERE product_id = ?) ORDER BY a.citation`, productId);
  return rows.map((r) => toAuthority(r, today));
}

// ═════════════════════════════════════════════════════════════════════════════
// Research history
// ═════════════════════════════════════════════════════════════════════════════

export type ResearchQuestion = {
  id: number;
  code: string;
  question: string;
  jurisdiction: Jurisdiction;
  status: QuestionStatus;
  answer: string;
  answeredByName: string;
  answeredOn: string | null;
  authorityIds: number[];
  /** Cited entries no attorney has reviewed yet. */
  unreviewedCitations: number;
  createdAt: string;
  updatedAt: string;
};

type QuestionRow = {
  id: number;
  question: string;
  jurisdiction: Jurisdiction;
  status: QuestionStatus;
  answer: string;
  answered_by_name: string;
  answered_on: string | null;
  authority_ids: string | null;
  unreviewed: number;
  created_at: string;
  updated_at: string;
};

const QUESTION_SELECT = `SELECT q.*,
  (SELECT group_concat(authority_id) FROM research_question_authorities x WHERE x.question_id = q.id) AS authority_ids,
  (SELECT COUNT(*) FROM research_question_authorities x JOIN legal_authorities a ON a.id = x.authority_id WHERE x.question_id = q.id AND a.attorney_status != 'reviewed') AS unreviewed
  FROM research_questions q`;

const toQuestion = (r: QuestionRow): ResearchQuestion => ({
  id: r.id,
  code: questionCode(r.id),
  question: r.question,
  jurisdiction: r.jurisdiction,
  status: r.status,
  answer: r.answer,
  answeredByName: r.answered_by_name,
  answeredOn: r.answered_on,
  authorityIds: (r.authority_ids ?? "").split(",").filter(Boolean).map(Number),
  unreviewedCitations: r.unreviewed,
  createdAt: r.created_at,
  updatedAt: r.updated_at,
});

export async function listQuestions(actor: AdminUser): Promise<ResearchQuestion[]> {
  assertCan(actor, "operations.read");
  const rows = await all<QuestionRow>(`${QUESTION_SELECT} ORDER BY CASE q.status WHEN 'open' THEN 0 WHEN 'needs_attorney' THEN 1 ELSE 2 END, q.updated_at DESC LIMIT 500`);
  return rows.map(toQuestion);
}

export async function getQuestion(actor: AdminUser, id: number): Promise<ResearchQuestion | null> {
  assertCan(actor, "operations.read");
  const r = await first<QuestionRow>(`${QUESTION_SELECT} WHERE q.id = ?`, id);
  return r ? toQuestion(r) : null;
}

export type QuestionInput = { question: string; jurisdiction: string; status: string; answer: string; authorityIds: number[] };

export async function saveQuestion(request: Request, actor: AdminUser, id: number | null, input: QuestionInput): Promise<Saved> {
  assertCan(actor, "operations.write");
  const errors: FormErrors = {};
  const question = text(input.question, 2000, "question", errors, "The question");
  if (question.length < 5) errors.question = "Write the question.";
  const jurisdiction = oneOf(JURISDICTIONS, input.jurisdiction);
  if (!jurisdiction) errors.jurisdiction = "Choose a jurisdiction.";
  const status = oneOf(QUESTION_STATUSES, input.status);
  if (!status) errors.status = "Choose a status.";
  const answer = text(input.answer, 12000, "answer", errors, "The answer");
  const authorityIds = await validIds("legal_authorities", input.authorityIds);
  if (status === "answered") {
    if (!answer) errors.answer = "Write the answer before marking it answered.";
    if (!authorityIds.length) errors.authorityIds = "An answer must cite at least one library entry. Add the authority to the library first.";
  }
  if (status === "needs_attorney" && !answer) errors.answer = "Write what the research found so far, and what the attorney needs to decide.";
  if (Object.keys(errors).length || !jurisdiction || !status) return { ok: false, errors };

  const now = nowIso();
  const before = id ? await getQuestion(actor, id) : null;
  if (id && !before) return { ok: false, errors: { form: "This question no longer exists." } };
  const newlyAnswered = status === "answered" && before?.status !== "answered";
  let questionId = id;
  if (id === null) {
    const made = await run(
      `INSERT INTO research_questions (question, jurisdiction, status, answer, answered_by_name, answered_on, created_by, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      question,
      jurisdiction,
      status,
      answer,
      status === "answered" ? actor.name : "",
      status === "answered" ? todayInCompanyZone() : null,
      actor.id,
      now,
      now,
    );
    questionId = made.id;
    await recordActivity(request, actor, "created", "research", String(made.id), `Logged research question ${questionCode(made.id)}.`);
  } else {
    await run(
      `UPDATE research_questions SET question = ?, jurisdiction = ?, status = ?, answer = ?,
         answered_by_name = ${newlyAnswered ? "?" : "answered_by_name"}, answered_on = ${newlyAnswered ? "?" : "answered_on"}, updated_at = ? WHERE id = ?`,
      question,
      jurisdiction,
      status,
      answer,
      ...(newlyAnswered ? [actor.name, todayInCompanyZone()] : []),
      now,
      id,
    );
    await recordActivity(request, actor, newlyAnswered ? "answered" : "updated", "research", String(id), `${newlyAnswered ? "Answered" : "Updated"} research question ${questionCode(id)}.`);
  }
  await run("DELETE FROM research_question_authorities WHERE question_id = ?", questionId);
  for (const a of authorityIds) await run("INSERT INTO research_question_authorities (question_id, authority_id) VALUES (?, ?)", questionId, a);
  return { ok: true, id: questionId! };
}

export async function deleteQuestion(request: Request, actor: AdminUser, id: number): Promise<boolean> {
  assertCan(actor, "operations.write");
  const q = await getQuestion(actor, id);
  if (!q) return false;
  await deleteAttachmentsOf("research", id);
  await run("DELETE FROM research_questions WHERE id = ?", id);
  await recordActivity(request, actor, "deleted", "research", String(id), `Deleted research question ${q.code}.`);
  return true;
}

// ═════════════════════════════════════════════════════════════════════════════
// Overview and monitoring
// ═════════════════════════════════════════════════════════════════════════════

export type LegalOverview = {
  total: number;
  federal: number;
  texas: number;
  reviewed: number;
  reverifyDue: number;
  sourceChanged: number;
  pending: number;
  questionsOpen: number;
};

export async function legalOverview(actor: AdminUser): Promise<LegalOverview> {
  const list = await listAuthorities(actor);
  const questions = await listQuestions(actor);
  return {
    total: list.length,
    federal: list.filter((a) => a.jurisdiction === "federal").length,
    texas: list.filter((a) => a.jurisdiction === "texas").length,
    reviewed: list.filter((a) => a.attorneyStatus === "reviewed").length,
    reverifyDue: list.filter((a) => a.reverifyDue).length,
    sourceChanged: list.filter((a) => a.sourceChangedAt).length,
    pending: list.filter((a) => a.status === "pending" || a.status === "proposed").length,
    questionsOpen: questions.filter((q) => q.status === "open" || q.status === "needs_attorney").length,
  };
}

/** The visible words of a page, without markup, scripts or dates that change on every visit. */
export function normalizePageText(html: string): string {
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<!--[\s\S]*?-->/g, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&[a-z#0-9]+;/gi, " ")
    .replace(/\b\d{4}-\d{2}-\d{2}(T[\d:.]+Z?)?\b/g, " ")
    .replace(/\b\d{1,2}\/\d{1,2}\/\d{2,4}\b/g, " ")
    .replace(/\b\d{1,2}:\d{2}(:\d{2})?\s*(am|pm)?\b/gi, " ")
    .replace(/\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?\s+\d{1,2},?\s+\d{4}\b/gi, " ")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

async function sha256(textValue: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(textValue));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

/**
 * Re-reads official source pages (oldest check first, a few per run) and
 * records when a page's text changed, so the entry shows "source changed:
 * check it again". Runs from the daily schedule; free (no AI, no services).
 */
export async function monitorSources(limit = 20, fetcher: typeof fetch = fetch): Promise<{ checked: number; changed: number; failed: number }> {
  const rows = await all<{ id: number; official_url: string; source_hash: string }>(
    "SELECT id, official_url, source_hash FROM legal_authorities WHERE status NOT IN ('repealed','superseded') ORDER BY COALESCE(source_checked_at, '0000') LIMIT ?",
    limit,
  );
  let changed = 0;
  let failed = 0;
  for (const r of rows) {
    const now = nowIso();
    try {
      const res = await fetcher(r.official_url, {
        headers: { "User-Agent": "RetreatsCannaCo-SourceMonitor/1.0 (internal compliance check)", Accept: "text/html,application/xhtml+xml" },
        signal: AbortSignal.timeout(15_000),
        redirect: "follow",
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const hash = await sha256(normalizePageText((await res.text()).slice(0, 3_000_000)));
      if (r.source_hash && r.source_hash !== hash) {
        changed += 1;
        await run("UPDATE legal_authorities SET source_hash = ?, source_checked_at = ?, source_changed_at = ?, source_check_error = '' WHERE id = ?", hash, now, now, r.id);
        await recordActivity(new Request("https://internal/monitor"), { id: null, email: "system" }, "source changed", "authority", String(r.id), `The official source of ${authorityCode(r.id)} changed; check the entry again.`);
      } else {
        await run("UPDATE legal_authorities SET source_hash = ?, source_checked_at = ?, source_check_error = '' WHERE id = ?", hash, now, r.id);
      }
    } catch (error) {
      failed += 1;
      await run("UPDATE legal_authorities SET source_checked_at = ?, source_check_error = ? WHERE id = ?", now, String((error as Error).message ?? error).slice(0, 300), r.id);
    }
  }
  log("info", "legal source monitor", { checked: rows.length, changed, failed });
  return { checked: rows.length, changed, failed };
}

export { AUTHORITY_STATUS_LABELS };
