// The frame around every admin screen except sign-in and setup.
// Its middleware runs before any admin loader or action: nobody who is not
// signed in gets past it, and each screen then checks its own permission.

import { useEffect, useState } from "react";
import { Form, Link, NavLink, Outlet, redirect, useLocation } from "react-router";
import {
  Activity,
  BookOpen,
  BookUser,
  Boxes,
  DatabaseBackup,
  Calculator,
  CalendarDays,
  ShieldCheck,
  Gauge,
  Crown,
  Sparkles,
  Building2,
  Scale,
  AlertTriangle,
  HandCoins,
  PiggyBank,
  Receipt,
  FileText,
  FolderLock,
  FolderTree,
  HelpCircle,
  Image,
  Inbox,
  LayoutDashboard,
  ListChecks,
  LogOut,
  Mail,
  Megaphone,
  Menu,
  Newspaper,
  Package,
  History,
  PenLine,
  Search,
  Settings,
  Truck,
  UserCircle,
  Users,
  UsersRound,
  X,
} from "lucide-react";

import type { Route } from "./+types/layout";
import { Emblem } from "~/components/Emblem";
import { can, ROLE_LABELS, type Capability } from "~/lib/admin/labels";
import { countNewInquiries } from "~/lib/admin/inbox.server";
import { actorFrom, adminUserContext, requireUser } from "~/lib/auth.server";
import { isAccountPath, twoStepRequired } from "~/lib/twofactor.server";
import { SITE } from "~/lib/site";

import "~/styles/admin.css";

export const middleware: Route.MiddlewareFunction[] = [
  async ({ request, context }) => {
    const user = await requireUser(request);
    // Before anything else: a password someone else chose must be replaced,
    // and every team account must have two-step sign-in (Authy) on.
    const onAccountPage = isAccountPath(new URL(request.url).pathname);
    if (!onAccountPage && (user.mustChangePassword || (twoStepRequired(user.role) && !user.twoStepEnabled))) {
      throw redirect("/admin/account?required=1");
    }
    context.set(adminUserContext, user);
  },
];

export async function loader({ context }: Route.LoaderArgs) {
  const user = actorFrom(context);
  return {
    user: { name: user.name, email: user.email, role: user.role, roleLabel: ROLE_LABELS[user.role] },
    newInquiries: can(user, "inquiries.read") ? await countNewInquiries(user) : 0,
  };
}

export function meta() {
  return [{ title: `Admin | ${SITE.name}` }, { name: "robots", content: "noindex, nofollow" }];
}

type NavEntry = { to: string; label: string; icon: typeof Package; needs: Capability; end?: boolean; badge?: boolean };

const NAV: { group: string; items: NavEntry[] }[] = [
  {
    group: "Overview",
    items: [
      { to: "/admin", label: "Dashboard", icon: LayoutDashboard, needs: "content.read", end: true },
      { to: "/admin/executive", label: "Executive Command Center", icon: Crown, needs: "content.read" },
      { to: "/admin/ai", label: "AI Intelligence Center", icon: Sparkles, needs: "content.read" },
    ],
  },
  {
    group: "Company",
    items: [
      { to: "/admin/company", label: "Company records", icon: Building2, needs: "content.read" },
      { to: "/admin/tasks", label: "Tasks", icon: ListChecks, needs: "tasks.read" },
      { to: "/admin/journal", label: "Journal", icon: BookOpen, needs: "journal.read" },
      { to: "/admin/documents", label: "Documents", icon: FolderLock, needs: "documents.read" },
      { to: "/admin/contacts", label: "Contacts", icon: BookUser, needs: "contacts.read" },
      { to: "/admin/vendors", label: "Vendors", icon: Truck, needs: "contacts.read" },
    ],
  },
  {
    group: "Products",
    items: [
      { to: "/admin/products", label: "Products", icon: Package, needs: "content.read" },
      { to: "/admin/categories", label: "Categories", icon: FolderTree, needs: "content.read" },
    ],
  },
  {
    group: "Website content",
    items: [
      { to: "/admin/content", label: "Page text", icon: PenLine, needs: "content.read" },
      { to: "/admin/seo", label: "Search & sharing", icon: Search, needs: "content.read" },
      { to: "/admin/history", label: "Content history", icon: History, needs: "content.read" },
      { to: "/admin/news", label: "News", icon: Newspaper, needs: "content.read" },
      { to: "/admin/announcements", label: "Announcements", icon: Megaphone, needs: "content.read" },
      { to: "/admin/faqs", label: "FAQs", icon: HelpCircle, needs: "content.read" },
      { to: "/admin/media", label: "Media", icon: Image, needs: "content.read" },
    ],
  },
  {
    group: "Business",
    items: [
      { to: "/admin/inbox", label: "Inquiries", icon: Inbox, needs: "inquiries.read", badge: true },
      { to: "/admin/launch-list", label: "Launch list", icon: Mail, needs: "inquiries.read" },
      { to: "/admin/members", label: "Members", icon: UsersRound, needs: "members.manage" },
    ],
  },
  {
    group: "Operations",
    items: [
      { to: "/admin/calendar", label: "Calendar", icon: CalendarDays, needs: "tasks.read" },
      { to: "/admin/assets", label: "Assets", icon: Boxes, needs: "operations.read" },
      { to: "/admin/compliance-center", label: "Command Center", icon: Gauge, needs: "operations.read" },
      { to: "/admin/legal", label: "Legal research", icon: Scale, needs: "operations.read" },
      { to: "/admin/compliance", label: "Compliance tracker", icon: ShieldCheck, needs: "operations.read" },
      { to: "/admin/risks", label: "Risks & incidents", icon: AlertTriangle, needs: "operations.read" },
    ],
  },
  {
    group: "Finance",
    items: [
      { to: "/admin/finance", label: "Overview", icon: PiggyBank, needs: "finance.read" },
      { to: "/admin/expenses", label: "Expenses", icon: Receipt, needs: "finance.read" },
      { to: "/admin/budget", label: "Startup budget", icon: Calculator, needs: "finance.read" },
      { to: "/admin/contributions", label: "Contributions", icon: HandCoins, needs: "finance.read" },
    ],
  },
  {
    group: "Administration",
    items: [
      { to: "/admin/users", label: "Users", icon: Users, needs: "users.manage" },
      { to: "/admin/settings", label: "Settings", icon: Settings, needs: "settings.manage" },
      { to: "/admin/system", label: "System", icon: Activity, needs: "settings.manage" },
      { to: "/admin/backups", label: "Backups", icon: DatabaseBackup, needs: "export" },
      { to: "/admin/activity", label: "Activity log", icon: Activity, needs: "activity.read" },
      { to: "/admin/account", label: "My account", icon: UserCircle, needs: "content.read" },
    ],
  },
];

