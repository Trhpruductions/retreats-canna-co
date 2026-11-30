import type { Config } from "@react-router/dev/config";

export default {
  // Every page is rendered on the server, so each one has its own title,
  // description and share card, and the admin area can check sign-in before
  // anything is sent to the browser.
  ssr: true,
} satisfies Config;
