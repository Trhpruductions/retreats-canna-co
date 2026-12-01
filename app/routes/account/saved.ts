// /account/saved: POST to save or un-save a published product. Signed-out
// visitors are sent to sign in and come back to the product afterwards.

import { redirect } from "react-router";

import type { Route } from "./+types/saved";
import { safeReturnPath } from "~/lib/http.server";
import { getMember, setSaved } from "~/lib/members.server";

export async function loader() {
  return redirect("/account");
}

export async function action({ request }: Route.ActionArgs) {
  const form = await request.formData();
  const slug = String(form.get("slug") ?? "");
  const back = safeReturnPath(form.get("back"), `/products/${encodeURIComponent(slug)}`);
  const member = await getMember(request);
  if (!member) return redirect(`/account/sign-in?next=${encodeURIComponent(back)}`);
  if (!member.twoStepEnabled) return redirect("/account/two-step");
  await setSaved(member, slug, form.get("saved") === "1");
  return redirect(back);
}
