import { redirect } from "react-router";

/** "/philosophy" was a page on the first version of the site. Its content now lives at "/about#values". */
export function loader() {
  return redirect("/about#values", 301);
}
