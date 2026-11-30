// The homepage's editable text. Edited in Admin → Website content → Homepage.
//
// Headlines use *asterisks* around the phrase that turns gold. Paragraph
// fields use a blank line to start a new paragraph.

import { defineContent, longText, text } from "~/lib/content";

export const homeContent = defineContent("home", "Homepage", {
  // ── Hero ──
  heroLine1: text("Headline, first line", "Find your retreat.", { group: "Hero" }),
  heroLine2: text("Headline, second line (gold)", "Discover your vision.", { group: "Hero" }),
  heroLede: longText(
    "Text under the headline",
    "Built around community, wellness, creativity, and a growing vision. Welcome to Retreats Canna Co.",
    { group: "Hero" },
  ),

  // ── 01 Welcome ──
  welcomeTitle: text("Headline", "A hemp and cannabis brand, *built with patience.*", { group: "Welcome" }),
  welcomeLede: longText(
    "Introduction",
    "Retreats Canna Co. is the hemp and cannabis company of the Retreats family. We are building it to bring the sense of belonging Retreats is known for into an industry that needs brands people can trust. We are in development, and we are building deliberately.",
    { group: "Welcome" },
  ),
  welcomeBody: longText(
    "Paragraphs",
    "Retreats is a community built around gaming, streaming, creativity and lifestyle. Retreats Canna Co. grows from the same roots, with its own focus: the hemp and cannabis industry, product development and wellness-focused offerings.\n\nWe are early, and we say so. There are 42 products on our plan, a vision we can describe plainly, and a family that is already here. This site is where the company takes shape in the open.",
    { group: "Welcome" },
  ),

  // ── 02 Vision ──
  visionTitle: text("Headline", "A name people *recognise and trust.*", { group: "Our Vision" }),
  visionLede: longText(
    "Introduction",
    "The long-term direction is simple to say and slow to earn: a recognised, trusted hemp and cannabis brand.",
    { group: "Our Vision" },
  ),
  visionBody: longText(
    "Paragraphs",
    "We want Retreats Canna Co. to be a brand that people in the industry and people in our community both know and trust. That takes time, and we would rather take it than skip it.\n\nEverything we plan is measured against four things.",
    { group: "Our Vision" },
  ),
  visionPillar1Title: text("First pillar, name", "Community", { group: "Our Vision" }),
  visionPillar1Text: longText("First pillar, text", "The brand grows with Retreats Fam and Tree Fam, not apart from them.", {
    group: "Our Vision",
  }),
  visionPillar2Title: text("Second pillar, name", "Wellness-focused offerings", { group: "Our Vision" }),
  visionPillar2Text: longText(
    "Second pillar, text",
    "The focus of the lineup we are planning. We describe it plainly and make no claims about it.",
    { group: "Our Vision" },
  ),
  visionPillar3Title: text("Third pillar, name", "Product development", { group: "Our Vision" }),
  visionPillar3Text: longText(
    "Third pillar, text",
    "42 planned products, each taken through research and development before it is shown in full.",
    { group: "Our Vision" },
  ),
  visionPillar4Title: text("Fourth pillar, name", "Industry partnerships", { group: "Our Vision" }),
  visionPillar4Text: longText(
    "Fourth pillar, text",
    "Working relationships with the manufacturers, suppliers and laboratories this work will depend on. We would like to hear from them now.",
    { group: "Our Vision" },
  ),
  visionMotto: text("Large closing line", "Patience now. *Purpose always.*", {
    group: "Our Vision",
    help: "The phrase inside *asterisks* turns gold and sits on its own line.",
  }),

  // ── 03 Products ──
  productsTitle: text("Headline", "Forty-two products, *planned one plot at a time.*", { group: "42 Planned Products" }),
  productsLede: longText(
    "Introduction",
    "Each square below is one planned product. A plot fills in when its product is ready to be shown. Until then it stays a number, because the details are not final.",
    { group: "42 Planned Products" },
  ),

  // ── 04 Development ──
  developmentTitle: text("Headline", "Five stages. *No shortcuts.*", { group: "Product Development" }),
  developmentLede: longText(
    "Introduction",
    "Every planned product moves along the same path, in the same order.",
    { group: "Product Development" },
  ),
  developmentBody: longText(
    "Paragraphs",
    "A product starts as a line on the plan. It is researched: formats, sourcing and requirements. It is developed with potential partners. Then it waits for the approvals it needs before it is shown in full.\n\nWhere each product stands is shown in the catalog, using the same five stages you see here.",
    { group: "Product Development" },
  ),
  developmentRule: text(
    "The rule, in one sentence",
    "No product is shown as available until *every requirement to offer it has been met.*",
    { group: "Product Development" },
  ),

  // ── 05 Cultivation ──
  cultivationTitle: text("Headline", "Where we grow is *still an open question.*", { group: "Cultivation & Production" }),
  cultivationLede: longText(
    "Introduction",
    "Our ambition is to cultivate, produce and manufacture the lineup we are planning. Where and how has not been decided.",
    { group: "Cultivation & Production" },
  ),
  cultivationBody: longText(
    "Paragraphs",
    "The final operating location and our production plans remain under evaluation. We are monitoring pending Texas legislation, and we will not commit to a site or a method until we know what we would be building toward.\n\nUntil then we are doing the work that does not depend on a location: planning the lineup, learning what each product would require, and inviting conversations with the people who could help make it.",
    { group: "Cultivation & Production" },
  ),

  // ── 06 Partnerships ──
  partnershipsTitle: text("Headline", "If your work touches this industry, *we would like to meet you.*", {
    group: "Industry Partnerships",
  }),
  partnershipsLede: longText(
    "Introduction",
    "We want to build our network before we need it. Tell us what you do and what working together could look like.",
    { group: "Industry Partnerships" },
  ),
  partnershipsNote: longText(
    "Small print under the buttons",
    "An inquiry starts a conversation. It is not an agreement, and we will tell you plainly where we stand.",
    { group: "Industry Partnerships" },
  ),

  // ── 07 Community ──
  communityTitle: text("Headline", "A brand that grows *with its people.*", { group: "Community" }),
  communityLede: longText(
    "Introduction",
    "Retreats Fam and Tree Fam are the people this brand is built around.",
    { group: "Community" },
  ),
  communityBody: longText(
    "Paragraphs",
    "Retreats Fam gathers around Retreats: community, gaming, streaming, entertainment and lifestyle. Tree Fam gathers around what we are building here. Two names, one community.\n\nRetreats Canna Co. has its own site and its own focus, and it belongs to the same family. If you already know Retreats, you already know us.",
    { group: "Community" },
  ),

  // ── 08 Updates ──
  updatesTitle: text("Headline", "What is happening, *as it happens.*", { group: "Latest Updates" }),
  updatesLede: longText("Introduction", "Progress, decisions and announcements, published here first.", {
    group: "Latest Updates",
  }),
  updatesEmpty: longText(
    "Shown when no update has been published",
    "Nothing has been published yet. When there is news, it will appear here.",
    { group: "Latest Updates" },
  ),

  // ── 09 Get involved ──
  involvedTitle: text("Headline", "Pick *your trail.*", { group: "Get Involved" }),
  involvedLede: longText(
    "Introduction",
    "Connect, collaborate or simply follow along. Each route starts with one step.",
    { group: "Get Involved" },
  ),
  involvedPartnerText: longText(
    "Partner with us, text",
    "Manufacturers, suppliers, laboratories and industry professionals: tell us what you do.",
    { group: "Get Involved" },
  ),
  involvedCommunityText: longText(
    "Join the community, text",
    "Retreats Fam and Tree Fam are already here. Come and find your place in it.",
    { group: "Get Involved" },
  ),
  involvedUpdatesText: longText(
    "Follow updates, text",
    "Read each announcement as the company moves from plan to progress.",
    { group: "Get Involved" },
  ),
  closingTitle: text("Closing band, headline", "One vision. *One growing family.*", { group: "Get Involved" }),
  closingText: longText(
    "Closing band, text",
    "Whether you make things, grow things, test things or simply believe in where this is going, there is a way to be part of it.",
    { group: "Get Involved" },
  ),
});

export type HomeContent = Record<keyof typeof homeContent.fields, string>;
