// What the frame around every public page needs: whether this visitor has
// passed the age check, the contact details in the footer, the current
// announcement, and the token every form on the page carries.

import type { CompanyStatus } from "~/components/StatusStrip";
import { getCatalogSummary, getPublicSettings, listActiveAnnouncements, listPublishedNews } from "~/lib/data.server";
import { isAgeVerified } from "~/lib/http.server";
import { issueFormToken } from "~/lib/security.server";
import type { Announcement, SocialLink } from "~/lib/types";

export type SiteChrome = {
  ageVerified: boolean;
  contactEmail: string | null;
  social: SocialLink[];
  discordUrl: string | null;
  /** The newest announcement that is switched on, if any. */
  announcement: Announcement | null;
  /** Signed, timed token for the inquiry forms (see lib/security.server.ts). */
  formToken: string;
  /** The real numbers behind the development-status strip. */
  status: CompanyStatus;
};

export async function loadSiteChrome(request: Request): Promise<SiteChrome> {
  const [settings, announcements, formToken, catalog, latest] = await Promise.all([
    getPublicSettings(),
    listActiveAnnouncements(),
    issueFormToken(),
    getCatalogSummary(),
    listPublishedNews(1),
  ]);
  return {
    // The age check asks visitors to agree to the Terms and Privacy Policy, so
    // the legal pages must be readable before answering it.
    ageVerified: isAgeVerified(request) || new URL(request.url).pathname.startsWith("/legal"),
    contactEmail: settings.contactEmail,
    social: settings.social,
    discordUrl: settings.discordUrl,
    announcement: announcements[0] ?? null,
    formToken,
    status: {
      published: catalog.published,
      planned: catalog.planned,
      latest: latest[0] ? { title: latest[0].title, slug: latest[0].slug, publishedAt: latest[0].publishedAt } : null,
    },
  };
}
