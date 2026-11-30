// The About page's editable text. Edited in Admin → Website content → About page.
//
// Headlines use *asterisks* around the words to emphasise. Paragraph boxes
// start a new paragraph at each blank line. The list of values and the
// roadmap stages are part of the page's code, not this list.

import { defineContent, longText, text } from "~/lib/content";

export const aboutContent = defineContent("about", "About page", {
  heroTitle: text("Page title", "A company with *a reason to grow.*", { group: "Header" }),
  heroLede: longText(
    "Text under the title",
    "Retreats Canna Co. is a hemp and cannabis brand in development, part of the wider Retreats family and built around community, wellness, creativity and a long-term vision.",
    { group: "Header" },
  ),

  whoTitle: text("Headline", "A brand in development, *and honest about it.*", { group: "Who we are" }),
  whoBody: longText(
    "Paragraphs",
    "Retreats Canna Co. is a hemp and cannabis brand in development. It belongs to the wider Retreats family, and it is being shaped around community, wellness, creativity and a long-term vision.\n\nToday the company is an identity, a plan and 42 planned products that are still being worked out. We do not operate facilities, we hold no licenses, and nothing is for sale. We would rather say that plainly than let anyone assume otherwise.",
    { group: "Who we are" },
  ),

  whyTitle: text("Headline", "Building the roots *before the branches.*", { group: "Why we are building it" }),
  whyBody: longText(
    "Paragraphs",
    "Retreats is a community first. Retreats Canna Co. exists to bring that same sense of belonging to the hemp and cannabis industry, as a brand people can trust and feel part of.\n\nThe early work matters. The choices made before a company becomes visible shape everything that follows. So we are doing that work first: research, planning, identity, and the systems that make a business worth building.",
    { group: "Why we are building it" },
  ),
  whyPull: text("Pull line", "Not built overnight. *Built to mean something.*", {
    group: "Why we are building it",
    help: "The large line beside the paragraphs.",
  }),

  missionStatement: longText(
    "Mission statement",
    "To build a trusted, professional brand and community through responsible business practices, consistent service, thoughtful design and compliance-first operations.",
    { group: "Our mission", help: "Shown large. Keep it to one sentence." },
  ),
  missionBody: longText(
    "Paragraphs",
    "That is the standard for every decision we make, from how this website is worded to who we choose to work with. Where we cannot meet it yet, we wait.",
    { group: "Our mission" },
  ),

  valuesTitle: text("Headline", "Our principles *are not decoration.*", { group: "Our values" }),
  valuesLede: longText(
    "Text under the headline",
    "They are the standards we want to bring to every decision, every relationship and every stage of the journey.",
    { group: "Our values" },
  ),

  visionTitle: text("Headline", "Where this is *meant to lead.*", { group: "Our vision" }),
  visionBody: longText(
    "Paragraphs",
    "The vision is a brand that earns its place: products developed with care, a business run responsibly, and a community that grows with it.\n\n42 products are planned. None is final, and none will be offered until the company is properly authorized to offer it. Until then, the work is to prepare well and to be straight with everyone watching.",
    { group: "Our vision" },
  ),

  roadmapTitle: text("Headline", "Patience now. *Purpose always.*", { group: "Roadmap" }),
  roadmapLede: longText(
    "Text under the headline",
    "This is the path we intend to take. Every stage is still ahead of us. None is complete and none has a date. The stages may change as requirements are confirmed.",
    { group: "Roadmap" },
  ),

  retreatsTitle: text("Headline", "Part of *the Retreats family.*", { group: "Our connection to Retreats" }),
  retreatsBody: longText(
    "Paragraphs",
    "Retreats is the parent community brand: gaming, streaming, entertainment, lifestyle, creativity and collaboration. Retreats Canna Co. is its sister brand, focused on the hemp and cannabis industry.\n\nThe two share a name, a community and a way of treating people. They do different work, and each has its own home online.",
    { group: "Our connection to Retreats" },
  ),
});
