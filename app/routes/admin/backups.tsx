// /admin/backups: make, verify, download, upload and restore backups, and
// export single modules. Downloading and restoring are for owners, with the
// password; restoring also needs RESTORE typed and makes a checkpoint first.

import { data, Form, redirect, useNavigation, useSearchParams } from "react-router";
import { Download, ShieldCheck } from "lucide-react";

import type { Route } from "./+types/backups";
import { AdminPage, Badge, Checkbox, EmptyState, Flash, formatDateTime, Panel, SelectField, TextField } from "~/components/admin/ui";
import { confirmOwnPassword } from "~/lib/admin/people.server";
import {
  createBackup,
  deleteBackup,
  getBackup,
  importBackupFile,
  listBackups,
  MODULES,
  NOT_RESTORED,
  restoreBackup,
  verifyStoredBackup,
} from "~/lib/admin/backup.server";
import { idOrNull } from "~/lib/admin/forms";
import { bringBackOffsite, copyOffsiteNow, listOffsite } from "~/lib/admin/offsite.server";
import { actorFrom, assertCan, recordActivity, signOut } from "~/lib/auth.server";

const MAX_UPLOAD = 60 * 1024 * 1024;

export async function loader({ context }: Route.LoaderArgs) {
  const user = actorFrom(context);
  assertCan(user, "export");
  return {
    backups: await listBackups(user),
    offsite: await listOffsite(user),
    isOwner: user.role === "owner",
    modules: Object.entries(MODULES).map(([value, m]) => ({ value, label: m.label })),
    notRestored: NOT_RESTORED,
  };
}

type Result = { errors?: Record<string, string>; message?: string; problems?: string[]; details?: string[]; verifiedId?: number };

export async function action({ request, context }: Route.ActionArgs) {
  const user = actorFrom(context);
  assertCan(user, "export");
  const type = request.headers.get("Content-Type") ?? "";
  if (type.startsWith("multipart/form-data") && Number(request.headers.get("Content-Length") ?? "0") > MAX_UPLOAD) {
    return data<Result>({ errors: { file: "That file is larger than 60 MB." } }, { status: 413 });
  }
  const form = await request.formData();
  const intent = form.get("intent");
  const id = idOrNull(form.get("id"));
  const fail = (errors: Record<string, string>, status = 400) => data<Result>({ errors }, { status });

  if (intent === "create") {
    const b = await createBackup(user, "manual", { includeFiles: form.get("includeFiles") === "on", label: String(form.get("label") ?? "") });
    await recordActivity(request, user, "backup", "backup", String(b.id), `Made backup #${b.id}${b.includesFiles ? " (complete, with files)" : " (records only)"}.`);
    return redirect(`/admin/backups?made=${b.id}`);
  }
  if (intent === "verify" && id) {
    const r = await verifyStoredBackup(request, user, id);
    return data<Result>(r.ok ? { message: `Backup #${id} is intact.`, details: r.details, verifiedId: id } : { problems: r.problems, verifiedId: id });
  }
  // Everything below is for owners, with the password.
  if (user.role !== "owner") return fail({ form: "Only an owner can download, upload, restore or delete backups." }, 403);
  if (intent === "delete" && id) {
    const b = await getBackup(id);
    if (b && b.kind !== "manual" && b.kind !== "uploaded") return fail({ form: "Automatic backups and checkpoints are removed automatically." });
    await deleteBackup(request, user, id);
    return redirect("/admin/backups?deleted=1");
  }
  if (intent === "offsite-copy" && id) {
    const r = await copyOffsiteNow(request, user, id);
    if (!r.ok) return fail({ form: r.error });
    return redirect("/admin/backups?offsite=1");
  }
  const confirmed = await confirmOwnPassword(user, String(form.get("password") ?? ""));
  if (!confirmed.ok) return fail({ [`password-${intent}-${id ?? ""}`]: confirmed.message, password: confirmed.message });
  if (intent === "offsite-back") {
    const r = await bringBackOffsite(request, user, Number(form.get("copyId")));
    if (!r.ok) return fail({ form: r.error });
    return redirect(`/admin/backups?uploaded=${r.backupId}`);
  }

  if (intent === "upload") {
    const file = form.get("file");
    if (!(file instanceof File) || !file.size) return fail({ file: "Choose a backup file (.json.gz)." });
    const r = await importBackupFile(request, user, new Uint8Array(await file.arrayBuffer()), file.name);
    if (!r.ok) return data<Result>({ problems: r.problems }, { status: 400 });
    return redirect(`/admin/backups?uploaded=${r.id}`);
  }
  if (intent === "restore" && id) {
    if (String(form.get("confirm") ?? "").trim() !== "RESTORE") return fail({ [`confirm-${id}`]: "Type RESTORE in capitals to confirm." });
    const r = await restoreBackup(request, user, id);
    if (!r.ok) return fail({ form: r.error });
    // Everyone (including you) has been signed out.
    return redirect(`/admin/login?restored=${id}&checkpoint=${r.checkpointId}`, { headers: { "Set-Cookie": await signOut(request) } });
  }
  return fail({ form: "Unknown request." });
}

