// The content a brand-new database starts with. It is written once, when the
// database is first created; after that everything here is edited in the
// admin area and this file is never read again.
//
// Rules this content follows (and that anything added later should follow):
//   • The company is in development. Nothing here says it operates, holds
//     approvals, or sells anything.
//   • No product names, strengths, prices or health claims. The 42 planned
//     products are added by the owner once they are final.
//   • Product categories come from the company's own planning handbook.

import type { Statement } from "~/lib/db.server";

const SEEDED_AT = "2026-11-29T18:00:00.000Z";

const categories: [slug: string, name: string, description: string][] = [
  ["flower", "Flower", "A planned category. Details will be published as products are finalized."],
  ["pre-rolls", "Pre-Rolls", "A planned category. Details will be published as products are finalized."],
  ["concentrates", "Concentrates", "A planned category. Details will be published as products are finalized."],
  ["edibles", "Edibles", "A planned category. Details will be published as products are finalized."],
  ["vapes", "Vapes", "A planned category. Details will be published as products are finalized."],
  ["accessories", "Accessories", "A planned category. Details will be published as products are finalized."],
];

const faqs: [question: string, answer: string][] = [
  [
    "What is Retreats Canna Co.?",
    "Retreats Canna Co. is a hemp and cannabis brand in development and part of the wider Retreats family. We are building it around community, wellness, creativity and a long-term vision.",
  ],
  [
    "Is the company operating yet?",
    "Not yet. We are in the planning and development stage. We do not currently cultivate, manufacture or sell any product, and we will say so clearly on this website when that changes.",
  ],
  [
    "Can I buy products here?",
    "No. This website does not sell anything. Each planned product is shown as planned or in development until every requirement to offer it has been met.",
  ],
  [
    "What are the 42 planned products?",
    "Forty-two is the size of the lineup we are planning. Individual products are added to the catalog as their details are finalized and cleared for publication.",
  ],
  [
    "Where will Retreats Canna Co. operate?",
    "That has not been decided. We are monitoring pending Texas legislation before deciding where and how cultivation, production and manufacturing would be established.",
  ],
  [
    "Can my business work with Retreats Canna Co.?",
    "We would like to hear from licensed manufacturers, cultivators, agricultural suppliers, packaging companies, testing laboratories, distributors and other legitimate businesses. Use the forms on the Partnerships page.",
  ],
  [
    "I am interested in investing. What should I do?",
    "Send an investor inquiry to start a conversation. Nothing on this website is an offer to sell securities, and we do not publish financial projections or promise returns.",
  ],
  [
    "What are Retreats Fam and Tree Fam?",
    "They are the names our community goes by. Retreats Fam. Tree Fam. One community, growing together.",
  ],
  [
    "How old do I have to be to use this website?",
    "This website is for adults 21 and older. You are asked to confirm your age when you first arrive.",
  ],
  [
    "How do I follow what happens next?",
    "Company announcements and development updates are published on the News page, and you can join the community through the links on the Community page.",
  ],
];

type SeedPost = {
  slug: string;
  title: string;
  category: string;
  excerpt: string;
  body: string;
  status: "draft" | "published";
};