export default function AdminLayout({ loaderData }: Route.ComponentProps) {
  const { user, newInquiries } = loaderData;
  const location = useLocation();
  const [open, setOpen] = useState(false);

  useEffect(() => setOpen(false), [location.pathname]);

  return (
    <div className="adm">
      <aside className="adm-side" data-open={open ? "true" : "false"}>
        <div className="adm-side__top">
          <Link to="/admin" className="adm-brand">
            <Emblem width={52} />
            <span>
              <strong>Retreats</strong>
              <span>Admin</span>
            </span>
          </Link>
          <button
            type="button"
            className="adm-side__toggle"
            aria-expanded={open}
            aria-controls="adm-nav"
            onClick={() => setOpen((v) => !v)}
          >
            <span className="visually-hidden">{open ? "Close menu" : "Open menu"}</span>
            {open ? <X aria-hidden="true" /> : <Menu aria-hidden="true" />}
          </button>
        </div>

        <nav id="adm-nav" className="adm-nav" aria-label="Admin">
          {NAV.map(({ group, items }) => {
            const visible = items.filter((item) => can({ role: user.role, disabled: false }, item.needs));
            if (!visible.length) return null;
            return (
              <div key={group}>
                <p className="adm-nav__group">{group}</p>
                {visible.map((item) => (
                  <NavLink key={item.to} to={item.to} end={item.end} className="adm-nav__link">
                    <item.icon aria-hidden="true" />
                    {item.label}
                    {item.badge && newInquiries > 0 ? (
                      <span className="adm-nav__count">
                        {newInquiries}
                        <span className="visually-hidden"> new</span>
                      </span>
                    ) : null}
                  </NavLink>
                ))}
              </div>
            );
          })}
          <p className="adm-nav__group">Website</p>
          <a href="/" className="adm-nav__link" target="_blank" rel="noopener noreferrer">
            <FileText aria-hidden="true" />
            View the website
            <span className="visually-hidden"> (opens in a new tab)</span>
          </a>
        </nav>

        <div className="adm-side__foot">
          <div className="adm-side__user">{user.name}</div>
          <div>{user.roleLabel}</div>
          <Form method="post" action="/admin/logout">
            <button type="submit" className="adm-btn adm-btn--sm">
              <LogOut aria-hidden="true" />
              Sign out
            </button>
          </Form>
        </div>
      </aside>

      <main className="adm-main" id="main">
        <Outlet />
      </main>
    </div>
  );
}

export function ErrorBoundary({ error }: Route.ErrorBoundaryProps) {
  const forbidden = error instanceof Response ? error.status === 403 : (error as { status?: number })?.status === 403;
  return (
    <div className="adm-auth">
      <div className="adm-auth__card">
        <h1 className="adm-auth__title">{forbidden ? "Not allowed" : "Something went wrong"}</h1>
        <p className="adm-auth__text">
          {forbidden
            ? "Your role does not include this part of the admin area. Ask an owner if you need access."
            : "This screen could not be shown. Try again, or go back to the dashboard."}
        </p>
        <p className="adm-auth__foot">
          <a href="/admin">Back to the dashboard</a>
        </p>
      </div>
    </div>
  );
}
