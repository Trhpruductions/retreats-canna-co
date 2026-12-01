// A plain-text incident report for one error group: what broke, where, when,
// the request id to find it in the logs, the likely cause and what to do.
// Shared by the System page (copy button) and the dev-stack scripts.

export type IncidentInput = {
  severity: string;
  category: string;
  message: string;
  endpoint: string;
  method: string;
  status: number | null;
  location: string;
  rootCause: string;
  count: number;
  firstSeen: string;
  lastSeen: string;
  requestId: string;
  environment: string;
};

const SYSTEM: Record<string, string> = {
  smtp: "Email",
  email: "Email",
  database: "Database",
  migration: "Database",
  auth: "Authentication",
  session: "Authentication",
  token: "Authentication",
  render: "Website pages",
  server: "Server",
  http: "Server",
  frontend: "Browser",
  api: "Browser → server requests",
  config: "Configuration",
};

const ACTION: Record<string, string> = {
  smtp: "Check SMTP_USER / SMTP_PASS (Gmail app password). Locally, start Mailpit with npm run dev:stack. Then open /health/email.",
  email: "Open /health/email. Check the email settings and the email provider.",
  database: "Open /health/database. Check the query and the schema steps (migrations).",
  migration: "A schema step failed. Restore the last backup if data looks wrong, fix the migration, and redeploy.",
  config: "Run npm run env:check (and npm run env:check:prod) and set the missing setting.",
  render: "Open the page with the request id below; the stack trace is on the System page.",
  frontend: "Reproduce in a browser with the developer console open on the page named below.",
};

export function incidentReport(e: IncidentInput): string {
  const line = "========================================";
  const critical = e.severity === "critical";
  return [
    line,
    `${critical ? "CRITICAL INCIDENT" : e.severity === "error" ? "ERROR" : "WARNING"}`,
    line,
    "",
    `SYSTEM: ${SYSTEM[e.category] ?? e.category}`,
    `COMPONENT: ${e.endpoint ? `${e.method} ${e.endpoint}`.trim() : e.location || e.category}`,
    `STATUS: ${critical || e.severity === "error" ? "FAILED" : "DEGRADED"}${e.status ? ` (HTTP ${e.status})` : ""}`,
    "",
    `TIME: ${e.lastSeen} (first seen ${e.firstSeen}, ${e.count} time${e.count === 1 ? "" : "s"})`,
    `REQUEST ID: ${e.requestId || "n/a"}`,
    `ENVIRONMENT: ${e.environment}`,
    "",
    "ERROR:",
    e.message,
    "",
    "ROOT CAUSE:",
    e.rootCause || "Not identified automatically. See the stack trace and the request's log lines.",
    "",
    "LOCATION:",
    e.location || "n/a",
    "",
    "RECOMMENDED ACTION:",
    ACTION[e.category] ?? "Look up the request id in the logs (npm run dev:logs -- --request <id>, or wrangler tail in production).",
    "",
    `RELEASE STATUS: ${critical ? "BLOCKED" : "REVIEW"}`,
    line,
  ].join("\n");
}
