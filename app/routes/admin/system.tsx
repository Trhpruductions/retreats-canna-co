// /admin/system: the monitoring dashboard. Every light comes from a real check
// run when the page opens (lib/health.server.ts); every count comes from the
// recorded events (error_events, email_events, auth_events). Owners and admins.

import { Form, useNavigation } from "react-router";

import type { Route } from "./+types/system";
import { AdminPage, Badge, EmptyState, formatDateTime, Panel } from "~/components/admin/ui";
import { assertCan, actorFrom } from "~/lib/auth.server";
import { all, first, migrationStatus, run } from "~/lib/db.server";
import { buildInfo, runChecks, CHECKS, type Light } from "~/lib/health.server";
import { incidentReport } from "~/lib/incident";
import { environment } from "~/lib/log.server";

type ErrorRow = {
  id: number;
  severity: string;
  category: string;
  message: string;
  location: string;
  endpoint: string;
  method: string;
  status: number | null;
  environment: string;
  stack: string;
  context: string;
  root_cause: string;
  count: number;
  first_seen: string;
  last_seen: string;
  last_request_id: string;
};

const since = (hours: number) => new Date(Date.now() - hours * 3600_000).toISOString();

export async function loader({ context }: Route.LoaderArgs) {
  const user = actorFrom(context);
  assertCan(user, "settings.manage");
  const health = await runChecks(CHECKS, true);
  const errors = await all<ErrorRow>(
    `SELECT * FROM error_events WHERE last_seen > ? ORDER BY CASE severity WHEN 'critical' THEN 0 WHEN 'error' THEN 1 ELSE 2 END, last_seen DESC LIMIT 60`,
    since(24 * 7),
  );
  const errorCounts = await all<{ category: string; severity: string; n: number; c: number }>(
    "SELECT category, severity, COUNT(*) n, SUM(count) c FROM error_events WHERE last_seen > ? GROUP BY category, severity",
    since(24),
  );
  const emailCounts = await all<{ kind: string; status: string; n: number }>(
    "SELECT kind, status, COUNT(*) n FROM email_events WHERE created_at > ? GROUP BY kind, status ORDER BY kind",
    since(24 * 7),
  );
  const emailRecent = await all<{ created_at: string; kind: string; recipient: string; transport: string; status: string; error_code: string; error_detail: string; request_id: string }>(
    "SELECT created_at, kind, recipient, transport, status, error_code, error_detail, request_id FROM email_events ORDER BY id DESC LIMIT 15",
  );
  const authCounts = await all<{ account_type: string; event: string; outcome: string; n: number }>(
    "SELECT account_type, event, outcome, COUNT(*) n FROM auth_events WHERE created_at > ? GROUP BY account_type, event, outcome ORDER BY account_type, event",
    since(24 * 7),
  );
  const authRecentFails = await all<{ created_at: string; account_type: string; event: string; detail: string; request_id: string }>(
    "SELECT created_at, account_type, event, detail, request_id FROM auth_events WHERE outcome = 'fail' ORDER BY id DESC LIMIT 12",
  );
  const migrations = await migrationStatus();
  const dbErrors = await first<{ n: number }>("SELECT COUNT(*) n FROM error_events WHERE category IN ('database','migration') AND last_seen > ?", since(24 * 7));
  const tables = await first<{ n: number }>("SELECT COUNT(*) n FROM sqlite_master WHERE type = 'table'");
  const criticalHour = await first<{ n: number }>("SELECT COUNT(*) n FROM error_events WHERE severity = 'critical' AND last_seen > ?", since(1));
  return {
    health,
    errors,
    errorCounts,
    emailCounts,
    emailRecent,
    authCounts,
    authRecentFails,
    migrations,
    dbErrors: dbErrors?.n ?? 0,
    tables: tables?.n ?? 0,
    build: buildInfo(),
    env: environment(),
    releaseReady: health.status !== "red" && (criticalHour?.n ?? 0) === 0,
    criticalHour: criticalHour?.n ?? 0,
  };
}

export async function action({ request, context }: Route.ActionArgs) {
  const user = actorFrom(context);
  assertCan(user, "settings.manage");
  const form = await request.formData();
  if (form.get("intent") === "clear-resolved") {
    // Errors not seen for 24 hours are considered resolved.
    await run("DELETE FROM error_events WHERE last_seen < ?", since(24));
  }
  if (form.get("intent") === "dismiss") {
    await run("DELETE FROM error_events WHERE id = ?", Number(form.get("id")) || 0);
  }
  return null;
}

