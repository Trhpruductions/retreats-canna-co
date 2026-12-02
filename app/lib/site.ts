// The brand facts and the site map, in one place. Safe to import anywhere
// (browser or server): nothing secret lives here.

export const SITE = {
  /** The official company name, as it is written in running text. */
  name: "Retreats Canna Co.",
  slogan: "Find Your Retreat.",
  community: "Retreats Fam & Tree Fam",
  brandLine: "51 planned products. One vision. One growing family.",
  communityLine: "Retreats Fam. Tree Fam. One community.",
  /** How many products the company is planning. Shown across the site. */
  plannedProducts: 51,
  /** Visitors must be at least this old. */
  minimumAge: 21,
  /**
   * Company email addresses at the company domain. Incoming mail to each is
   * forwarded to the company inbox by Cloudflare Email Routing (set up
   * 2026-12-02); outgoing website email is sent from no-reply@.
   */
  email: {
    hello: "hello@retreatscannaco.com",
    support: "support@retreatscannaco.com",
    privacy: "privacy@retreatscannaco.com",
    legal: "legal@retreatscannaco.com",
    investors: "investors@retreatscannaco.com",
    press: "press@retreatscannaco.com",
    careers: "careers@retreatscannaco.com",
    /** The address the site's own emails come from (sign-up confirmations, resets). */
    noReply: "no-reply@retreatscannaco.com",
  },
  description:
    "Retreats Canna Co. is a hemp and cannabis brand in development, built around community, wellness, creativity and a growing vision. 51 planned products. One vision. One growing family.",
  /** The Retreats community Discord (permanent invite). Admin → Settings can override it. */
  discord: "https://discord.gg/retreatscommunity",
  /** The wider Retreats brand this company belongs to. */
  sister: {
    name: "Retreats",
    url: "https://retreatscommunity.com",
    blurb: "Community, gaming, streaming, entertainment and lifestyle.",
  },
} as const;

export type NavLinkItem = {
  label: string;
  to: string;
  /** One line under the label in menus. */
  note?: string;
};

export type NavItem = NavLinkItem & { children?: NavLinkItem[] };

export const MAIN_NAV: NavItem[] = [
  {
    label: "About",
    to: "/about",
    children: [
      { label: "About Us", to: "/about", note: "Who we are and why we are building" },
      { label: "Cultivation & Production", to: "/cultivation", note: "Future operations, still under evaluation" },
      { label: "Our Approach to Compliance", to: "/compliance", note: "How every planned product is checked" },
      { label: "Careers & Opportunities", to: "/careers", note: "Help build what comes next" },
    ],
  },
  { label: "Products", to: "/products" },
  {
    label: "Partnerships",
    to: "/partnerships",
    children: [
      { label: "Industry Partnerships", to: "/partnerships", note: "Manufacturers, suppliers and laboratories" },
      { label: "Investor & Business Inquiries", to: "/investors", note: "Strategic and commercial conversations" },
    ],
  },
  { label: "Community", to: "/community" },
  { label: "News", to: "/news" },
  { label: "Contact", to: "/contact" },
];

export const FOOTER_NAV: { heading: string; links: NavLinkItem[] }[] = [
  {
    heading: "Company",
    links: [
      { label: "About Us", to: "/about" },
      { label: "Our Products", to: "/products" },
      { label: "Cultivation & Production", to: "/cultivation" },
      { label: "Our Approach to Compliance", to: "/compliance" },
      { label: "News & Updates", to: "/news" },
      { label: "Careers & Opportunities", to: "/careers" },
    ],
  },
  {
    heading: "Business",
    links: [
      { label: "Partnerships", to: "/partnerships" },
      { label: "Investor & Business Inquiries", to: "/investors" },
      { label: "Contact", to: "/contact" },
      { label: "Press Kit", to: "/press" },
      { label: "FAQ", to: "/faq" },
    ],
  },
  {
    heading: "Community",
    links: [
      { label: "Retreats Fam & Tree Fam", to: "/community" },
      { label: "Latest Updates", to: "/news" },
    ],
  },
  {
    heading: "Legal",
    links: [
      { label: "Privacy Policy", to: "/legal/privacy" },
      { label: "Terms and Conditions", to: "/legal/terms" },
      { label: "Website Disclaimer", to: "/legal/disclaimer" },
      { label: "Age Verification", to: "/legal/age-verification" },
      { label: "Regulatory Disclosures", to: "/legal/regulatory-disclosures" },
    ],
  },
];
