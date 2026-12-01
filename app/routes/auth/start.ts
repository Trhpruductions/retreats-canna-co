// /auth/<provider>/start?for=member|team|link-user|link-member&next=/…
// Sends the browser to Discord or Google with a fresh, signed state cookie.
// A plain link (not a form), so the browser may follow the redirect to the
// provider (the page's form-action rule only allows this site).

import { redirect } from "react-router";

import type { Route } from "./+types/start";
import { getUser } from "~/lib/auth.server";
import { getMember } from "~/lib/members.server";
import { clearLinkGrant, hasLinkGrant, isProvider, startOAuth, type OAuthMode } from "~/lib/oauth.server";

export async function loader({ request, params }: Route.LoaderArgs) {
  const url = new URL(request.url);
  const provider = params.provider;
  const mode = url.searchParams.get("for") as OAuthMode | null;
  const back = mode === "team" || mode === "link-user" ? "/admin/login" : "/account/sign-in";
  if (!isProvider(provider) || !mode || !["member", "team", "link-user", "link-member"].includes(mode)) throw redirect(`${back}?oauth=unavailable`);
  // Linking needs the account to be signed in already.
  let accountId = 0;
  if (mode === "link-user") {
    const user = await getUser(request);
    if (!user) throw redirect("/admin/login");
    // Only straight after the password was confirmed on My account.
    if (!(await hasLinkGrant(request, user.id, provider))) throw redirect("/admin/account?oauth=reauth#sign-in-with");
    accountId = user.id;
  }
  if (mode === "link-member") {
    const member = await getMember(request);
    if (!member) throw redirect("/account/sign-in");
    accountId = member.id;
  }
  const started = await startOAuth(request, provider, mode, url.searchParams.get("next") ?? "", accountId);
  if (!started) throw redirect(`${back}?oauth=unavailable`);
  const headers = new Headers({ "Cache-Control": "no-store" });
  headers.append("Set-Cookie", started.cookie);
  if (mode === "link-user") headers.append("Set-Cookie", clearLinkGrant(request));
  return redirect(started.url, { headers });
}
