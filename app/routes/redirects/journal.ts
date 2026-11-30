import { redirect } from "react-router";

/** "/journal" was a page on the first version of the site. Its content now lives at "/news". */
export function loader() {
  return redirect("/news", 301);
}
