import { data, Link } from "react-router";

import type { Route } from "./+types/inquiry";
import { PageHero } from "~/components/blocks";
import { InquiryForm } from "~/components/InquiryForm";
import { handleInquiry } from "~/lib/inquiry.server";
import { INQUIRY_FORMS, INQUIRY_KINDS, isInquiryKind } from "~/lib/inquiries";
import { pageMeta } from "~/lib/meta";

import "~/styles/pages/contact.css";

/**
 * /inquiry/<kind>: where every inquiry form sends, and a page that shows any
 * one of the four forms by itself.
 *
 * Forms elsewhere on the site post here in the background and show the result
 * in place. If scripts are off, the browser arrives on this page instead and
 * sees the same result: a confirmation, or the form with what needs fixing.
 */
export function loader({ params }: Route.LoaderArgs) {
  if (!isInquiryKind(params.kind)) throw data(null, { status: 404 });
  return { kind: params.kind };
}

export async function action({ request, params }: Route.ActionArgs) {
  const { result, status } = await handleInquiry(request, params.kind);
  return data(result, { status });
}

export function meta({ matches, loaderData }: Route.MetaArgs) {
  const spec = loaderData ? INQUIRY_FORMS[loaderData.kind] : null;
  return pageMeta({
    matches,
    path: loaderData ? `/inquiry/${loaderData.kind}` : "/contact",
    title: spec?.title ?? "Inquiry",
    description: spec?.intro,
  });
}

export default function InquiryPage({ loaderData, actionData }: Route.ComponentProps) {
  const spec = INQUIRY_FORMS[loaderData.kind];

  return (
    <div className="contact-page">
      <PageHero eyebrow="Get in touch" title={spec.title} lede={spec.intro} />
      <section className="section section--tight section--ink">
        <div className="container container--narrow">
          <nav className="tabs" aria-label="Choose an inquiry form">
            {INQUIRY_KINDS.map((kind) => (
              <Link
                key={kind}
                to={`/inquiry/${kind}`}
                className="tab"
                aria-current={kind === loaderData.kind ? "true" : undefined}
                preventScrollReset
              >
                {INQUIRY_FORMS[kind].label}
              </Link>
            ))}
          </nav>
          <div className="form-panel">
            <InquiryForm key={loaderData.kind} kind={loaderData.kind} result={actionData} />
          </div>
        </div>
      </section>
    </div>
  );
}
