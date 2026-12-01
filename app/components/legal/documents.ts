// The five legal documents: their addresses, titles and one-line summaries.
// Used by the /legal index and by the "other documents" links on each page.

export type LegalDocSlug = "privacy" | "terms" | "disclaimer" | "age-verification" | "regulatory-disclosures";

export type LegalDocInfo = {
  slug: LegalDocSlug;
  path: `/legal/${LegalDocSlug}`;
  title: string;
  summary: string;
};

export const LEGAL_DOCS: LegalDocInfo[] = [
  {
    slug: "privacy",
    path: "/legal/privacy",
    title: "Privacy Policy",
    summary: "What the website collects when you browse, send an inquiry or join the launch list, why, where it is kept and who can read it.",
  },
  {
    slug: "terms",
    path: "/legal/terms",
    title: "Terms and Conditions",
    summary: "The rules for using this website, what it is and is not, and what sending an inquiry does and does not mean.",
  },
  {
    slug: "disclaimer",
    path: "/legal/disclaimer",
    title: "Website Disclaimer",
    summary: "Why everything here is information about plans, and not an offer, a promise or advice of any kind.",
  },
  {
    slug: "age-verification",
    path: "/legal/age-verification",
    title: "Age Verification",
    summary: "Who this website is for, exactly how the age check works, what it remembers and what it cannot do.",
  },
  {
    slug: "regulatory-disclosures",
    path: "/legal/regulatory-disclosures",
    title: "Regulatory Disclosures",
    summary: "The company's current status in plain terms, and where any licence or approval will be disclosed.",
  },
];

export function legalDoc(slug: LegalDocSlug): LegalDocInfo {
  const doc = LEGAL_DOCS.find((d) => d.slug === slug);
  if (!doc) throw new Error(`Unknown legal document: ${slug}`);
  return doc;
}
