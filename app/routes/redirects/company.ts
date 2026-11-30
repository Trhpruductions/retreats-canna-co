import { redirect } from "react-router";

/** "/company" was a page on the first version of the site. Its content now lives at "/about#roadmap". */
export function loader() {
  return redirect("/about#roadmap", 301);
}
