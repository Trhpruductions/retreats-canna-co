// /legal/terms: the Terms and Conditions for using the website. The company
// sells nothing; these terms cover browsing, acceptable use, inquiries and
// the optional free member accounts.

import { Link } from "react-router";

import type { Route } from "./+types/terms";
import { LegalDocument, LegalFact, type LegalSectionSpec } from "~/components/legal/LegalDocument";
import { LEGAL_FACTS } from "~/content/legal-facts";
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
    path: "/legal/terms",
    title: "Terms and Conditions",
    description:
      "The rules for using the Retreats Canna Co. website: who it is for, what it is and is not, acceptable use, and what sending an inquiry means.",
  });
}

const sections: LegalSectionSpec[] = [
  {
    id: "acceptance",
    title: "Agreeing to these terms",
    content: (
      <>
        <p>
          These terms apply to anyone who uses this website. By using it, you agree to them. If you do not agree, please do
          not use the website.
        </p>
        <p>
          In these terms, “we”, “us” and “the company” mean {SITE.name} “You” means the person using the website. Our{" "}
          <Link to="/legal/privacy">Privacy Policy</Link> and <Link to="/legal/disclaimer">Website Disclaimer</Link> also
          apply.
        </p>
      </>
    ),
  },
  {
    id: "who-may-use",
    title: "Who may use the website?",
    content: (
      <>
        <p>
          This website is only for adults {SITE.minimumAge} and older. By using it, you confirm that you are at least{" "}
          {SITE.minimumAge}. If you are not, please leave the website.
        </p>
        <p>
          You are responsible for following the laws that apply where you are when you use the website.
        </p>
      </>
    ),
  },
  {
    id: "what-the-site-is",
    title: "What the website is, and is not",
    content: (
      <>
        <p>
          {SITE.name} is a hemp and cannabis brand in development. This website shares information about the company, its
          plans and its 51 planned products, and lets businesses and individuals contact us.
        </p>
        <p>It is not a store. In particular:</p>
        <ul>
          <li>nothing is sold, offered for sale or delivered through this website;</li>
          <li>
            there are no payments. Optional free accounts exist only to receive launch news and keep a list of products
            you are interested in. You must be {SITE.minimumAge} or older, give true details, keep your password private,
            and you can delete your account at any time from your account page. We may disable an account that is
            misused;
          </li>
          <li>
            descriptions of products, cultivation, production and manufacturing describe plans that are still being worked
            out, not things that exist today.
          </li>
        </ul>
        <p>
          The <Link to="/legal/disclaimer">Website Disclaimer</Link> and{" "}
          <Link to="/legal/regulatory-disclosures">Regulatory Disclosures</Link> explain this in more detail.
        </p>
      </>
    ),
  },
  {
    id: "acceptable-use",
    title: "Using the website properly",
    content: (
      <>
        <p>When you use this website, you agree not to:</p>
        <ul>
          <li>use it for anything unlawful;</li>
          <li>
            interfere with how it works, try to get around its security or its limits on sending, or try to reach parts of
            it you are not authorised to use;
          </li>
          <li>
            copy or collect its content or information about other people in bulk, by automated means or otherwise, in order
            to harass, spam or harm anyone;
          </li>
          <li>send false, misleading, abusive or automated inquiries;</li>
          <li>pretend to be another person or business, or misrepresent your connection to one.</li>
        </ul>
        <p>We may block access to the website, or ignore inquiries, where we believe these terms have been broken.</p>
      </>
    ),
  },
  {
    id: "inquiries",
    title: "What sending an inquiry means",
    content: (
      <>
        <p>The inquiry forms are a way to start a conversation. Sending one:</p>
        <ul>
          <li>does not create any partnership, joint venture, agency, employment or other business relationship;</li>
          <li>does not oblige either of us to do anything, including to reply, meet or enter into an agreement;</li>
          <li>is not a confidential business arrangement.</li>
        </ul>
        <p>
          Please do not send confidential or commercially sensitive information, financial account details or funds through
          the forms. If a conversation moves forward, any confidentiality or business terms would be agreed separately, in
          writing.
        </p>
        <p>
          You confirm that what you send is accurate and that you are entitled to share it. The{" "}
          <Link to="/legal/privacy">Privacy Policy</Link> explains how inquiries are stored and used.
        </p>
      </>
    ),
  },
  {
    id: "intellectual-property",
    title: "Who owns the content?",
    content: (
      <>
        <p>
          The website’s text, design and graphics, and the {SITE.name} emblem and name, belong to the company. You may view
          the website and share links to it.
        </p>
        <p>
          You may not copy, change or reuse the emblem, or use the company’s name or emblem in a way that suggests a
          connection with us, without our written permission. To ask, use the <Link to="/contact">contact form</Link>.
        </p>
      </>
    ),
  },
  {
    id: "other-websites",
    title: "Links to other websites",
    content: (
      <p>
        This website links to other websites, such as the wider Retreats community site at{" "}
        <a href={SITE.sister.url} target="_blank" rel="noopener noreferrer">
          retreatscommunity.com
          <span className="visually-hidden"> (opens in a new tab)</span>
        </a>{" "}
        and social media profiles. Those websites have their own terms and policies, and we are not responsible for their
        content or how they handle information.
      </p>
    ),
  },
  {
    id: "no-warranties",
    title: "No guarantees",
    content: (
      <>
        <p>
          We work to keep this website accurate and available, but we provide it “as is”. We cannot guarantee that it will
          always be available, free of errors or up to date. Plans described here can and do change.
        </p>
        <p>
          You should not rely on anything on this website as advice or as a promise. Please confirm anything important
          with us directly.
        </p>
      </>
    ),
  },
  {
    id: "liability",
    title: "Limits on our responsibility",
    content: (
      <>
        <p>
          To the extent the law allows, the company is not responsible for losses that come from using, or not being able
          to use, this website, or from relying on its content. This includes losses caused by errors, interruptions or the
          content of websites we link to.
        </p>
        <p>Nothing in these terms limits any responsibility that the law does not allow to be limited.</p>
      </>
    ),
  },
  {
    id: "changes",
    title: "Changes to these terms",
    content: (
      <p>
        We may update these terms as the website and the company change. When we do, we will update the “Last updated” date
        at the top of this page. Using the website after a change means you accept the updated terms.
      </p>
    ),
  },
  {
    id: "governing-law",
    title: "Which law applies?",
    content: (
      <>
        <LegalFact
          value={LEGAL_FACTS.governingLawState}
          present={(state) => <>These terms are governed by the laws of {state}.</>}
          missing="The law that governs these terms will be stated here before they take effect."
        />
        <LegalFact
          value={LEGAL_FACTS.disputeVenue}
          present={(venue) => <>Any dispute about these terms or the website will be resolved in {venue}.</>}
          missing="Where any dispute about these terms would be resolved will be stated here before they take effect."
        />
      </>
    ),
  },
  {
    id: "contact",
    title: "How to contact us",
    content: (
      <>
        <p>
          Questions about these terms can be sent through the <Link to="/contact">contact form</Link>.
        </p>
        <LegalFact
          value={LEGAL_FACTS.legalEntityName}
          present={(name) => <>This website is operated by {name}.</>}
          missing="The company’s registered legal name will be stated here before these terms take effect."
        />
        <LegalFact
          value={LEGAL_FACTS.legalNoticesEmail}
          present={(email) => (
            <>
              Legal notices can be emailed to <a href={`mailto:${email}`}>{email}</a>.
            </>
          )}
          missing="An email address for legal notices will be stated here before these terms take effect."
        />
        <LegalFact
          value={LEGAL_FACTS.mailingAddress}
          present={(address) => <>Postal address: {address}</>}
          missing="A postal address for legal notices will be stated here before these terms take effect."
        />
      </>
    ),
  },
];

export default function Terms({ loaderData }: Route.ComponentProps) {
  return (
    <LegalDocument
      slug="terms"
      heroTitle="Terms and *Conditions*"
      lede="The rules for using this website: who it is for, what it is and is not, and what sending us an inquiry does and does not mean."
      legalReviewed={loaderData.legalReviewed}
      intro={
        <p>
          This website is information about a company in development. It sells nothing. These terms are short because
          there is not much to govern: how you use the site, and what happens when you write to us.
        </p>
      }
      sections={sections}
    />
  );
}
