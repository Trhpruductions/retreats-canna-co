// Company information used across the site (footer, contact page, share cards).
// Edited in Admin → Website content → Company information.

import { defineContent, longText, text } from "~/lib/content";

export const companyContent = defineContent("company", "Company information", {
  tagline: text("Brand line", "42 planned products. One vision. One growing family."),
  shortDescription: longText(
    "Short description",
    "Retreats Canna Co. is a hemp and cannabis brand in development, built around community, wellness, creativity and a growing vision.",
    { help: "Used where the company is introduced in one or two sentences." },
  ),
  location: text("Location line", "Texas roots. Operating location under evaluation."),
});
