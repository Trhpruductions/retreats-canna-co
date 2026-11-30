// /admin/logout: ends the session. Only accepts a form post, so a link or
// image on another site cannot sign anyone out.

import { redirect } from "react-router";

import type { Route } from "./+types/logout";
import { getUser, recordActivity, signOut } from "~/lib/auth.server";

export async function action({ request }: Route.ActionArgs) {
  const user = await getUser(request);
  if (user) await recordActivity(request, user, "signed out", "user", String(user.id), `${user.name} signed out.`);
  return redirect("/admin/login", { headers: { "Set-Cookie": await signOut(request) } });
}

export function loader() {
  return redirect("/admin");
}
