// Names, labels and permission rules the admin screens need in the browser
// as well as on the server. Nothing secret lives here: the server still checks
// every permission itself (see lib/auth.server.ts).

// ── Roles and what each may do ───────────────────────────────────────────────

export const ROLES = ["owner", "admin", "editor", "relations", "viewer"] as const;
export type Role = (typeof ROLES)[number];

export const ROLE_LABELS: Record<Role, string> = {
  owner: "Owner",
  admin: "Administrator",
  editor: "Editor",
  relations: "Business relations",
  viewer: "Viewer",
};

export const ROLE_NOTES: Record<Role, string> = {
  owner: "Everything, including other owners, restricted documents and the compliance switches.",
  admin: "Everything except managing owners, restricted documents and the compliance switches.",
  editor: "Products, news, announcements, FAQs, page text, media and tasks. Reads the journal. No inquiries, no users.",
  relations: "Business inquiries, contacts, vendors and tasks. Reads content and the journal.",
  viewer: "Can look at products, news, page text, tasks and the journal. Cannot change anything.",
};

export type Capability =
  | "content.read" // see products, news, FAQs, page text, media
  | "content.write" // change them
  | "inquiries.read" // read what people sent through the forms (private)
  | "inquiries.write" // change an inquiry's status, notes; delete
  | "users.manage" // add, change and disable accounts (never owners, unless an owner)
  | "members.manage" // see public member accounts; disable or delete them (private data)
  | "settings.manage" // contact details, social links, dashboard layout
  | "compliance.manage" // the "legal pages reviewed" and "sales authorized" switches
  | "activity.read" // the activity log
  | "export" // download backups
  | "tasks.read" // see company tasks
  | "tasks.write" // create, change and complete tasks
  | "journal.read" // read the company journal (entries marked "owners only" excepted)
  | "journal.write" // write and archive journal entries
  | "documents.read" // see and download company documents
  | "documents.write" // upload, change and archive documents
  | "documents.restricted" // documents marked restricted, and "owners only" journal entries
  | "contacts.read" // the private contact book and vendors
  | "contacts.write" // add and change contacts and vendors
  | "finance.read" // expenses, the startup budget, contributions and finance reports (private)
  | "finance.write" // record and change them
  | "operations.read" // assets, compliance tracker, risks and incidents (private)
  | "operations.write"; // record and change them

export const ROLE_CAPABILITIES: Record<Role, Capability[]> = {
  owner: [
    "content.read",
    "content.write",
    "inquiries.read",
    "inquiries.write",
    "users.manage",
    "members.manage",
    "settings.manage",
    "compliance.manage",
    "activity.read",
    "export",
    "tasks.read",
    "tasks.write",
    "journal.read",
    "journal.write",
    "documents.read",
    "documents.write",
    "documents.restricted",
    "contacts.read",
    "contacts.write",
    "finance.read",
    "finance.write",
    "operations.read",
    "operations.write",
  ],
  admin: [
    "content.read",
    "content.write",
    "inquiries.read",
    "inquiries.write",
    "users.manage",
    "members.manage",
    "settings.manage",
    "activity.read",
    "export",
    "tasks.read",
    "tasks.write",
    "journal.read",
    "journal.write",
    "documents.read",
    "documents.write",
    "contacts.read",
    "contacts.write",
    "finance.read",
    "finance.write",
    "operations.read",
    "operations.write",
  ],
  editor: ["content.read", "content.write", "tasks.read", "tasks.write", "journal.read"],
  relations: ["content.read", "inquiries.read", "inquiries.write", "tasks.read", "tasks.write", "journal.read", "contacts.read", "contacts.write"],
  viewer: ["content.read", "tasks.read", "journal.read"],
};

export function can(user: { role: Role; disabled: boolean }, capability: Capability): boolean {
  return !user.disabled && ROLE_CAPABILITIES[user.role].includes(capability);
}

// ── Inbox ────────────────────────────────────────────────────────────────────

export const INQUIRY_STATUSES = [
  "new",
  "reviewed",
  "contact_required",
  "in_progress",
  "awaiting_response",
  "completed",
  "archived",
  "spam",
] as const;
export type InquiryStatus = (typeof INQUIRY_STATUSES)[number];

export const INQUIRY_STATUS_LABELS: Record<InquiryStatus, string> = {
  new: "New",
  reviewed: "Reviewed",
  contact_required: "Contact required",
  in_progress: "In progress",
  awaiting_response: "Awaiting response",
  completed: "Completed",
  archived: "Archived",
  spam: "Spam",
};

/** Statuses that still need someone to act. */
export const INQUIRY_OPEN_STATUSES: readonly InquiryStatus[] = ["new", "reviewed", "contact_required", "in_progress", "awaiting_response"];

// ── Media ────────────────────────────────────────────────────────────────────

export const MEDIA_KINDS = ["logo", "product", "background", "graphic", "news", "other"] as const;
export type MediaKind = (typeof MEDIA_KINDS)[number];

export const MEDIA_KIND_LABELS: Record<MediaKind, string> = {
  logo: "Logo assets",
  product: "Product images",
  background: "Background images",
  graphic: "Website graphics",
  news: "News images",
  other: "Other and documents (PDF)",
};

export const MAX_UPLOAD_BYTES = 5 * 1024 * 1024;

// ── Dashboard ────────────────────────────────────────────────────────────────

export const DASHBOARD_PANELS = [
  { key: "inquiries", label: "New inquiries", needs: "inquiries.read" },
  { key: "catalog", label: "Catalog progress toward 51", needs: "content.read" },
  { key: "news", label: "Recent news", needs: "content.read" },
  { key: "checklist", label: "Launch checklist", needs: "content.read" },
  { key: "activity", label: "Recent activity", needs: "activity.read" },
] as const satisfies readonly { key: string; label: string; needs: Capability }[];

export type DashboardPanel = (typeof DASHBOARD_PANELS)[number]["key"];

export function enabledPanels(settings: Record<string, string>): DashboardPanel[] {
  const keys = DASHBOARD_PANELS.map((p) => p.key);
  if (!("dashboard_panels" in settings)) return keys;
  const chosen = settings.dashboard_panels.split(",").map((v) => v.trim());
  return keys.filter((key) => chosen.includes(key));
}
