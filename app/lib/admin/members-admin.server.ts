// Admin: the public member accounts. Private personal data, so only roles with
// "members.manage" (owners and admins) see it, and every change is logged.

import { assertCan, recordActivity, type AdminUser } from "~/lib/auth.server";
import { all, first, nowIso, run } from "~/lib/db.server";
import { endAllMemberSessions } from "~/lib/members.server";
import { clearTwoStep } from "~/lib/twofactor.server";

export type MemberAdminRow = {
  id: number;
  email: string;
  name: string;
  verified: boolean;
  launchUpdates: boolean;
  disabled: boolean;
  createdAt: string;
  lastLoginAt: string | null;
  saved: number;
  twoStep: boolean;
};

export type MemberTotals = { total: number; verified: number; launchUpdates: number };

const PAGE = 50;

export async function listMembers(actor: AdminUser, query: string, page: number): Promise<{ rows: MemberAdminRow[]; totals: MemberTotals; pages: number }> {
  assertCan(actor, "members.manage");
  const q = query.trim().slice(0, 100);
  const where = q ? "WHERE m.email LIKE ? OR m.name LIKE ?" : "";
  const args = q ? [`%${q}%`, `%${q}%`] : [];
  const count = await first<{ n: number }>(`SELECT COUNT(*) n FROM members m ${where}`, ...args);
  const rows = await all<{
    id: number;
    email: string;
    name: string;
    email_verified_at: string | null;
    launch_updates: number;
    disabled: number;
    created_at: string;
    last_login_at: string | null;
    saved: number;
    totp_enabled: number;
  }>(
    `SELECT m.id, m.email, m.name, m.email_verified_at, m.launch_updates, m.disabled, m.created_at, m.last_login_at, m.totp_enabled,
            (SELECT COUNT(*) FROM member_saved_products s WHERE s.member_id = m.id) AS saved
     FROM members m ${where} ORDER BY m.created_at DESC LIMIT ? OFFSET ?`,
    ...args,
    PAGE,
    Math.max(0, page - 1) * PAGE,
  );
  const totals = await first<{ total: number; verified: number; launch: number }>(
    "SELECT COUNT(*) total, SUM(email_verified_at IS NOT NULL) verified, SUM(launch_updates = 1) launch FROM members",
  );
  return {
    rows: rows.map((r) => ({
      id: r.id,
      email: r.email,
      name: r.name,
      verified: Boolean(r.email_verified_at),
      launchUpdates: r.launch_updates === 1,
      disabled: r.disabled === 1,
      createdAt: r.created_at,
      lastLoginAt: r.last_login_at,
      saved: r.saved,
      twoStep: r.totp_enabled === 1,
    })),
    totals: { total: totals?.total ?? 0, verified: totals?.verified ?? 0, launchUpdates: totals?.launch ?? 0 },
    pages: Math.max(1, Math.ceil((count?.n ?? 0) / PAGE)),
  };
}

export async function setMemberDisabled(request: Request, actor: AdminUser, id: number, disabled: boolean): Promise<boolean> {
  assertCan(actor, "members.manage");
  const member = await first<{ email: string }>("SELECT email FROM members WHERE id = ?", id);
  if (!member) return false;
  await run("UPDATE members SET disabled = ?, updated_at = ? WHERE id = ?", disabled ? 1 : 0, nowIso(), id);
  if (disabled) await endAllMemberSessions(id);
  await recordActivity(request, actor, disabled ? "disabled" : "enabled", "member", String(id), `${disabled ? "Disabled" : "Re-enabled"} the member account ${member.email}.`);
  return true;
}

export async function deleteMemberByAdmin(request: Request, actor: AdminUser, id: number): Promise<boolean> {
  assertCan(actor, "members.manage");
  const member = await first<{ email: string }>("SELECT email FROM members WHERE id = ?", id);
  if (!member) return false;
  await run("DELETE FROM members WHERE id = ?", id);
  await recordActivity(request, actor, "deleted", "member", String(id), `Deleted the member account ${member.email}.`);
  return true;
}

/**
 * Lost phone: forgets the member's authenticator app and recovery codes and
 * signs them out everywhere. Their next sign-in (password) leads straight to
 * setting up Authy again. Only after checking it is really them.
 */
export async function resetMemberTwoStep(request: Request, actor: AdminUser, id: number): Promise<boolean> {
  assertCan(actor, "members.manage");
  const member = await first<{ email: string }>("SELECT email FROM members WHERE id = ?", id);
  if (!member) return false;
  await clearTwoStep(id, "member");
  await endAllMemberSessions(id);
  await recordActivity(request, actor, "two-step reset", "member", String(id), `Reset two-step sign-in for the member account ${member.email}.`);
  return true;
}
