// /legal/privacy: the Privacy Policy. Every statement about what the website
// collects is written to match the code (inquiries.ts, inquiry.server.ts,
// http.server.ts, security.server.ts, ratelimit.server.ts). Change the code,
// change this page.

import { Link } from "react-router";

import type { Route } from "./+types/privacy";
import { LegalDocument, LegalFact, type LegalSectionSpec } from "~/components/legal/LegalDocument";
import { LEGAL_FACTS } from "~/content/legal-facts";
import { getPublicSettings } from "~/lib/data.server";
import { pageMeta } from "~/lib/meta";
import { LAUNCH_CONSENT_TEXT, LAUNCH_INTERESTS } from "~/lib/launch";
import { SITE } from "~/lib/site";
import "~/styles/pages/legal.css";

export async function loader() {
  const { legalReviewed } = await getPublicSettings();
  return { legalReviewed };
}

export function meta({ matches }: Route.MetaArgs) {
  return pageMeta({
    matches,
    path: "/legal/privacy",
    title: "Privacy Policy",
    description:
      "What the Retreats Canna Co. website collects when you browse, send an inquiry or join the launch list, and who can read it.",
  });
}

const sections: LegalSectionSpec[] = [
  {
    id: "who-this-covers",
    title: "Who does this policy cover?",
    content: (
      <>
        <p>
          This policy covers anyone who visits this website or sends us a message through one of its inquiry forms or joins its launch list. It
          explains what the website collects, why, and what happens to it.
        </p>
        <p>
          It covers this website only. Other websites we link to, including the wider Retreats community site and social
          media profiles, have their own privacy policies.
        </p>
        <p>
          In this policy, “we”, “us” and “the company” mean {SITE.name} “You” means the person using the website.
        </p>
      </>
    ),
  },
  {
    id: "what-is-collected",
    title: "What information is collected?",
    content: (
      <>
        <h3>When you browse</h3>
        <p>
          You do not need an account to use this website. Browsing without an account collects nothing about you beyond two things:
        </p>
        <ul>
          <li>
            Your answer to the age check, if you answer “Yes”. It is kept in a small cookie on your device, described in
            section 05.
          </li>
          <li>
            The technical details every website receives to deliver a page, such as your IP address and the type of browser
            you use. These are handled by our hosting provider, described in section 07.
          </li>
        </ul>

        <h3>When you send an inquiry</h3>
        <p>The website has four inquiry forms. Each one stores only the answers you type into it:</p>
        <dl>
          <div>
            <dt>Manufacturer inquiry</dt>
            <dd>
              Company name, contact name, business email, website (optional), location, manufacturing capabilities and
              additional information (optional).
            </dd>
          </div>
          <div>
            <dt>Supplier inquiry</dt>
            <dd>
              Company name, contact name, business email, website (optional), products or services offered and additional
              information (optional).
            </dd>
          </div>
          <div>
            <dt>Investor and strategic inquiry</dt>
            <dd>
              Name, business or organization (optional), email, investment or partnership interest and additional
              information (optional).
            </dd>
          </div>
          <div>
            <dt>General inquiry</dt>
            <dd>Name, email, the type of inquiry you choose, and your message.</dd>
          </div>
        </dl>
        <p>Along with your answers, the website records:</p>
        <ul>
          <li>the date and time the inquiry arrived;</li>
          <li>
            your browser’s user-agent string, shortened to 300 characters (a line of text browsers send that names the
            browser and operating system);
          </li>
          <li>
            a one-way, keyed hash of your IP address. This is a scrambled code made from your address with a secret key.
            It lets the website recognise repeated sending from the same place. It cannot be turned back into your address
            without that key, and the address itself is not stored.
          </li>
        </ul>

        <h3>When you join the launch list</h3>
        <p>
          You can give us your email address to hear from the company about its launch and other news. To join, you must
          tick a box agreeing to this wording:
        </p>
        <blockquote className="legal-quote">
          <p>{LAUNCH_CONSENT_TEXT}</p>
        </blockquote>
        <p>The website stores:</p>
        <ul>
          <li>your email address;</li>
          <li>
            the topics you chose ({LAUNCH_INTERESTS.map((item) => item.label.toLowerCase()).join("; ")}). If you do not
            choose any, all of them are recorded;
          </li>
          <li>the exact consent wording above, as the record of what you agreed to;</li>
          <li>a one-way, keyed hash of your IP address, as described above;</li>
          <li>the date and time you joined.</li>
        </ul>
        <p>
          If you join again with the same address, your topics are updated and no second entry is made.
        </p>

        <h3>When you create an account</h3>
        <p>
          An account is optional and free. It lets you hear about launches and keep a list of products you are interested
          in. Nothing can be bought through it. The website stores:
        </p>
        <ul>
          <li>your name and email address;</li>
          <li>
            your password, only as a one-way hash (a scrambled code that cannot be turned back into the password). We
            never see or store the password itself;
          </li>
          <li>the date and time you confirmed you are {SITE.minimumAge} or older and agreed to the Terms and this policy;</li>
          <li>whether and when you confirmed your email address;</li>
          <li>whether you chose to receive launch updates by email (off unless you tick the box);</li>
          <li>the products you save to your account;</li>
          <li>
            for each device you are signed in on: when you signed in and last used it, the browser's user-agent string
            (shortened to 300 characters), and a one-way, keyed hash of your IP address as described above;
          </li>
          <li>when you last signed in.</li>
        </ul>
        <p>
          To confirm your address and to help you reset a forgotten password, the website sends you emails through its
          hosting provider's email service. Each email holds a single-use link that stops working after 24 hours (email
          confirmation) or 1 hour (password reset). Only a scrambled form of each link is stored.
        </p>

        <p>If a form is not sent successfully, for example because a required field is empty, nothing from it is stored.</p>
      </>
    ),
  },
  {
    id: "how-it-is-used",
    title: "How is it used?",
    content: (
      <>
        <p>We use what you send in an inquiry to:</p>
        <ul>
          <li>read your inquiry and reply to you;</li>
          <li>keep a record of the conversation as part of the company’s business records;</li>
          <li>prevent abuse of the forms, such as automated or repeated sending.</li>
        </ul>
        <p>We use the launch list to:</p>
        <ul>
          <li>email you about the topics you chose, such as the launch, company news and community announcements;</li>
          <li>prevent abuse of the signup form, such as automated or repeated sending.</li>
        </ul>
        <p>
          The website itself does not send these emails today, and no email service is connected to it. When the company
          starts sending them, it may copy the list into an email service for that purpose (see section 07).
        </p>
        <p>
          We do not use either for anything else. Please do not send confidential business information, financial account
          details or funds through the forms.
        </p>
      </>
    ),
  },
  {
    id: "storage-and-access",
    title: "Where is it stored and who can read it?",
    content: (
      <>
        <p>
          Inquiries are stored in the website’s own database. They are never shown anywhere on the public website. Only
          people the company authorises to manage the website can read them, after signing in, and only if their
          administrator role allows it.
        </p>
        <p>
          The launch list is stored in the same database and is never shown on the public website either. Only signed-in
          administrators whose role allows them to read inquiries can see it. Administrators with permission can download
          it as a spreadsheet and remove entries, and the website keeps a record of each download and removal.
        </p>
        <p>
          The website and its database are built to run on our hosting provider’s network. Section 07 explains what the
          hosting provider handles.
        </p>
      </>
    ),
  },
  {
    id: "cookies",
    title: "What cookies does the website use?",
    content: (
      <>
        <p>
          A cookie is a small piece of text a website asks your browser to keep. Public visitors receive one cookie, and
          only after answering “Yes” at the age check:
        </p>
        <div className="legal-table-wrap">
          <table className="legal-table">
            <caption>Cookies set for visitors</caption>
            <thead>
              <tr>
                <th scope="col">Name</th>
                <th scope="col">Purpose</th>
                <th scope="col">Duration</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <th scope="row">
                  <code>rcc_age</code>
                </th>
                <td data-label="Purpose">
                  Remembers that you confirmed you are {SITE.minimumAge} or older, so the age check is not shown on every page.
                  It holds the value “yes” and nothing else.
                </td>
                <td data-label="Duration">30 days</td>
              </tr>
            </tbody>
          </table>
        </div>
        <p>
          The cookie cannot be read by scripts on the page (it is marked HttpOnly), is not sent with requests
          that other websites start, apart from when you follow a link here (SameSite=Lax), and is only sent over an encrypted connection when the site is served over HTTPS (Secure).
        </p>
        <p>
          If you create an account and sign in, the website also sets <code>rcc_member</code> (shown as{" "}
          <code>__Host-rcc_member</code> over HTTPS). It holds a random sign-in code, keeps you signed in for up to 30 days
          (or until 14 days without use), and is removed when you sign out. Only a scrambled form of the code is stored on
          the server. It has the same protections as the cookie above.
        </p>
        <p>
          The company’s own administrators receive a separate sign-in cookie when they use the website’s administration
          area. Public visitors never receive it.
        </p>
        <p>
          The website uses no analytics, advertising or tracking cookies, and no third-party cookies. It loads no scripts
          from other companies. Its fonts, images and other files are all served from the website itself.
        </p>
        <p>
          You can delete the cookie at any time in your browser settings. The website will simply ask the age question
          again.
        </p>
      </>
    ),
  },
  {
    id: "what-we-do-not-do",
    title: "What we do not do",
    content: (
      <ul>
        <li>We do not sell personal information.</li>
        <li>We do not share personal information for advertising.</li>
        <li>
          We do not add anyone to the launch list unless they join it themselves and tick the consent box. Sending an
          inquiry does not sign you up.
        </li>
        <li>We do not build profiles of visitors or make automated decisions about anyone.</li>
        <li>We do not knowingly collect information from anyone under {SITE.minimumAge}.</li>
      </ul>
    ),
  },
  {
    id: "sharing",
    title: "When is information shared?",
    content: (
      <>
        <p>
          <strong>With our hosting provider.</strong> The website is built to run on Cloudflare’s network (Cloudflare
          Workers, with a Cloudflare D1 database). As our hosting provider, Cloudflare processes the requests your browser
          sends, including your IP address, in order to deliver the website and protect it from attacks, and it stores the
          website’s database. It may keep technical records of those requests under its own policies. You can read{" "}
          <a href="https://www.cloudflare.com/privacypolicy/" target="_blank" rel="noopener noreferrer">
            Cloudflare’s privacy policy
            <span className="visually-hidden"> (opens in a new tab)</span>
          </a>
          .
        </p>
        <p>
          <strong>When the law requires it.</strong> We may disclose information if we are legally required to, for
          example in response to a valid court order.
        </p>
        <p>
          <strong>With an email service, for the launch list only.</strong> The website does not send emails itself. When
          the company starts emailing the launch list, it may load the list (email addresses and chosen topics) into an
          email service that sends the emails on its behalf. This page will name that service once one is chosen.
        </p>
        <p>We do not share inquiries or the launch list with anyone else.</p>
      </>
    ),
  },
  {
    id: "retention",
    title: "How long is it kept?",
    content: (
      <>
        <p>
          Inquiries are kept for as long as we need them to respond to you, and as part of the company’s business records
          after that.
        </p>
        <LegalFact
          value={LEGAL_FACTS.inquiryRetentionPeriod}
          present={(period) => <>Inquiries are deleted {period}.</>}
          missing="A specific retention period has not been set yet. It will be stated here once the company has decided it."
        />
        <p>
          You can ask for your inquiry to be deleted at any time by using the <Link to="/contact">contact form</Link>.
        </p>
        <p>
          Launch-list entries are kept until you ask to be removed or the company no longer needs the list.
        </p>
        <LegalFact
          value={LEGAL_FACTS.launchListRetentionPeriod}
          present={(period) => <>Launch-list entries are deleted {period}.</>}
          missing="A specific retention period for the launch list has not been set yet. It will be stated here once the company has decided it."
        />
        <p>
          You can ask to be removed from the launch list at any time by using the <Link to="/contact">contact form</Link>.
        </p>
        <p>
          Accounts are kept until you delete them. Deleting your account removes it at once, together with your saved
          products and every sign-in. Accounts that never confirmed their email may be removed after a while.
        </p>
        <p>
          The counters used to limit repeated sending, which use the scrambled form of your IP address described above,
          are removed from time to time once they are more than about three days old.
        </p>
      </>
    ),
  },
  {
    id: "security",
    title: "How is it protected?",
    content: (
      <>
        <p>We take sensible steps to protect what you send. They include:</p>
        <ul>
          <li>encrypted connections whenever the website is served over HTTPS;</li>
          <li>storing a scrambled form of your IP address rather than the address itself;</li>
          <li>
            refusing any request that would change data unless it comes from a page on this website, which protects the
            forms from being submitted by other sites;
          </li>
          <li>
            screening out automated submissions with a hidden field that people never see, a signed time token in each form,
            and limits on how many messages can be sent from one place in a period of time;
          </li>
          <li>limiting who can read inquiries, the launch list and member accounts to signed-in administrators whose role allows it;</li>
          <li>
            for accounts: passwords stored only as a slow one-way hash, limits on sign-in attempts, sign-in codes stored
            only in scrambled form, and single-use, short-lived email links.
          </li>
        </ul>
        <p>
          No website can promise perfect security. If you think something has gone wrong, please tell us through the{" "}
          <Link to="/contact">contact form</Link>.
        </p>
      </>
    ),
  },
  {
    id: "your-choices",
    title: "Your choices and requests",
    content: (
      <>
        <p>
          Sending an inquiry, joining the launch list and creating an account are always your choice. You can use the rest of the website
          without giving us any information.
        </p>
        <p>
          If you joined the launch list, you can ask to be removed at any time. Use the{" "}
          <Link to="/contact">contact form</Link> and give the address you signed up with, and we will delete it from the
          list.
        </p>
        <p>
          You can also ask us what information we hold about you, and ask us to correct it or delete it. To make a request,
          use the <Link to="/contact">contact form</Link> and choose “General inquiry”. Please use the same email address
          you used in your inquiry or signup so we can find it. We may need to confirm the request came from you before acting on it.
        </p>
        <p>
          If you have an account, you can do these yourself on your account page at any time: change your name and email
          preferences, download a copy of everything stored about your account, and delete the account for good.
        </p>
        <p>We will respond as the law that applies to you requires.</p>
      </>
    ),
  },
  {
    id: "under-21",
    title: "People under 21",
    content: (
      <>
        <p>
          This website is for adults {SITE.minimumAge} and older. We do not knowingly collect information from anyone
          younger. If you believe someone under {SITE.minimumAge} has sent us an inquiry, please tell us through the{" "}
          <Link to="/contact">contact form</Link> and we will delete it.
        </p>
        <p>
          The <Link to="/legal/age-verification">Age Verification</Link> page explains how the age check works.
        </p>
      </>
    ),
  },
  {
    id: "changes",
    title: "Changes to this policy",
    content: (
      <p>
        If the website changes what it collects or how it uses it, we will update this policy and the “Last updated” date
        at the top of this page. Please check back from time to time.
      </p>
    ),
  },
  {
    id: "contact",
    title: "How to contact us",
    content: (
      <>
        <p>
          Questions about this policy and privacy requests can be sent through the <Link to="/contact">contact form</Link>.
        </p>
        <LegalFact
          value={LEGAL_FACTS.legalEntityName}
          present={(name) => <>This website is operated by {name}.</>}
          missing="The company’s registered legal name will be stated here before this policy takes effect."
        />
        <LegalFact
          value={LEGAL_FACTS.privacyContactEmail}
          present={(email) => (
            <>
              You can also email privacy requests to <a href={`mailto:${email}`}>{email}</a>.
            </>
          )}
          missing="A dedicated email address for privacy requests will be stated here before this policy takes effect."
        />
        <LegalFact
          value={LEGAL_FACTS.mailingAddress}
          present={(address) => <>Postal address: {address}</>}
          missing="A postal address for privacy correspondence will be stated here before this policy takes effect."
        />
      </>
    ),
  },
];

export default function PrivacyPolicy({ loaderData }: Route.ComponentProps) {
  return (
    <LegalDocument
      slug="privacy"
      heroTitle="Privacy *Policy*"
      lede="What this website collects, why, where it is kept and who can read it. The short version: almost nothing, unless you send us an inquiry or join the launch list."
      legalReviewed={loaderData.legalReviewed}
      intro={
        <p>
          {SITE.name} is a hemp and cannabis brand in development. This website shares information about the company and
          lets businesses and individuals send us inquiries or join a launch list. It sells nothing, and it has no
          accounts and no tracking. This policy describes how it works today.
        </p>
      }
      sections={sections}
    />
  );
}