const TONE: Record<Light, "green" | "gold" | "red"> = { green: "green", yellow: "gold", red: "red" };
const LABEL: Record<Light, string> = { green: "Operational", yellow: "Warning", red: "Failure" };
const sevTone = (s: string) => (s === "critical" ? "red" : s === "error" ? "red" : "gold") as "red" | "gold";

function Light({ status }: { status: Light }) {
  return <Badge tone={TONE[status]}>{status === "green" ? "● " : status === "yellow" ? "▲ " : "✖ "}{LABEL[status]}</Badge>;
}

function Count({ label, value, tone }: { label: string; value: number; tone?: "red" | "gold" }) {
  return (
    <div className="adm-sys-stat">
      <p className={`adm-count${tone && value > 0 ? ` adm-count--${tone}` : ""}`}>{value}</p>
      <p className="adm-sub">{label}</p>
    </div>
  );
}

export default function System({ loaderData }: Route.ComponentProps) {
  const d = loaderData;
  const busy = useNavigation().state !== "idle";
  const sumErr = (pred: (r: (typeof d.errorCounts)[number]) => boolean) => d.errorCounts.filter(pred).reduce((a, r) => a + r.n, 0);
  const email = (kind: string | null, status: string) => d.emailCounts.filter((r) => (kind ? r.kind === kind : true) && r.status === status).reduce((a, r) => a + r.n, 0);
  const auth = (type: string | null, event: string, outcome: string) =>
    d.authCounts.filter((r) => (type ? r.account_type === type : true) && r.event === event && r.outcome === outcome).reduce((a, r) => a + r.n, 0);

  return (
    <AdminPage
      title="System"
      description={`Live checks run when this page opens. Environment: ${d.env}. Build ${d.build.commit} (${d.build.branch}).`}
    >
      <Panel title="System status" aside={<Light status={d.health.status} />}>
        <div className="adm-table-wrap">
          <table className="adm-table">
            <thead>
              <tr>
                <th scope="col">Part</th>
                <th scope="col">Status</th>
                <th scope="col">What was checked</th>
                <th scope="col">Time</th>
              </tr>
            </thead>
            <tbody>
              {d.health.checks.map((c) => (
                <tr key={c.name}>
                  <td style={{ textTransform: "capitalize" }}>{c.name}</td>
                  <td>
                    <Light status={c.status} />
                    <span className="adm-sub">{c.summary}</span>
                  </td>
                  <td>
                    <ul className="adm-sys-list">
                      {c.details.map((x) => (
                        <li key={x}>{x}</li>
                      ))}
                    </ul>
                  </td>
                  <td>{c.ms} ms</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <Form method="get">
          <button type="submit" className="adm-btn" disabled={busy}>{busy ? "Checking…" : "Run the checks again"}</button>
        </Form>
      </Panel>

      <div className="adm-grid adm-grid--2">
        <Panel title="Error monitor (24 h)">
          <div className="adm-sys-stats">
            <Count label="critical" value={sumErr((r) => r.severity === "critical")} tone="red" />
            <Count label="errors" value={sumErr((r) => r.severity === "error")} tone="red" />
            <Count label="warnings" value={sumErr((r) => r.severity === "warning")} tone="gold" />
            <Count label="auth" value={sumErr((r) => ["auth", "session", "token"].includes(r.category))} />
            <Count label="email / SMTP" value={sumErr((r) => ["email", "smtp"].includes(r.category))} tone="red" />
            <Count label="database" value={sumErr((r) => ["database", "migration"].includes(r.category))} tone="red" />
            <Count label="failed API calls" value={sumErr((r) => r.category === "api" || (r.category === "http" && r.severity !== "warning"))} />
            <Count label="browser" value={sumErr((r) => r.category === "frontend")} />
          </div>
        </Panel>
        <Panel title="Release monitor" aside={<Badge tone={d.releaseReady ? "green" : "red"}>{d.releaseReady ? "Ready" : "Blocked"}</Badge>}>
          <ul className="adm-sys-list">
            <li>Commit: <code>{d.build.commit}</code>{d.build.dirty ? " (built with uncommitted changes)" : ""}</li>
            <li>Branch: {d.build.branch}</li>
            <li>Built: {d.build.builtAt === "unknown" ? "unknown" : formatDateTime(d.build.builtAt)}</li>
            <li>Environment: {d.env}</li>
            <li>Critical errors in the last hour: {d.criticalHour}</li>
            <li>Full release gate (build, types, tests, sign-in and email end-to-end): run <code>npm run release:check</code></li>
          </ul>
        </Panel>
      </div>

      <div className="adm-grid adm-grid--2">
        <Panel title="Email monitor (7 days)">
          <div className="adm-sys-stats">
            <Count label="sent" value={email(null, "sent")} />
            <Count label="failed" value={email(null, "failed")} tone="red" />
            <Count label="verification sent" value={email("verify", "sent")} />
            <Count label="reset sent" value={email("reset", "sent")} />
            <Count label="form alerts sent" value={email("inquiry", "sent")} />
          </div>
          {d.emailRecent.length ? (
            <ul className="adm-sys-list">
              {d.emailRecent.map((e, i) => (
                <li key={i}>
                  <Badge tone={e.status === "sent" ? "green" : "red"}>{e.status}</Badge> {e.kind} → {e.recipient} via {e.transport}
                  {e.error_code ? ` (${e.error_code})` : ""} · {formatDateTime(e.created_at)}
                  {e.request_id ? <span className="adm-sub"> · request {e.request_id}</span> : null}
                </li>
              ))}
            </ul>
          ) : (
            <p className="adm-sub">No email recorded yet.</p>
          )}
        </Panel>
        <Panel title="Sign-in monitor (7 days)">
          <div className="adm-sys-stats">
            <Count label="registrations" value={auth("member", "register", "ok")} />
            <Count label="failed registrations" value={auth("member", "register", "fail")} tone="gold" />
            <Count label="verified" value={auth("member", "verify", "ok")} />
            <Count label="bad/expired links" value={auth(null, "verify", "fail") + auth(null, "reset", "fail")} tone="gold" />
            <Count label="sign-ins" value={auth(null, "login_code", "ok")} />
            <Count label="failed passwords" value={auth(null, "login", "fail")} tone="gold" />
            <Count label="failed codes" value={auth(null, "login_code", "fail")} tone="gold" />
            <Count label="resets requested" value={auth(null, "reset_request", "ok")} />
            <Count label="resets completed" value={auth(null, "reset", "ok")} />
          </div>
          {d.authRecentFails.length ? (
            <ul className="adm-sys-list">
              {d.authRecentFails.map((a, i) => (
                <li key={i}>
                  {formatDateTime(a.created_at)} · {a.account_type} {a.event}: {a.detail || "failed"}
                  {a.request_id ? <span className="adm-sub"> · request {a.request_id}</span> : null}
                </li>
              ))}
            </ul>
          ) : null}
        </Panel>
      </div>

      <Panel title="Database monitor" aside={<Light status={d.migrations.missing.length ? "red" : d.dbErrors ? "yellow" : "green"} />}>
        <ul className="adm-sys-list">
          <li>Schema steps applied: {d.migrations.applied.length} of {d.migrations.expected.length}{d.migrations.missing.length ? ` (missing: ${d.migrations.missing.join(", ")})` : ""}</li>
          <li>Tables: {d.tables}</li>
          <li>Database errors in the last 7 days: {d.dbErrors}</li>
        </ul>
      </Panel>

      <Panel
        title="Recent errors (7 days, grouped)"
        aside={
          <Form method="post">
            <input type="hidden" name="intent" value="clear-resolved" />
            <button type="submit" className="adm-btn adm-btn--sm adm-btn--quiet">Clear errors not seen for 24 h</button>
          </Form>
        }
      >
        {d.errors.length ? (
          <div className="adm-sys-errors">
            {d.errors.map((e) => (
              <details key={e.id} className="adm-sys-error">
                <summary>
                  <Badge tone={sevTone(e.severity)}>{e.severity}</Badge> <strong>{e.category}</strong> · {e.message.slice(0, 140)}
                  <span className="adm-sub">
                    {" "}
                    ×{e.count} · last {formatDateTime(e.last_seen)}
                    {e.endpoint ? ` · ${e.method} ${e.endpoint}` : ""}
                  </span>
                </summary>
                <pre className="adm-sys-pre">
                  {incidentReport({
                    severity: e.severity,
                    category: e.category,
                    message: e.message,
                    endpoint: e.endpoint,
                    method: e.method,
                    status: e.status,
                    location: e.location,
                    rootCause: e.root_cause,
                    count: e.count,
                    firstSeen: e.first_seen,
                    lastSeen: e.last_seen,
                    requestId: e.last_request_id,
                    environment: e.environment,
                  })}
                </pre>
                {e.stack ? <pre className="adm-sys-pre">{e.stack}</pre> : null}
                {e.context && e.context !== "{}" ? <pre className="adm-sys-pre">{e.context}</pre> : null}
                <Form method="post">
                  <input type="hidden" name="intent" value="dismiss" />
                  <input type="hidden" name="id" value={e.id} />
                  <button type="submit" className="adm-btn adm-btn--sm adm-btn--quiet">Mark fixed</button>
                </Form>
              </details>
            ))}
          </div>
        ) : (
          <EmptyState title="No errors recorded in the last 7 days." />
        )}
      </Panel>
    </AdminPage>
  );
}
