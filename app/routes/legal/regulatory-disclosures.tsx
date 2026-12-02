// /legal/regulatory-disclosures: the company's current regulatory status,
// stated plainly, and the place where any future licence or approval will be
// disclosed. The only statement about legislation is that the company is
// monitoring pending Texas legislation.

import { Link } from "react-router";

import type { Route } from "./+types/regulatory-disclosures";
import { StageNotice } from "~/components/blocks";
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
    path: "/legal/regulatory-disclosures",
    title: "Regulatory Disclosures",
    description:
      "Retreats Canna Co. is in development: it holds no licence, operates no facility and sells nothing. Any future licence or approval will be disclosed here.",
  });
}

const sections: LegalSectionSpec[] = [
  {
    id: "current-status",
    title: "Current status",
    content: (
      <>
        <p>As of the date at the top of this page, {SITE.name}:</p>
        <ul>
          <li>is a hemp and cannabis brand in development;</li>
          <li>does not cultivate, manufacture, process, distribute or sell any product;</li>
          <li>does not operate any facility;</li>
          <li>does not hold any licence, permit, registration or regulatory approval for any of these activities.</li>
        </ul>
        <StageNotice />
      </>
    ),
  },
  {
    id: "plans",
    title: "Plans depend on laws and approvals",
    content: (
      <>
        <p>
          This website talks about 51 planned products, and about future cultivation, production and manufacturing. All of
          these are plans. Whether, where and how any of them happen depends on the laws that apply and on the company
          obtaining any licences and approvals those laws require.
        </p>
        <p>
          Where the company would establish operations, and how, has not been decided. It is under evaluation.
        </p>
      </>
    ),
  },
  {
    id: "texas-legislation",
    title: "Pending Texas legislation",
    content: (
      <p>
        The company is monitoring pending Texas legislation before deciding where and how operations would be established.
        It will update this page if that changes its plans.
      </p>
    ),
  },
  {
    id: "laws-differ",
    title: "Laws differ and change",
    content: (
      <>
        <p>
          Laws about hemp and cannabis differ at the federal, state and local level, and they change over time. Something
          allowed in one place may not be allowed in another.
        </p>
        <p>
          Nothing on this website describes what any law permits or requires, and nothing here is legal advice. If you need
          to know how the law applies to you, please speak to a qualified attorney.
        </p>
      </>
    ),
  },
  {
    id: "no-evaluated-claims",
    title: "No evaluated statements and no health claims",
    content: (
      <>
        <p>
          No statement on this website about products or planned products has been evaluated by any government agency or
          regulator.
        </p>
        <p>
          The company makes no health, medical or therapeutic claims about hemp, cannabis or any planned product. Nothing
          on this website is intended to diagnose, treat, cure or prevent any condition.
        </p>
      </>
    ),
  },
  {
    id: "lab-reports",
    title: "Lab reports",
    content: (
      <>
        <p>
          Some product pages may link a lab report (a certificate of analysis) as a PDF. Where one is linked, it is the
          document the company has published for that product or batch.
        </p>
        <p>
          This website does not explain what any test result means or what any law requires. A lab report is not a claim
          that any product, the company or its plans have been approved by anyone.
        </p>
      </>
    ),
  },
  {
    id: "future-disclosures",
    title: "What will be disclosed here",
    content: (
      <>
        <p>If the company’s status changes, this page is where it will be disclosed. That includes:</p>
        <ul>
          <li>any licence, permit or registration the company holds, and the authority that issued it;</li>
          <li>any regulatory approval it receives;</li>
          <li>the activities it is authorised to carry out, and where;</li>
          <li>any change in where or how the company plans to operate.</li>
        </ul>
        <p>
          Until this page says otherwise, the status in section 01 applies. Questions can be sent through the{" "}
          <Link to="/contact">contact form</Link>.
        </p>
        <p>
          How each planned product is checked before it could ever be offered is described on{" "}
          <Link to="/compliance">How we approach compliance</Link>.
        </p>
      </>
    ),
  },
];

export default function RegulatoryDisclosures({ loaderData }: Route.ComponentProps) {
  return (
    <LegalDocument
      slug="regulatory-disclosures"
      heroTitle="Regulatory *Disclosures*"
      lede="Where the company stands today, stated plainly: in development, not licensed, not operating and not selling anything."
      legalReviewed={loaderData.legalReviewed}
      sections={sections}
    />
  );
}