const KIND: Record<string, { label: string; tone: "green" | "gold" | "blue" | "neutral" }> = {
  manual: { label: "Manual", tone: "blue" },
  automatic: { label: "Automatic (daily)", tone: "neutral" },
  checkpoint: { label: "Recovery checkpoint", tone: "gold" },
  uploaded: { label: "Uploaded file", tone: "blue" },
};
const size = (bytes: number) => (bytes > 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`);

export default function Backups({ loaderData: d, actionData }: Route.ComponentProps) {
  const [params] = useSearchParams();
  const busy = useNavigation().state === "submitting";
  const r = actionData as Result | undefined;
  return (
    <AdminPage
      title="Backups & recovery"
      description="Every backup is compressed, fingerprinted and listed here. A backup is only trusted once it verifies; restoring always saves a recovery checkpoint first."
    >
      {params.get("made") ? <Flash kind="ok">Backup #{params.get("made")} made and verified.</Flash> : null}
      {params.get("uploaded") ? <Flash kind="ok">The file checked out and is listed as backup #{params.get("uploaded")}. You can restore it below.</Flash> : null}
      {params.get("deleted") ? <Flash kind="ok">Backup deleted.</Flash> : null}
      {params.get("error") ? <Flash kind="error">{params.get("error")}</Flash> : null}
      {r?.errors?.form ? <Flash kind="error">{r.errors.form}</Flash> : null}
      {r?.errors?.password && !Object.keys(r.errors).some((k) => k.startsWith("password-")) ? <Flash kind="error">{r.errors.password}</Flash> : null}
      {r?.message ? (
        <Flash kind="ok">
          {r.message}
          {r.details?.map((x) => <span key={x} className="adm-sub" style={{ display: "block", overflowWrap: "anywhere" }}>{x}</span>)}
        </Flash>
      ) : null}
      {r?.problems ? (
        <Flash kind="error">
          The backup did NOT pass its check:
          {r.problems.map((x) => <span key={x} style={{ display: "block" }}>{x}</span>)}
        </Flash>
      ) : null}

      <div className="adm-grid adm-grid--2">
        <Panel title="Make a backup now">
          <Form method="post" className="adm-form">
            <input type="hidden" name="intent" value="create" />
            <TextField name="label" label="Label (optional)" maxLength={200} help="For example: before the product import." />
            <Checkbox name="includeFiles" label="Complete backup: include uploaded images, documents and receipts" help="Larger. Records-only backups keep the files as they are on restore." />
            <div className="adm-form__actions">
              <button type="submit" className="adm-btn adm-btn--primary" disabled={busy}><ShieldCheck aria-hidden="true" /> {busy ? "Working…" : "Make backup"}</button>
            </div>
          </Form>
          <p className="adm-sub">An automatic records backup is also made every day (the last 7 are kept).</p>
        </Panel>
        <Panel title="Export one module">
          <Form method="post" action="/admin/backups/download" reloadDocument className="adm-form">
            <input type="hidden" name="intent" value="module" />
            <SelectField name="module" label="What to export" options={d.modules} errors={r?.errors} />
            <p className="adm-sub">A readable JSON file. Passwords and two-step secrets are never included.</p>
            <div className="adm-form__actions"><button type="submit" className="adm-btn"><Download aria-hidden="true" /> Download</button></div>
          </Form>
        </Panel>
      </div>

      <Panel title="Backup history">
        {d.backups.length ? (
          <div className="adm-table-wrap">
            <table className="adm-table">
              <thead>
                <tr>
                  <th scope="col">Backup</th>
                  <th scope="col">Contents</th>
                  <th scope="col">Check</th>
                  <th scope="col"><span className="visually-hidden">Actions</span></th>
                </tr>
              </thead>
              <tbody>
                {d.backups.map((b) => {
                  const rows = Object.values(b.counts).reduce((a, n) => a + n, 0);
                  return (
                    <tr key={b.id}>
                      <td>
                        <strong>#{b.id}</strong> · {formatDateTime(b.createdAt)}
                        <span className="adm-sub">
                          <Badge tone={KIND[b.kind].tone}>{KIND[b.kind].label}</Badge> {b.userName ? `by ${b.userName}` : ""}
                          {b.label ? ` · ${b.label}` : ""}
                        </span>
                      </td>
                      <td>
                        {rows.toLocaleString()} records{b.includesFiles ? " + files" : ""}
                        <span className="adm-sub">{size(b.compressedBytes)} · database v{b.schemaVersion}</span>
                      </td>
                      <td>
                        {b.verifyOk === null ? <span className="adm-sub">Not checked</span> : b.verifyOk ? <Badge tone="green">Intact</Badge> : <Badge tone="red">FAILED</Badge>}
                        {b.verifiedAt ? <span className="adm-sub">{formatDateTime(b.verifiedAt)}</span> : null}
                        {r?.verifiedId === b.id ? <span className="adm-sub">{r.message ? "just verified" : "just failed"}</span> : null}
                      </td>
                      <td>
                        <div className="adm-backup-actions">
                          <Form method="post">
                            <input type="hidden" name="intent" value="verify" />
                            <input type="hidden" name="id" value={b.id} />
                            <button type="submit" className="adm-btn adm-btn--sm">Verify</button>
                          </Form>
                          {d.isOwner ? (
                            <>
                              <Form method="post">
                                <input type="hidden" name="intent" value="offsite-copy" />
                                <input type="hidden" name="id" value={b.id} />
                                <button type="submit" className="adm-btn adm-btn--sm adm-btn--quiet">Copy off-site</button>
                              </Form>
                              <details className="adm-backup-more">
                                <summary className="adm-btn adm-btn--sm adm-btn--quiet">Download</summary>
                                <Form method="post" action="/admin/backups/download" reloadDocument className="adm-form">
                                  <input type="hidden" name="intent" value="download" />
                                  <input type="hidden" name="id" value={b.id} />
                                  <TextField name="password" label="Your password" type="password" autoComplete="current-password" required errors={r?.errors?.[`password-download-${b.id}`] ? { password: r.errors[`password-download-${b.id}`] } : undefined} />
                                  <p className="adm-sub">The file holds private records and password hashes. Store it somewhere safe.</p>
                                  <button type="submit" className="adm-btn adm-btn--sm"><Download aria-hidden="true" /> Download .json.gz</button>
                                </Form>
                              </details>
                              <details className="adm-backup-more">
                                <summary className="adm-btn adm-btn--sm adm-btn--danger">Restore…</summary>
                                <Form method="post" className="adm-form">
                                  <input type="hidden" name="intent" value="restore" />
                                  <input type="hidden" name="id" value={b.id} />
                                  <p className="adm-sub">
                                    Puts every record back to how it was at {formatDateTime(b.createdAt)}. Anything added or changed since then is replaced. A recovery
                                    checkpoint of the current state is saved first, so this can be undone. Everyone, including you, is signed out.
                                  </p>
                                  <TextField name="confirm" label="Type RESTORE to confirm" required autoComplete="off" errors={r?.errors?.[`confirm-${b.id}`] ? { confirm: r.errors[`confirm-${b.id}`] } : undefined} />
                                  <TextField name="password" label="Your password" type="password" autoComplete="current-password" required errors={r?.errors?.[`password-restore-${b.id}`] ? { password: r.errors[`password-restore-${b.id}`] } : undefined} />
                                  <button type="submit" className="adm-btn adm-btn--sm adm-btn--danger" disabled={busy}>Restore backup #{b.id}</button>
                                </Form>
                              </details>
                              {b.kind === "manual" || b.kind === "uploaded" ? (
                                <Form method="post" onSubmit={(e) => { if (!window.confirm(`Delete backup #${b.id}?`)) e.preventDefault(); }}>
                                  <input type="hidden" name="intent" value="delete" />
                                  <input type="hidden" name="id" value={b.id} />
                                  <button type="submit" className="adm-btn adm-btn--sm adm-btn--quiet">Delete</button>
                                </Form>
                              ) : null}
                            </>
                          ) : null}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <EmptyState title="No backups yet. Make the first one above." />
        )}
      </Panel>

      {d.isOwner ? (
        <Panel title="Restore from a downloaded file">
          <Form method="post" encType="multipart/form-data" className="adm-form">
            <input type="hidden" name="intent" value="upload" />
            <div className="adm-field">
              <label className="adm-field__label" htmlFor="backup-file">Backup file (.json.gz)</label>
              <input id="backup-file" name="file" type="file" accept=".gz,application/gzip" className="adm-input" required />
              {r?.errors?.file ? <p className="adm-field__error">{r.errors.file}</p> : null}
            </div>
            <TextField name="password" label="Your password" type="password" autoComplete="current-password" required />
            <p className="adm-sub">The file is checked first (fingerprints, format, database version). If it passes it is added to the history above, where you can restore it.</p>
            <div className="adm-form__actions"><button type="submit" className="adm-btn" disabled={busy}>Check and add</button></div>
          </Form>
        </Panel>
      ) : null}

      <Panel title="Off-site copies">
        <p className="adm-sub">
          Every daily backup is also encrypted and copied into a separate database, so a damaged or wiped main database still has a way back. The last 30 copies are kept. To use one, bring it back
          into the history above (it is verified first), then restore it as usual.
        </p>
        {params.get("offsite") === "1" ? <Flash kind="ok">Copied off-site.</Flash> : null}
        {d.offsite === null ? (
          <Flash kind="warn">The off-site database is not connected.</Flash>
        ) : d.offsite.length ? (
          <table className="adm-table">
            <thead><tr><th>Copied</th><th>Of backup</th><th>Size (encrypted)</th>{d.isOwner ? <th><span className="visually-hidden">Bring back</span></th> : null}</tr></thead>
            <tbody>
              {d.offsite.map((c) => (
                <tr key={c.id}>
                  <td>{formatDateTime(c.createdAt)}</td>
                  <td>#{c.sourceBackupId}, {formatDateTime(c.sourceCreatedAt)} {KIND[c.kind] ? <Badge tone={KIND[c.kind].tone}>{KIND[c.kind].label}</Badge> : null}{c.includesFiles ? " · complete" : ""}</td>
                  <td>{size(c.size)}</td>
                  {d.isOwner ? (
                    <td>
                      <Form method="post" className="adm-inline-form">
                        <input type="hidden" name="intent" value="offsite-back" />
                        <input type="hidden" name="copyId" value={c.id} />
                        <label className="visually-hidden" htmlFor={`offsite-pw-${c.id}`}>Your password</label>
                        <input id={`offsite-pw-${c.id}`} name="password" type="password" autoComplete="current-password" required placeholder="Your password" className="adm-input" />
                        <button type="submit" className="adm-btn adm-btn--sm" disabled={busy}>Bring back</button>
                      </Form>
                    </td>
                  ) : null}
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <EmptyState title="No off-site copies yet.">The first is made with tonight's automatic backup.</EmptyState>
        )}
      </Panel>

      <Panel title="What a restore never changes">
        <ul className="adm-sys-list">
          {d.notRestored.map((x) => <li key={x}>{x}</li>)}
        </ul>
      </Panel>
    </AdminPage>
  );
}
