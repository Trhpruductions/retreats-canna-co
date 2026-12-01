// The Partnerships page's editable text. Edited in Admin → Page text →
// Partnerships page. The partner types, steps and forms stay in code.

import { defineContent, longText, text } from "~/lib/content";
import { SITE } from "~/lib/site";

export const partnershipsContent = defineContent("partnerships", "Partnerships page", {
  heroTitle: text("Page title", "Built with the *right people.*", { group: "Header", help: "*Asterisks* mark the highlighted words." }),
  heroLede: longText(
    "Text under the title",
    `${SITE.plannedProducts} planned products, and the businesses that could one day help make them real. Tell us what you do.`,
    { group: "Header" },
  ),
  heroNote: text("Small print under the buttons", "Nothing here is an agreement or a commitment by either side.", { group: "Header" }),
  whoTitle: text("Headline", "Who we want to meet.", { group: "Who we want to meet" }),
  whoText: longText("Text", "We are not buying, selling or contracting today. We are learning who does this work well.", { group: "Who we want to meet" }),
  inquiryTitle: text("Headline", "Tell us *what you do.*", { group: "Inquiry forms" }),
  inquiryText: longText("Text", "Pick the form closest to your business. If none fits, use General.", { group: "Inquiry forms" }),
});
