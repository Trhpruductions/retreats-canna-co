import { Link } from "react-router";
import { ArrowUpRight, LockKeyhole, UserRound } from "lucide-react";

import { Emblem, EMBLEM_ALT } from "~/components/Emblem";
import { FOOTER_NAV, SITE } from "~/lib/site";

export type SocialLink = { label: string; url: string };

type SiteFooterProps = {
  /** Public contact address, when the company has set one in Admin → Settings. */
  contactEmail?: string | null;
  /** Social profiles set in Admin → Settings. Empty ones are left out upstream. */
  social?: SocialLink[];
};

export function SiteFooter({ contactEmail, social = [] }: SiteFooterProps) {
  const year = new Date().getFullYear();

  return (
    <footer className="ftr">
      <hr className="rule-sunset" />
      <div className="container ftr__top">
        <div className="ftr__brand">
          <Link to="/" className="ftr__emblem-link" aria-label={`${SITE.name} home`}>
            <Emblem className="ftr__emblem" width={300} sizes="(min-width: 900px) 300px, 240px" alt={EMBLEM_ALT} />
          </Link>
          <p className="ftr__line">{SITE.brandLine}</p>
          <p className="ftr__fam">{SITE.communityLine}</p>
        </div>

        <nav className="ftr__nav" aria-label="Footer">
          {FOOTER_NAV.map((group) => (
            <div key={group.heading} className="ftr__col">
              <h2 className="ftr__heading">{group.heading}</h2>
              <ul className="ftr__list">
                {group.links.map((link) => (
                  <li key={`${group.heading}-${link.to}`}>
                    <Link to={link.to} className="ftr__link">
                      {link.label}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </nav>
      </div>

      <div className="container ftr__connect">
        <div className="ftr__contact">
          <h2 className="ftr__heading">Get in touch</h2>
          {contactEmail ? (
            <a className="ftr__mail" href={`mailto:${contactEmail}`}>
              {contactEmail}
            </a>
          ) : null}
          <p className="ftr__contact-links">
            <Link to="/contact" className="ftr__link">
              Contact form
            </Link>
            <Link to="/partnerships#inquiry" className="ftr__link">
              Partnership inquiries
            </Link>
          </p>
          {social.length ? (
            <ul className="ftr__social" aria-label="Social media">
              {social.map((item) => (
                <li key={item.url}>
                  <a className="ftr__social-link" href={item.url} target="_blank" rel="noopener noreferrer">
                    {item.label}
                    <ArrowUpRight aria-hidden="true" />
                    <span className="visually-hidden"> (opens in a new tab)</span>
                  </a>
                </li>
              ))}
            </ul>
          ) : null}
        </div>

        <a className="ftr__sister" href={SITE.sister.url} target="_blank" rel="noopener noreferrer">
          <span className="ftr__sister-kicker">Part of the Retreats family</span>
          <span className="ftr__sister-name">
            Visit {SITE.sister.name}
            <ArrowUpRight aria-hidden="true" />
          </span>
          <span className="ftr__sister-note">{SITE.sister.blurb}</span>
          <span className="visually-hidden"> (opens in a new tab)</span>
        </a>
      </div>

      <div className="container ftr__legal">
        <p className="ftr__notice">
          {SITE.name} is a brand in development. This website is for adults {SITE.minimumAge} and older and is for
          information only. No products are offered for sale here, and nothing on this site is an offer to sell, a claim
          of licensure, or medical advice.
        </p>
        <div className="ftr__bottom">
          <p>
            © {year} {SITE.name} All rights reserved.
          </p>
          <span className="ftr__logins">
            <Link to="/account/sign-in" className="ftr__login" rel="nofollow">
              <UserRound aria-hidden="true" />
              Member sign in
            </Link>
            <a href="/admin/login" className="ftr__login" rel="nofollow">
              <LockKeyhole aria-hidden="true" />
              Team login
            </a>
          </span>
          <p className="ftr__slogan brush">{SITE.slogan}</p>
        </div>
      </div>
    </footer>
  );
}
