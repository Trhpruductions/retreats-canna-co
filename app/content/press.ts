// The Press page's editable text. Edited in Admin → Page text → Press page.
// The emblem files, brand colours and logo rules stay in the page's code.

import { defineContent, longText, text } from "~/lib/content";
import { SITE } from "~/lib/site";

export const pressContent = defineContent("press", "Press page", {
  heroTitle: text("Page title", "Press *kit.*", { group: "Header", help: "*Asterisks* mark the sprayed word." }),
  heroLede: longText("Text under the title", "Approved words, true facts and the official emblem files. Missing something? Ask us.", { group: "Header" }),
  copyTitle: text("Headline", "Describe us in our own words.", { group: "Approved descriptions" }),
  copyNote: text("Note under the headline", "Use either as written. If you shorten one, keep the words “in development”.", { group: "Approved descriptions" }),
  shortCopy: longText(
    "Short description",
    `${SITE.name} is a hemp and cannabis brand in development, part of the Retreats family. It is planning ${SITE.plannedProducts} products and building industry connections.`,
    { group: "Approved descriptions", help: "Journalists copy this word for word. Keep “in development”." },
  ),
  longCopy: longText(
    "Long description",
    `${SITE.name} is a hemp and cannabis brand in development and part of the Retreats family, a community built around gaming, streaming, entertainment and lifestyle. The company is planning ${SITE.plannedProducts} products with a wellness-focused direction. Its final operating location and production plans are under evaluation while it monitors pending Texas legislation, and nothing is for sale. It is inviting conversations with manufacturers, suppliers and laboratories, alongside its community, Retreats Fam and Tree Fam.`,
    { group: "Approved descriptions" },
  ),
  inquiryTitle: text("Headline", "Writing about us?", { group: "Media inquiries" }),
  inquiryText: longText("Text", "Media inquiries go through our contact form. Tell us who you write for and what you need.", { group: "Media inquiries" }),
});
