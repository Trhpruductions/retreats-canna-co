import { useEffect, useRef, useState } from "react";
import { Link, NavLink, useLocation } from "react-router";
import { ArrowUpRight, ChevronDown, LockKeyhole, Menu, UserRound, X } from "lucide-react";

import { Emblem } from "~/components/Emblem";
import { MAIN_NAV, SITE, type NavItem } from "~/lib/site";

/**
 * The site header: emblem and name on the left, navigation with dropdowns,
 * the member account link, and the business inquiry button. Below 1100px the links move into a
 * full-screen menu opened by the menu button.
 */
export function SiteHeader({ memberName = null }: { memberName?: string | null }) {
  const location = useLocation();
  const [scrolled, setScrolled] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [openGroup, setOpenGroup] = useState<string | null>(null);
  const headerRef = useRef<HTMLElement>(null);
  const burgerRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);

  // Solid background once the page has scrolled away from the top.
  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 16);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  // Any navigation closes whatever is open.
  useEffect(() => {
    setMenuOpen(false);
    setOpenGroup(null);
  }, [location.pathname, location.hash]);

  // While the full-screen menu is open the page behind it must not scroll.
  useEffect(() => {
    document.documentElement.classList.toggle("is-menu-open", menuOpen);
    if (menuOpen) panelRef.current?.querySelector<HTMLElement>("a, button")?.focus();
    return () => document.documentElement.classList.remove("is-menu-open");
  }, [menuOpen]);

  // Escape closes; a click outside the header closes a dropdown.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      if (menuOpen) {
        setMenuOpen(false);
        burgerRef.current?.focus();
      }
      setOpenGroup(null);
    };
    const onPointer = (event: PointerEvent) => {
      if (!headerRef.current?.contains(event.target as Node)) setOpenGroup(null);
    };
    document.addEventListener("keydown", onKey);
    document.addEventListener("pointerdown", onPointer);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("pointerdown", onPointer);
    };
  }, [menuOpen]);

  // Keep keyboard focus inside the open menu.
  const trapFocus = (event: React.KeyboardEvent) => {
    if (event.key !== "Tab" || !panelRef.current) return;
    const items = Array.from(panelRef.current.querySelectorAll<HTMLElement>("a[href], button:not([disabled])"));
    if (!items.length) return;
    const first = items[0];
    const last = items[items.length - 1];
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  };

  const isGroupActive = (item: NavItem) =>
    [item.to, ...(item.children ?? []).map((c) => c.to)].some(
      (to) => location.pathname === to || location.pathname.startsWith(`${to}/`),
    );

  return (
    <header ref={headerRef} className="hdr" data-scrolled={scrolled || menuOpen ? "true" : "false"}>
      <div className="hdr__inner container">
        <Link to="/" className="brand" viewTransition>
          <Emblem className="brand__emblem" width={96} sizes="(min-width: 900px) 96px, 78px" priority />
          <span className="brand__name">
            <strong>Retreats</strong>
            <span> Canna Co.</span>
          </span>
          <span className="visually-hidden"> home</span>
        </Link>

        <nav className="nav" aria-label="Main">
          <ul className="nav__list">
            {MAIN_NAV.map((item) =>
              item.children ? (
                <li
                  key={item.label}
                  className="nav__item nav__item--group"
                  data-open={openGroup === item.label ? "true" : "false"}
                  onPointerEnter={(e) => e.pointerType === "mouse" && setOpenGroup(item.label)}
                  onPointerLeave={(e) => e.pointerType === "mouse" && setOpenGroup(null)}
                  onBlur={(e) => {
                    if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setOpenGroup(null);
                  }}
                >
                  <button
                    type="button"
                    className="nav__link nav__trigger"
                    aria-expanded={openGroup === item.label}
                    aria-controls={`nav-menu-${item.label}`}
                    data-active={isGroupActive(item) ? "true" : "false"}
                    onClick={() => setOpenGroup((g) => (g === item.label ? null : item.label))}
                  >
                    {item.label}
                    <ChevronDown aria-hidden="true" />
                  </button>
                  <div className="nav__menu" id={`nav-menu-${item.label}`}>
                    <ul className="nav__menu-list">
                      {item.children.map((child) => (
                        <li key={child.to}>
                          <NavLink to={child.to} className="nav__menu-link" viewTransition end>
                            <span className="nav__menu-label">{child.label}</span>
                            {child.note ? <span className="nav__menu-note">{child.note}</span> : null}
                          </NavLink>
                        </li>
                      ))}
                    </ul>
                  </div>
                </li>
              ) : (
                <li key={item.label} className="nav__item">
                  <NavLink to={item.to} className="nav__link" viewTransition>
                    {item.label}
                  </NavLink>
                </li>
              ),
            )}
          </ul>
        </nav>

        <div className="hdr__actions">
          <Link to={memberName ? "/account" : "/account/sign-in"} className="hdr__account" rel="nofollow">
            <UserRound aria-hidden="true" />
            <span className="hdr__account-label">{memberName ? memberName : "Sign in"}</span>
          </Link>
          <Link to="/partnerships#inquiry" className="btn btn--neon btn--sm hdr__cta" viewTransition>
            Business Inquiry
            <ArrowUpRight aria-hidden="true" />
          </Link>
          <button
            ref={burgerRef}
            type="button"
            className="hdr__burger"
            aria-expanded={menuOpen}
            aria-controls="site-menu"
            onClick={() => setMenuOpen((open) => !open)}
          >
            <span className="visually-hidden">{menuOpen ? "Close menu" : "Open menu"}</span>
            {menuOpen ? <X aria-hidden="true" /> : <Menu aria-hidden="true" />}
          </button>
        </div>
      </div>

      <div
        ref={panelRef}
        id="site-menu"
        className="mnav"
        role="dialog"
        aria-modal="true"
        aria-label="Site menu"
        hidden={!menuOpen}
        onKeyDown={trapFocus}
      >
        <div className="mnav__inner container">
          <ul className="mnav__list">
            {MAIN_NAV.map((item, index) => (
              <li key={item.label} className="mnav__item" style={{ "--i": index } as React.CSSProperties}>
                {item.children ? (
                  <>
                    <p className="mnav__group">{item.label}</p>
                    <ul className="mnav__sub">
                      {item.children.map((child) => (
                        <li key={child.to}>
                          <NavLink to={child.to} className="mnav__sublink" end>
                            {child.label}
                          </NavLink>
                        </li>
                      ))}
                    </ul>
                  </>
                ) : (
                  <NavLink to={item.to} className="mnav__link">
                    {item.label}
                  </NavLink>
                )}
              </li>
            ))}
          </ul>
          <div className="mnav__foot">
            <Link to="/partnerships#inquiry" className="btn btn--neon btn--block">
              Business Inquiry
              <ArrowUpRight aria-hidden="true" />
            </Link>
            <Link to={memberName ? "/account" : "/account/sign-in"} className="btn btn--glass btn--block" rel="nofollow">
              <UserRound aria-hidden="true" />
              {memberName ? `Your account (${memberName})` : "Sign in or create an account"}
            </Link>
            {/* The admin area is a separate app: a full page load, not client navigation. */}
            <a href="/admin/login" className="mnav__team" rel="nofollow">
              <LockKeyhole aria-hidden="true" />
              Team login
            </a>
            <p className="mnav__slogan brush">{SITE.slogan}</p>
          </div>
        </div>
      </div>
    </header>
  );
}
