// /account/sign-out: POST only. A plain visit just goes to the account page.

import { redirect } from "react-router";

import type { Route } from "./+types/sign-out";
import { signOutMember } from "~/lib/members.server";

export async function loader() {
  return redirect("/account");
}

export async function action({ request }: Route.ActionArgs) {
  return redirect("/", { headers: { "Set-Cookie": await signOutMember(request) } });
}
