// The server entry point. Every request to the site passes through here.

import { createRequestHandler } from "react-router";

import { crossSiteWriteRefusal, withSecurityHeaders } from "../app/lib/http.server";

const requestHandler = createRequestHandler(
  () => import("virtual:react-router/server-build"),
  import.meta.env.MODE,
);

const PRIMARY_HOST = "retreatscannaco.com";
const REDIRECT_HOSTS = new Set([
  "www.retreatscannaco.com",
  "retreatscannaco.online",
  "www.retreatscannaco.online",
]);

export default {
  async fetch(request) {
    // One address for everyone: every other name the company owns (www., the
    // .online domain) is sent permanently to retreatscannaco.com, keeping the path.
    const url = new URL(request.url);
    const insecure = url.protocol === "http:" && url.hostname === PRIMARY_HOST;
    if (REDIRECT_HOSTS.has(url.hostname) || insecure) {
      url.protocol = "https:";
      url.hostname = PRIMARY_HOST;
      url.port = "";
      return Response.redirect(url.toString(), 301);
    }

    // Refuse form posts and other writes that did not start on this site.
    const refused = crossSiteWriteRefusal(request);
    if (refused) return withSecurityHeaders(request, refused);

    const response = await requestHandler(request);
    return withSecurityHeaders(request, response);
  },
} satisfies ExportedHandler<Env>;
