// /auth/<provider>/callback: where Discord or Google sends the browser back.
// Confirms the attempt, then signs in, links, or starts a new member account,
// depending on what the attempt was for.


import type { Route } from "./+types/callback";
import { completeSignIn, getUser, recordActivity, userForSignIn } from "~/lib/auth.server";
import { removeUnconfirmedMember, getMember, markEmailVerified, memberIdByVerifiedEmail, signInMemberById } from "~/lib/members.server";
import {
  findLinked,
  finishOAuth,
  isProvider,
  linkIdentity,
  pendingSignupCookie,
  PROVIDER_LABELS,
  type OAuthErrorCode,
} from "~/lib/oauth.server";
import { hasSecondStepAfter, startChallenge } from "~/lib/twofactor.server";

const escapeAttr = (s: string) => s.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/**
 * Moves the browser on with a tiny page on this site instead of a redirect.
 * The arrival from Discord or Google is a cross-site navigation, and browsers
 * would hold back this site's SameSite=Strict cookies (the session and the
 * sign-in challenge) for the whole redirect chain. A page that moves on by
 * itself starts a fresh, same-site navigation, so those cookies are sent.
 * Targets are always paths on this site.
 */
function go(to: string, ...cookies: string[]) {
  const target = to.startsWith("/") && !to.startsWith("//") ? to : "/";
  const headers = new Headers({
    "Content-Type": "text/html; charset=utf-8",
    "Cache-Control": "no-store",
    "Referrer-Policy": "no-referrer",
  });
  for (const c of cookies) headers.append("Set-Cookie", c);
  const href = escapeAttr(target);
  const body = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="robots" content="noindex"><meta http-equiv="refresh" content="0;url=${href}"><title>Signing in…</title></head><body><p>Signing in… <a href="${href}">Continue</a></p></body></html>`;
  return new Response(body, { status: 200, headers });
}

export async function loader({ request, params }: Route.LoaderArgs) {
  const provider = params.provider;
  if (!isProvider(provider)) return go("/account/sign-in?oauth=unavailable");
  const result = await finishOAuth(request, provider);
  const fail = (base: string, code: OAuthErrorCode) => go(`${base}?oauth=${code}`, result.clearCookie);

  if (!result.ok) {
    const base = result.mode === "team" || result.mode === "link-user" ? (result.mode === "link-user" ? "/admin/account" : "/admin/login") : result.mode === "link-member" ? "/account" : "/account/sign-in";
    return fail(base, result.reason.includes("expired") || result.reason.includes("confirmed") ? "expired" : "failed");
  }
  const { profile, mode, next, accountId } = result;
  const label = PROVIDER_LABELS[provider];

  // ── Team: only accounts someone linked themselves; two-step still applies ──
  if (mode === "team") {
    const userId = await findLinked(provider, profile.subject, "user");
    if (!userId) return fail("/admin/login", "unlinked");
    const user = await userForSignIn(userId);
    if (!user) return fail("/admin/login", "disabled");
    if (user.twoStepEnabled) {
      // The second step must not come through the same outside account.
      if (!(await hasSecondStepAfter(user.id, provider))) return fail("/admin/login", "password");
      const challenge = await startChallenge(request, user.id, next.startsWith("/admin") ? next : "/admin", provider);
      return go("/admin/login/code", result.clearCookie, challenge);
    }
    const { cookie } = await completeSignIn(request, user, provider);
    return go(next.startsWith("/admin") ? next : "/admin", result.clearCookie, cookie);
  }

  if (mode === "link-user") {
    const user = await getUser(request);
    if (!user) return go("/admin/login", result.clearCookie);
    // Only the account that confirmed its password and started this link.
    if (user.id !== accountId) return fail("/admin/account", "expired");
    const linked = await linkIdentity(profile, "user", user.id);
    if (!linked.ok) return fail("/admin/account", linked.message.startsWith("Unlink") ? "replace" : "taken");
    await recordActivity(request, user, "linked", "user", String(user.id), `${user.name} linked a ${label} account for signing in.`);
    return go(`/admin/account?linked=${provider}#sign-in-with`, result.clearCookie);
  }

  if (mode === "link-member") {
    const member = await getMember(request);
    if (!member) return go("/account/sign-in", result.clearCookie);
    if (member.id !== accountId) return fail("/account", "expired");
    const linked = await linkIdentity(profile, "member", member.id);
    if (!linked.ok) return fail("/account", linked.message.startsWith("Unlink") ? "replace" : "taken");
    return go(`/account?linked=${provider}`, result.clearCookie);
  }

  // ── Member: linked account, or same verified email, or a new account ──
  const destination = next.startsWith("/admin") ? "/account" : next;
  const linkedMember = await findLinked(provider, profile.subject, "member");
  if (linkedMember) {
    const cookie = await signInMemberById(request, linkedMember);
    return cookie ? go(destination, result.clearCookie, cookie) : fail("/account/sign-in", "disabled");
  }
  if (!profile.emailVerified || !profile.email) return fail("/account/sign-in", "unverified");
  // Only a CONFIRMED account with this email is joined. An unconfirmed one
  // (which anyone could have started with this address) is removed, and the
  // person goes through the 21+ and Terms step as a new member.
  const byEmail = await memberIdByVerifiedEmail(profile.email);
  if (!byEmail) await removeUnconfirmedMember(profile.email);
  if (byEmail) {
    const linked = await linkIdentity(profile, "member", byEmail);
    if (!linked.ok) return fail("/account/sign-in", linked.message.startsWith("Unlink") ? "replace" : "taken");
    // The provider has confirmed this address belongs to them.
    await markEmailVerified(byEmail);
    const cookie = await signInMemberById(request, byEmail);
    return cookie ? go(destination, result.clearCookie, cookie) : fail("/account/sign-in", "disabled");
  }
  return go("/account/complete", result.clearCookie, await pendingSignupCookie(request, profile));
}
