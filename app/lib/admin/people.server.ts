// Admin: the accounts that can sign in, and each person's own password.
//
// Guard rails that always hold:
//   • Only an owner can create, change or disable another owner.
//   • Nobody can change their own role or disable themselves.
//   • There is always at least one active owner.
//   • Changing a password, a role, or disabling an account signs that person
//     out everywhere.

import { type FormErrors, type SaveResult } from "~/lib/admin/forms";
import {
  accountProblems,
  assertCan,
  endAllSessions,
  recordActivity,
  ROLE_LABELS,
  ROLES,
  toAdminUser,
  type AdminUser,
  type Role,
} from "~/lib/auth.server";
import { all, first, nowIso, run } from "~/lib/db.server";
import { hashPassword, passwordProblem, verifyPassword } from "~/lib/security.server";

type UserRow = Parameters<typeof toAdminUser>[0];
const USER_COLUMNS = "id, email, name, role, disabled, created_at, last_login_at";

export async function listUsers(actor: AdminUser): Promise<AdminUser[]> {
  assertCan(actor, "users.manage");
  const rows = await all<UserRow>(`SELECT ${USER_COLUMNS} FROM users ORDER BY disabled, role = 'owner' DESC, name`);
  return rows.map(toAdminUser);
}

export async function getUserById(actor: AdminUser, id: number): Promise<AdminUser | null> {
  assertCan(actor, "users.manage");
  const row = await first<UserRow>(`SELECT ${USER_COLUMNS} FROM users WHERE id = ?`, id);
  return row ? toAdminUser(row) : null;
}

/** The roles this person is allowed to hand out. Only owners can make owners. */
export function assignableRoles(actor: AdminUser): Role[] {
  return ROLES.filter((role) => role !== "owner" || actor.role === "owner");
}

async function activeOwnerCount(excludingId?: number): Promise<number> {
  const row = await first<{ n: number }>(
    "SELECT COUNT(*) AS n FROM users WHERE role = 'owner' AND disabled = 0 AND id IS NOT ?",
    excludingId ?? null,
  );
  return row?.n ?? 0;
}

export type NewUserInput = { name: string; email: string; role: string; password: string };

export async function createUser(request: Request, actor: AdminUser, input: NewUserInput): Promise<SaveResult> {
  assertCan(actor, "users.manage");
  const errors: FormErrors = accountProblems(input);
  if (!assignableRoles(actor).includes(input.role as Role)) errors.role = "Choose a role you are allowed to assign.";
  const email = input.email.trim().toLowerCase();
  if (!errors.email && (await first<{ id: number }>("SELECT id FROM users WHERE email = ?", email))) {
    errors.email = "An account with this email address already exists.";
  }
  if (Object.keys(errors).length) return { ok: false, errors };

  const now = nowIso();
  const { id } = await run(
    "INSERT INTO users (email, name, role, password_hash, disabled, created_at, updated_at) VALUES (?, ?, ?, ?, 0, ?, ?)",
    email,
    input.name.trim(),
    input.role,
    await hashPassword(input.password),
    now,
    now,
  );
  await recordActivity(request, actor, "created", "user", String(id), `Added ${input.name.trim()} as ${ROLE_LABELS[input.role as Role]}.`);
  return { ok: true, id };
}

export type UserUpdateInput = { name: string; role: string; disabled: boolean; newPassword: string };

