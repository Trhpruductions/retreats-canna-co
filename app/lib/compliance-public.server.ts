// Public numbers for /compliance (Specialization Phase 7). Counts only, read
// live from the same records the team works in, so the page can never claim
// more than the records show. No names, notes, documents or legal conclusions.

import { first } from "~/lib/db.server";

export type CompliancePublic = {
  productsPlanned: number;
  productsCleared: number;
  authorities: number;
  jurisdictions: number;
  attorneyReviewed: number;
  lastVerifiedOn: string | null;
  needsReverify: number;
};

export async function getCompliancePublic(): Promise<CompliancePublic> {
  const [p, a] = await Promise.all([
    first<{ total: number; cleared: number }>("SELECT COUNT(*) AS total, COALESCE(SUM(compliance_cleared = 1), 0) AS cleared FROM products"),
    first<{ total: number; jurisdictions: number; reviewed: number; last: string | null; stale: number }>(
      `SELECT COUNT(*) AS total,
              COUNT(DISTINCT jurisdiction) AS jurisdictions,
              COALESCE(SUM(attorney_status = 'reviewed'), 0) AS reviewed,
              MAX(last_verified_on) AS last,
              COALESCE(SUM(source_changed_at IS NOT NULL AND (last_verified_on IS NULL OR substr(source_changed_at, 1, 10) >= last_verified_on)), 0) AS stale
       FROM legal_authorities WHERE status IN ('current', 'pending', 'proposed')`,
    ),
  ]);
  return {
    productsPlanned: p?.total ?? 0,
    productsCleared: p?.cleared ?? 0,
    authorities: a?.total ?? 0,
    jurisdictions: a?.jurisdictions ?? 0,
    attorneyReviewed: a?.reviewed ?? 0,
    lastVerifiedOn: a?.last ?? null,
    needsReverify: a?.stale ?? 0,
  };
}