const posts: SeedPost[] = [
  {
    slug: "big-things-are-in-the-works",
    title: "Big things are in the works",
    category: "business",
    status: "published",
    excerpt:
      "We are getting plans together for Retreats Canna Co. Forty-two products are planned, and we are waiting on pending Texas legislation before deciding where they would be made.",
    body: [
      "We are getting plans together for Retreats Canna Co., a brand for the 420 community built on the same foundation as everything Retreats does: community first.",
      "We have 42 products planned. Before we make a full decision on where we would be making, producing and manufacturing all 42, we are waiting to see what happens with pending Texas legislation. The outcome will shape where and how we set up operations, so we are not going to guess ahead of it.",
      "## What happens in the meantime",
      "- We keep developing the brand and the planned lineup.",
      "- We invite manufacturers, suppliers, laboratories and other industry professionals who may want to work with us to get in touch.",
      "- We share real updates here as decisions are made.",
      "Patience now. Purpose always. Find your retreat.",
    ].join("\n\n"),
  },
  {
    slug: "a-new-home-for-retreats-canna-co",
    title: "A new home for Retreats Canna Co. online",
    category: "website",
    status: "published",
    excerpt:
      "Our website has been rebuilt from the ground up: a clearer picture of the vision, a catalog ready for 42 planned products, and direct lines for partners.",
    body: [
      "This website is the official online home of Retreats Canna Co. We rebuilt it to say plainly who we are, what we are building and how to reach us.",
      "## What you can do here",
      "- Read about our vision and where the company stands today.",
      "- See how the planned 42-product lineup will be presented. Every entry is labeled with its development stage.",
      "- Send a manufacturer, supplier, investor or general inquiry straight to our team.",
      "- Follow company announcements and development updates on this page.",
      "Nothing is for sale here. As plans become real, this is where you will hear it first.",
    ].join("\n\n"),
  },
  // Notes carried over from the first version of the website, kept as drafts.
  {
    slug: "the-beginning-of-something-intentional",
    title: "The beginning of something intentional",
    category: "milestone",
    status: "draft",
    excerpt: "Every company starts with a decision to build.",
    body: "Every company starts with a decision to build. We are putting the early work into our identity, research, planning, and the foundations that will guide Retreats Canna Co. forward.",
  },
  {
    slug: "why-we-are-taking-a-foundation-first-approach",
    title: "Why we are taking a foundation-first approach",
    category: "business",
    status: "draft",
    excerpt: "A thoughtful business takes time.",
    body: "A thoughtful business takes time. We believe preparation, responsibility, and honest communication are more valuable than making promises before the work is ready.",
  },
  {
    slug: "a-brand-rooted-in-purpose",
    title: "A brand rooted in purpose",
    category: "business",
    status: "draft",
    excerpt: "Build a company with intention and keep its values visible.",
    body: "Retreats Canna Co. is being shaped around a simple idea: build a company with intention, keep its values visible, and make room for sustainable progress.",
  },
  {
    slug: "building-retreats-canna-co-from-the-ground-up",
    title: "Building Retreats Canna Co. from the ground up",
    category: "business",
    status: "draft",
    excerpt: "Laying the foundation with research, planning, and purpose.",
    body: "We are in our development and planning stage: building our brand, researching the industry, and planning the business foundation.",
  },
  {
    slug: "our-principles-purpose-over-shortcuts",
    title: "Our principles: purpose over shortcuts",
    category: "business",
    status: "draft",
    excerpt: "Responsibility, transparency, consistency, and quality guide us.",
    body: "Our philosophy is simple: build something worth being proud of. We prioritize responsibility, transparency, education, consistency, and continuous improvement.",
  },
];

const settings: [key: string, value: string][] = [
  ["contact_email", ""],
  ["social_x", "https://x.com/RetreatsCannaCo"],
  ["social_instagram", ""],
  ["social_facebook", ""],
  ["social_tiktok", ""],
  ["social_youtube", ""],
  ["social_kick", ""],
  ["discord_url", ""],
  // Turned on by the owner only after a qualified professional has reviewed the legal pages.
  ["legal_reviewed", "false"],
  // Turned on by the owner only when the business is legally authorized to offer products.
  ["sales_authorized", "false"],
];

export const SEED_STATEMENTS: Statement[] = [
  ...categories.map(([slug, name, description], index) => ({
    sql: "INSERT INTO categories (slug, name, description, sort_order, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)",
    args: [slug, name, description, (index + 1) * 10, SEEDED_AT, SEEDED_AT],
  })),
  ...faqs.map(([question, answer], index) => ({
    sql: "INSERT INTO faqs (question, answer, sort_order, published, created_at, updated_at) VALUES (?, ?, ?, 1, ?, ?)",
    args: [question, answer, (index + 1) * 10, SEEDED_AT, SEEDED_AT],
  })),
  ...posts.map((post) => ({
    sql: "INSERT INTO news_posts (slug, title, category, excerpt, body, status, published_at, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
    args: [
      post.slug,
      post.title,
      post.category,
      post.excerpt,
      post.body,
      post.status,
      post.status === "published" ? SEEDED_AT : null,
      SEEDED_AT,
      SEEDED_AT,
    ],
  })),
  {
    sql: "INSERT INTO announcements (title, message, link_url, link_label, active, created_at, updated_at) VALUES (?, ?, ?, ?, 1, ?, ?)",
    args: [
      "In the works",
      "42 products are being planned while we watch pending Texas legislation.",
      "/news/big-things-are-in-the-works",
      "Read the update",
      SEEDED_AT,
      SEEDED_AT,
    ],
  },
  ...settings.map(([key, value]) => ({
    sql: "INSERT INTO settings (key, value, updated_at) VALUES (?, ?, ?)",
    args: [key, value, SEEDED_AT],
  })),
];
