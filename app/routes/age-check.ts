import { redirect } from "react-router";

import type { Route } from "./+types/age-check";
import { ageCookie, safeReturnPath } from "~/lib/http.server";

/**
 * Receives the answer from the age check. "Yes" is remembered for 30 days and
 * the visitor goes back to the page they asked for; anything else goes to the
 * page that explains the site is for adults.
 */
export async function action({ request }: Route.ActionArgs) {
  const form = await request.formData();
  if (form.get("answer") !== "yes") return redirect("/age-restricted");
  return redirect(safeReturnPath(form.get("returnTo")), {
    headers: { "Set-Cookie": ageCookie(request) },
  });
}

export function loader() {
  return redirect("/");
}
