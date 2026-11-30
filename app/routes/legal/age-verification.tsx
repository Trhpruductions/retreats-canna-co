// /legal/age-verification: who the website is for and exactly how the age
// check works, written to match AgeGate.tsx, routes/age-check.ts and the
// cookie settings in http.server.ts.

import { Link } from "react-router";

import type { Route } from "./+types/age-verification";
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
    path: "/legal/age-verification",
    title: "Age Verification",
    description:
      "The Retreats Canna Co. website is for adults 21 and older. How the age check works, what it remembers and what it cannot do.",
  });
}

const age = SITE.minimumAge;

const sections: LegalSectionSpec[] = [
  {
    id: "who-it-is-for",
    title: "Who is this website for?",
    content: (
      <>
        <p>
          This website is for adults {age} and older. It shares information about a hemp and cannabis company in
          development, and it is written for industry professionals, potential partners and investors, and adult members of
          the Retreats community.
        </p>
        <p>If you are under {age}, please do not use this website.</p>
      </>
    ),
  },
  {
    id: "how-it-works",
    title: "How does the age check work?",
    content: (
      <>
        <p>The first time you visit, a panel appears over the page and asks whether you are {age} or older.</p>
        <ul>
          <li>
            <strong>If you answer “Yes”</strong>, the website saves your answer in a cookie on your device and takes you back
            to the page you were trying to open.
          </li>
          <li>
            <strong>If you answer “No”</strong>, you are taken to a page explaining that the website is for adults. Nothing
            is saved, so you will be asked again on your next visit.
          </li>
        </ul>
        <p>
          While the panel is showing, the page behind it cannot be used. The check is an ordinary form, so it works whether
          or not your browser runs scripts.
        </p>
      </>
    ),
  },
  {
    id: "what-it-stores",
    title: "What does it store?",
    content: (
      <>
        <p>
          Only one thing: a cookie named <code>rcc_age</code> holding the value “yes”. It lasts 30 days, after which you
          will be asked again. It cannot be read by scripts on the page, and it contains nothing about who you are.
        </p>
        <p>
          The age check does not ask for your name, your date of birth or any document, and it does not store your answer
          anywhere other than that cookie on your device. The <Link to="/legal/privacy">Privacy Policy</Link> describes the
          cookie in full.
        </p>
      </>
    ),
  },
  {
    id: "limits",
    title: "What are its limits?",
    content: (
      <>
        <p>
          The age check relies on you telling the truth. It is a self-declaration: the website does not verify anyone’s
          identity or age, and it cannot stop someone under {age} from answering “Yes”.
        </p>
        <p>
          The text of each page is still part of the page the website sends, behind the panel, so that search engines and
          assistive tools can read it. The check is a clear statement of who the website is for, not a lock.
        </p>
        <p>
          Because the answer is kept on one device and in one browser, anyone else using that browser in the following 30
          days will not be asked again. On a shared device, you can delete the cookie in your browser settings.
        </p>
      </>
    ),
  },
  {
    id: "parents-and-guardians",
    title: "If a minor has used the website",
    content: (
      <>
        <p>
          If you are a parent or guardian and you believe someone under {age} has used this website, you can delete the{" "}
          <code>rcc_age</code> cookie from their browser so they are asked again. Most browsers also offer parental controls
          that can block websites.
        </p>
        <p>
          If you believe a minor has sent us an inquiry, please tell us through the <Link to="/contact">contact form</Link>.
          We will delete it.
        </p>
      </>
    ),
  },
  {
    id: "no-marketing-to-minors",
    title: "We do not market to minors",
    content: (
      <p>
        {SITE.name} does not direct its website, its content or any communication at people under {age}. It sells no
        products, and it does not market to minors.
      </p>
    ),
  },
];

export default function AgeVerification({ loaderData }: Route.ComponentProps) {
  return (
    <LegalDocument
      slug="age-verification"
      heroTitle="Age *Verification*"
      lede={`This website is for adults ${age} and older. Here is exactly how the age check works, what it remembers and what it cannot do.`}
      legalReviewed={loaderData.legalReviewed}
      sections={sections}
    />
  );
}
