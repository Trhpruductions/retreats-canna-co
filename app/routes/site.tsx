import { Outlet } from "react-router";

import type { Route } from "./+types/site";
import { AgeGate } from "~/components/AgeGate";
import { AnnouncementBar } from "~/components/AnnouncementBar";
import { BrandIntro } from "~/components/BrandIntro";
import { StatusStrip } from "~/components/StatusStrip";
import { NavigationProgress, RevealOnScroll } from "~/components/motion";
import { SiteFooter } from "~/components/SiteFooter";
import { SiteHeader } from "~/components/SiteHeader";
import { loadSiteChrome } from "~/lib/chrome.server";

/**
 * The frame around every public page: header, footer, the age check for
 * first-time visitors and the scroll animations.
 */
export async function loader({ request }: Route.LoaderArgs) {
  return loadSiteChrome(request);
}

export default function SiteLayout({ loaderData }: Route.ComponentProps) {
  const { ageVerified, contactEmail, social, announcement, status, memberName } = loaderData;

  return (
    <>
      <a className="skip-link" href="#main">
        Skip to content
      </a>
      <NavigationProgress />
      <RevealOnScroll />

      <div className="site" inert={ageVerified ? undefined : true}>
        <SiteHeader memberName={memberName} />
        <main id="main" className="page" tabIndex={-1}>
          <Outlet />
        </main>
        <StatusStrip status={status} />
        <SiteFooter contactEmail={contactEmail} social={social} />
        {announcement ? <AnnouncementBar announcement={announcement} /> : null}
      </div>

      {ageVerified ? null : <AgeGate />}
      <BrandIntro />
    </>
  );
}
