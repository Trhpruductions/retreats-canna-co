// /legal/disclaimer: the Website Disclaimer. Says plainly that the site is
// information about a company in development: no offers, no advice, no claims
// of licensure, and plans that may change.

import { Link } from "react-router";

import type { Route } from "./+types/disclaimer";
import { LegalDocument, type LegalSectionSpec } from "~/components/legal/LegalDocument";
import { getPublicSettings } from "~/lib/data.server";
import { pageMeta } from "~/lib/meta";
import { SITE } from "~/lib/site";
import "~/styles/pages/legal.css";

export async function loader() {
  const { legalReviewed } = await getPublicSettings();
  return { legalReviewed };
}

export function meta({ matches }: Route.MetaArgs) {
  return pageMeta({
    matches,
    path: "/legal/disclaimer",
    title: "Website Disclaimer",
    description:
      "Everything on the Retreats Canna Co. website is information about a company in development: not an offer, not advice and not a claim of licensure.",
  });
}

const sections: LegalSectionSpec[] = [
  {
    id: "information-only",
    title: "Information only",
    content: (
      <p>
        Everything on this website is general information about {SITE.name} and its plans. It is shared so that people
        can understand what the company is working towards and get in touch. It is not a commitment, an offer or advice of
        any kind.
      </p>
    ),
  },
  {
    id: "development-stage",
    title: "A company in development",
    content: (
      <>
        <p>
          {SITE.name} is in development. It does not currently cultivate, manufacture, distribute or sell any product, and
          it operates no facility.
        </p>
        <p>
          Statements on this website about what the company plans, intends or expects to do are forward-looking. They
          describe current intentions, not facts or promises. They depend on many things outside the company’s control,
          including laws, approvals, partners and funding, and they may change or not happen at all.
        </p>
        <p>
          Information about the 51 planned products is at the planning stage. Product types, categories and descriptions
          are not final and may change or be dropped.
        </p>
      </>
    ),
  },
  {
    id: "no-offer-to-sell",
    title: "No offer to sell products",
    content: (
      <p>
        Nothing on this website is an offer to sell, or a request to buy, any product. No product is available, and the
        website cannot take orders or payments.
      </p>
    ),
  },
  {
    id: "no-offer-of-securities",
    title: "No offer of investment",
    content: (
      <>
        <p>
          Nothing on this website is an offer to sell, or a request for an offer to buy, any shares, securities or other
          investment in the company. The website contains no financial projections, valuations or investment terms.
        </p>
        <p>
          The investor inquiry form is only a way to start a conversation. Please do not send funds or financial account
          details through it.
        </p>
      </>
    ),
  },
  {
    id: "no-advice",
    title: "No medical, legal, financial or regulatory advice",
    content: (
      <>
        <p>
          Nothing on this website is medical, health, legal, financial, tax or regulatory advice. The company makes no
          health claims about hemp, cannabis or any planned product.
        </p>
        <p>
          For advice about your own situation, please speak to a qualified professional, such as a doctor, attorney or
          financial adviser.
        </p>
      </>
    ),
  },
  {
    id: "no-licensure",
    title: "No claim of licensure or approval",
    content: (
      <p>
        The company does not hold any licence, permit or regulatory approval, and nothing on this website should be read as
        saying that it does. The <Link to="/legal/regulatory-disclosures">Regulatory Disclosures</Link> page states the
        company’s current status and is where any future licence or approval will be disclosed.
      </p>
    ),
  },
  {
    id: "accuracy",
    title: "Accuracy and changes",
    content: (
      <p>
        We try to keep this website accurate and current, but we cannot guarantee that everything on it is complete,
        correct or up to date at all times. Plans, wording and pages may change without notice. If you notice something
        that looks wrong, please tell us through the <Link to="/contact">contact form</Link>.
      </p>
    ),
  },
  {
    id: "external-links",
    title: "Links to other websites",
    content: (
      <p>
        This website links to other websites, including the wider Retreats community site and social media profiles. We do
        not control those websites and are not responsible for their content, their accuracy or their privacy practices. A
        link is not an endorsement of everything on the page it leads to.
      </p>
    ),
  },
];

export default function Disclaimer({ loaderData }: Route.ComponentProps) {
  return (
    <LegalDocument
      slug="disclaimer"
      heroTitle="Website *Disclaimer*"
      lede="This website describes a company in development and what it plans to do. It is not an offer, a promise or advice of any kind."
      legalReviewed={loaderData.legalReviewed}
      sections={sections}
    />
  );
}
