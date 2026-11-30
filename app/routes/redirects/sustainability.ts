import { redirect } from "react-router";

/** "/sustainability" was a page on the first version of the site. Its content now lives at "/cultivation#sustainability". */
export function loader() {
  return redirect("/cultivation#sustainability", 301);
}
