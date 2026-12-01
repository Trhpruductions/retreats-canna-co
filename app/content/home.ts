// The homepage's editable text. Edited in Admin → Website content → Homepage.
//
// Headlines may use *asterisks* around a phrase to give it the brand's spray
// gradient. Use that sparingly: by design only the hero's second line and the
// large motto carry it, every other heading is solid white. Paragraph fields
// use a blank line to start a new paragraph. Keep it short.

import { defineContent, longText, text } from "~/lib/content";

export const homeContent = defineContent("home", "Homepage", {
  // ── Hero ──
  heroLine1: text("Headline, first line", "Find your retreat.", { group: "Hero" }),
  heroLine2: text("Headline, second line (colour)", "One vision. One growing family.", { group: "Hero" }),
  heroLede: longText(
    "Text under the headline",
    "A hemp and cannabis brand in development, from the Retreats family.",
    { group: "Hero" },
  ),

  // ── Who we are ──
  welcomeTitle: text("Headline", "A hemp and cannabis brand, built with patience.", { group: "Who we are" }),
  welcomeLede: longText(
    "Introduction",
    "Retreats Canna Co. is the hemp and cannabis company of the Retreats family. We are early, we say so, and we are building deliberately.",
    { group: "Who we are" },
  ),
  welcomeBody: longText(
    "Paragraphs",
    "Retreats is built around gaming, streaming and community. We grow from the same roots, with our own focus: product development and wellness-focused offerings.",
    { group: "Who we are" },
  ),

  // ── Vision ──
  visionTitle: text("Headline", "A name people recognise and trust.", { group: "Our Vision" }),
  visionLede: longText(
    "Introduction",
    "That is the long-term goal. It is slow to earn, and we would rather take the time than skip it.",
    { group: "Our Vision" },
  ),
  visionBody: longText("Line above the four pillars", "Every plan is measured against four things.", {
    group: "Our Vision",
  }),
  visionPillar1Title: text("First pillar, name", "Community", { group: "Our Vision" }),
  visionPillar1Text: longText("First pillar, text", "The brand grows with Retreats Fam and Tree Fam, not apart from them.", {
    group: "Our Vision",
  }),
  visionPillar2Title: text("Second pillar, name", "Wellness-focused", { group: "Our Vision" }),
  visionPillar2Text: longText("Second pillar, text", "The focus of the lineup we are planning, described plainly, with no claims.", {
    group: "Our Vision",
  }),
  visionPillar3Title: text("Third pillar, name", "Product development", { group: "Our Vision" }),
  visionPillar3Text: longText("Third pillar, text", "Each of the 42 planned products goes through research and development first.", {
    group: "Our Vision",
  }),
  visionPillar4Title: text("Fourth pillar, name", "Industry partnerships", { group: "Our Vision" }),
  visionPillar4Text: longText(
    "Fourth pillar, text",
    "The manufacturers, suppliers and labs this work depends on. We want to hear from them now.",
    { group: "Our Vision" },
  ),
  visionMotto: text("Large statement line", "Patience now. *Purpose always.*", {
    group: "Our Vision",
    help: "Shown very large on its own. The phrase inside *asterisks* takes the colour gradient.",
  }),

  // ── 42 planned products ──
  productsTitle: text("Headline", "One plot for every planned product.", { group: "42 Planned Products" }),
  productsLede: longText(
    "Introduction",
    "A plot lights up when its product is ready to be shown. Until then it stays a number, because the details are not final.",
    { group: "42 Planned Products" },
  ),

  // ── Development ──
  developmentTitle: text("Headline", "The same path for every product.", { group: "Product Development" }),
  developmentLede: longText("Introduction", "Every planned product follows the same path, in the same order.", {
    group: "Product Development",
  }),
  developmentBody: longText(
    "Paragraphs",
    "The catalog shows where each product stands, using these five stages.",
    { group: "Product Development" },
  ),
  developmentRule: text(
    "The rule, in one sentence",
    "Nothing is shown as available until every requirement has been met.",
    { group: "Product Development" },
  ),

  // ── Cultivation ──
  cultivationTitle: text("Headline", "Where we grow is still open.", { group: "Cultivation & Production" }),
  cultivationLede: longText(
    "Introduction",
    "We intend to cultivate, produce and manufacture our own lineup. Where and how is under evaluation.",
    { group: "Cultivation & Production" },
  ),
  cultivationBody: longText(
    "Paragraphs",
    "We are monitoring pending Texas legislation and will not commit to a site or a method before we know what we are building toward.",
    { group: "Cultivation & Production" },
  ),

  // ── Partnerships ──
  partnershipsTitle: text("Headline", "Work in this industry? Let's talk.", {
    group: "Industry Partnerships",
  }),
  partnershipsLede: longText(
    "Introduction",
    "We want to build our network before we need it. Tell us what you do.",
    { group: "Industry Partnerships" },
  ),
  partnershipsNote: longText(
    "Small print under the buttons",
    "An inquiry starts a conversation. It is not an agreement.",
    { group: "Industry Partnerships" },
  ),

  // ── Community ──
  communityTitle: text("Headline", "A brand that grows with its people.", { group: "Community" }),
  communityLede: longText(
    "Introduction",
    "Retreats Fam gathers around gaming, streaming and lifestyle. Tree Fam gathers around what we are building here.",
    { group: "Community" },
  ),
  communityBody: longText(
    "Paragraphs",
    "Two names, one community. If you know Retreats, you already know us.",
    { group: "Community" },
  ),

  // ── Updates ──
  updatesTitle: text("Headline", "Latest updates.", { group: "Latest Updates" }),
  updatesLede: longText("Introduction", "Progress and announcements, published here first.", {
    group: "Latest Updates",
  }),
  updatesEmpty: longText(
    "Shown when no update has been published",
    "Nothing has been published yet. When there is news, it will appear here first.",
    { group: "Latest Updates" },
  ),

  // ── Get involved ──
  involvedTitle: text("Headline", "Get involved.", { group: "Get Involved" }),
  involvedLede: longText("Introduction", "Connect, collaborate or follow along.", { group: "Get Involved" }),
  involvedPartnerText: longText(
    "Partner with us, text",
    "Manufacturers, suppliers, labs and industry pros.",
    { group: "Get Involved" },
  ),
  involvedCommunityText: longText("Join the community, text", "Retreats Fam and Tree Fam are already here.", {
    group: "Get Involved",
  }),
  involvedUpdatesText: longText("Follow updates, text", "Every announcement, as it happens.", {
    group: "Get Involved",
  }),
  launchTitle: text("Launch list, headline", "Hear it first.", {
    group: "Get Involved",
    help: "Heading of the launch-list signup.",
  }),
  launchText: longText(
    "Launch list, text",
    "Pick the topics you care about. We will write only about those.",
    { group: "Get Involved" },
  ),
  involvedRoutesLabel: text("Line above the three routes", "Or pick a route", { group: "Get Involved" }),
  closingTitle: text("Closing panel, headline", "One vision. One growing family.", { group: "Get Involved" }),
  closingText: longText(
    "Closing panel, text",
    "Make things, grow things, test things, or just believe in where this is going. There is a place for you.",
    { group: "Get Involved" },
  ),
});

export type HomeContent = Record<keyof typeof homeContent.fields, string>;