export async function updateUser(
  request: Request,
  actor: AdminUser,
  id: number,
  input: UserUpdateInput,
): Promise<SaveResult> {
  assertCan(actor, "users.manage");
  const target = await getUserById(actor, id);
  if (!target) return { ok: false, errors: { form: "This account no longer exists." } };

  const errors: FormErrors = {};
  const name = input.name.trim();
  if (name.length < 2 || name.length > 80) errors.name = "Enter a name between 2 and 80 characters.";
  if (!(ROLES as readonly string[]).includes(input.role)) errors.role = "Choose a role.";
  const role = input.role as Role;

  if (target.role === "owner" && actor.role !== "owner") {
    errors.form = "Only an owner can change an owner's account.";
  }
  if (role === "owner" && target.role !== "owner" && actor.role !== "owner") {
    errors.role = "Only an owner can make someone an owner.";
  }
  if (target.id === actor.id) {
    if (role !== target.role) errors.role = "You cannot change your own role. Ask another owner.";
    if (input.disabled) errors.disabled = "You cannot disable your own account.";
    if (input.newPassword) errors.newPassword = "Change your own password under Account, where your current password is checked.";
  }
  const losesOwner = target.role === "owner" && !target.disabled && (role !== "owner" || input.disabled);
  if (losesOwner && (await activeOwnerCount(target.id)) === 0) {
    errors.form = "There must always be at least one active owner.";
  }
  if (input.newPassword) {
    const weak = passwordProblem(input.newPassword, target.email);
    if (weak) errors.newPassword = weak;
  }
  if (Object.keys(errors).length) return { ok: false, errors };

  const now = nowIso();
  await run("UPDATE users SET name = ?, role = ?, disabled = ?, updated_at = ? WHERE id = ?", name, role, input.disabled ? 1 : 0, now, id);
  if (input.newPassword) {
    await run("UPDATE users SET password_hash = ?, updated_at = ? WHERE id = ?", await hashPassword(input.newPassword), now, id);
  }
  if (input.newPassword || role !== target.role || input.disabled !== target.disabled) await endAllSessions(id);

  const changes = [
    name !== target.name ? "name" : null,
    role !== target.role ? `role to ${ROLE_LABELS[role]}` : null,
    input.disabled !== target.disabled ? (input.disabled ? "disabled the account" : "re-enabled the account") : null,
    input.newPassword ? "set a new password" : null,
  ].filter(Boolean);
  await recordActivity(request, actor, "updated", "user", String(id), `Updated ${target.email}: ${changes.join(", ") || "no changes"}.`);
  return { ok: true, id };
}

/** Removes an account permanently. Disabling is usually the better choice: it keeps the history readable. */
export async function deleteUser(request: Request, actor: AdminUser, id: number): Promise<SaveResult> {
  assertCan(actor, "users.manage");
  const target = await getUserById(actor, id);
  if (!target) return { ok: false, errors: { form: "This account no longer exists." } };
  if (target.id === actor.id) return { ok: false, errors: { form: "You cannot delete your own account." } };
  if (target.role === "owner" && actor.role !== "owner") {
    return { ok: false, errors: { form: "Only an owner can delete an owner's account." } };
  }
  if (target.role === "owner" && !target.disabled && (await activeOwnerCount(target.id)) === 0) {
    return { ok: false, errors: { form: "There must always be at least one active owner." } };
  }
  await run("DELETE FROM users WHERE id = ?", id);
  await recordActivity(request, actor, "deleted", "user", String(id), `Deleted the account ${target.email}.`);
  return { ok: true, id };
}

/** A person changing their own password. Their current password is checked first. */
export async function changeOwnPassword(
  request: Request,
  actor: AdminUser,
  input: { current: string; next: string; confirm: string },
): Promise<SaveResult> {
  const errors: FormErrors = {};
  const row = await first<{ password_hash: string }>("SELECT password_hash FROM users WHERE id = ?", actor.id);
  if (!row || !(await verifyPassword(input.current, row.password_hash))) errors.current = "That is not your current password.";
  const weak = passwordProblem(input.next, actor.email);
  if (weak) errors.next = weak;
  else if (input.next === input.current) errors.next = "Choose a password different from your current one.";
  if (input.next !== input.confirm) errors.confirm = "The two new passwords do not match.";
  if (Object.keys(errors).length) return { ok: false, errors };

  await run("UPDATE users SET password_hash = ?, updated_at = ? WHERE id = ?", await hashPassword(input.next), nowIso(), actor.id);
  await recordActivity(request, actor, "updated", "user", String(actor.id), `${actor.name} changed their password.`);
  return { ok: true, id: actor.id };
}

export async function updateOwnName(request: Request, actor: AdminUser, nameInput: string): Promise<SaveResult> {
  const name = nameInput.trim();
  if (name.length < 2 || name.length > 80) return { ok: false, errors: { name: "Enter a name between 2 and 80 characters." } };
  await run("UPDATE users SET name = ?, updated_at = ? WHERE id = ?", name, nowIso(), actor.id);
  await recordActivity(request, actor, "updated", "user", String(actor.id), `${actor.email} changed their display name.`);
  return { ok: true, id: actor.id };
}
