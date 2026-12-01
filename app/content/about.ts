// The About page's editable text. Edited in Admin → Website content → About page.
//
// Only the page title takes *asterisks* (its emphasised words take the brand
// gradient). Section headlines are set solid white on purpose. Paragraph boxes start a new paragraph at each blank line.
// The values and the roadmap stages are part of the page's code, not this list.

import { defineContent, longText, text } from "~/lib/content";

export const aboutContent = defineContent("about", "About page", {
  heroTitle: text("Page title", "A company with *a reason to grow.*", { group: "Header" }),
  heroLede: longText(
    "Text under the title",
    "A hemp and cannabis brand in development, from the Retreats family.",
    { group: "Header" },
  ),

  whoTitle: text("Headline", "Early, and honest about it.", { group: "Who we are" }),
  whoBody: longText(
    "Paragraphs",
    "Retreats Canna Co. is a hemp and cannabis brand in development, shaped around community, wellness, creativity and a long-term vision.\n\nToday it is an identity, a plan and 51 planned products. No facilities, no licenses, nothing for sale.",
    { group: "Who we are" },
  ),

  whyTitle: text("Headline", "Roots before branches.", { group: "Why we are building it" }),
  whyBody: longText(
    "Paragraphs",
    "Retreats is a community first. Retreats Canna Co. brings that same sense of belonging to the hemp and cannabis industry.\n\nThe choices made early shape everything after. So the research, planning and systems come first.",
    { group: "Why we are building it" },
  ),
  whyPull: text("Pull line", "Not built overnight. Built to mean something.", {
    group: "Why we are building it",
    help: "The large line in the coloured tile.",
  }),

  missionStatement: longText(
    "Mission statement",
    "Build a trusted brand and community through responsible business, thoughtful design and compliance-first operations.",
    { group: "Our mission", help: "Shown very large. Keep it to one sentence." },
  ),
  missionBody: longText(
    "Paragraphs",
    "That is the standard for every decision. Where we cannot meet it yet, we wait.",
    { group: "Our mission" },
  ),

  valuesTitle: text("Headline", "What we will not trade.", { group: "Our values" }),
  valuesLede: longText(
    "Text under the headline",
    "The standards behind every decision, every relationship and every stage.",
    { group: "Our values" },
  ),

  visionTitle: text("Headline", "Where this is meant to lead.", { group: "Our vision" }),
  visionBody: longText(
    "Paragraphs",
    "A brand that earns its place: products developed with care, a business run responsibly, and a community that grows with it.\n\nNone of the 51 is final, and none will be offered until the company is properly authorized to offer it.",
    { group: "Our vision" },
  ),

  roadmapTitle: text("Headline", "Patience now. Purpose always.", { group: "Roadmap" }),
  roadmapLede: longText(
    "Text under the headline",
    "The path we intend to take. Every stage is still ahead, none has a date, and the stages may change.",
    { group: "Roadmap" },
  ),

  retreatsTitle: text("Headline", "Part of the Retreats family.", { group: "Our connection to Retreats" }),
  retreatsBody: longText(
    "Paragraphs",
    "Retreats is the community brand: gaming, streaming, lifestyle and creativity. Retreats Canna Co. is its sister brand in the hemp and cannabis industry. Same name, same community, different work.",
    { group: "Our connection to Retreats" },
  ),
});
