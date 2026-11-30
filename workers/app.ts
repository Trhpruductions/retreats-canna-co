// The server entry point. Every request to the site passes through here.

import { createRequestHandler } from "react-router";

import { crossSiteWriteRefusal, withSecurityHeaders } from "../app/lib/http.server";

const requestHandler = createRequestHandler(
  () => import("virtual:react-router/server-build"),
  import.meta.env.MODE,
);

export default {
  async fetch(request) {
    // Refuse form posts and other writes that did not start on this site.
    const refused = crossSiteWriteRefusal(request);
    if (refused) return withSecurityHeaders(request, refused);

    const response = await requestHandler(request);
    return withSecurityHeaders(request, response);
  },
} satisfies ExportedHandler<Env>;
