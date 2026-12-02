import { Outlet, type ShouldRevalidateFunctionArgs } from "react-router";

import type { Route } from "./+types/site";
import { AgeGate } from "~/components/AgeGate";
import { AnnouncementBar } from "~/components/AnnouncementBar";
import { BrandIntro } from "~/components/BrandIntro";
import { StatusStrip } from "~/components/StatusStrip";
import { NavigationProgress, RevealOnScroll } from "~/components/motion";
import { SiteFooter } from "~/components/SiteFooter";
import { SiteHeader } from "~/components/SiteHeader";
import { loadSiteChrome } from "~/lib/chrome.server";
import { SITE } from "~/lib/site";

/**
 * The frame around every public page: header, footer, the age check for
 * first-time visitors and the scroll animations.
 */
export async function loader({ request }: Route.LoaderArgs) {
  return loadSiteChrome(request);
}

/** Per-page search & sharing text and the preview banner depend on the page, so reload the frame's data on every page change. */
export function shouldRevalidate({ currentUrl, nextUrl, defaultShouldRevalidate }: ShouldRevalidateFunctionArgs) {
  return currentUrl.pathname !== nextUrl.pathname || currentUrl.search !== nextUrl.search || defaultShouldRevalidate;
}

export default function SiteLayout({ loaderData }: Route.ComponentProps) {
  const { ageVerified, contactEmail, social, discordUrl, announcement, status, memberName, preview } = loaderData;

  return (
    <>
      <a className="skip-link" href="#main">
        Skip to content
      </a>
      <NavigationProgress />
      <RevealOnScroll />

      <div className="site" inert={ageVerified ? undefined : true}>
        <SiteHeader memberName={memberName} />
        {preview ? (
          <div className="preview-banner" role="status">
            Preview: unpublished changes are shown. Visitors still see the published version. <a href="/admin/content">Back to editing</a>
          </div>
        ) : null}
        <main id="main" className="page" tabIndex={-1}>
          <Outlet />
        </main>
        <StatusStrip status={status} />
        <SiteFooter contactEmail={contactEmail} social={[{ label: "Discord", url: discordUrl ?? SITE.discord }, ...social]} />
        {announcement ? <AnnouncementBar announcement={announcement} /> : null}
      </div>

      {ageVerified ? null : <AgeGate />}
      <BrandIntro />
    </>
  );
}
