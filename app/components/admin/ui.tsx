// Building blocks for the admin screens: page frame, form fields, messages.
// Styles are in styles/admin.css.

import { useId, type ChangeEvent, type ReactNode } from "react";
import { Form, useNavigation } from "react-router";
import { AlertTriangle, CircleCheck, Info } from "lucide-react";

type Errors = Record<string, string> | undefined;

/** The frame of every admin screen: title, optional description and action buttons. */
export function AdminPage({
  title,
  description,
  actions,
  children,
}: {
  title: string;
  description?: ReactNode;
  actions?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="adm-page">
      <header className="adm-page__head">
        <div>
          <h1 className="adm-page__title">{title}</h1>
          {description ? <p className="adm-page__desc">{description}</p> : null}
        </div>
        {actions ? <div className="adm-page__actions">{actions}</div> : null}
      </header>
      {children}
    </div>
  );
}

export function Panel({ title, children, aside }: { title?: string; children: ReactNode; aside?: ReactNode }) {
  return (
    <section className="adm-panel">
      {title || aside ? (
        <header className="adm-panel__head">
          {title ? <h2 className="adm-panel__title">{title}</h2> : <span />}
          {aside}
        </header>
      ) : null}
      {children}
    </section>
  );
}

/** Green "saved" note, red problem note, or amber reminders. */
export function Flash({ kind, children }: { kind: "ok" | "error" | "warn" | "info"; children: ReactNode }) {
  const Icon = kind === "ok" ? CircleCheck : kind === "info" ? Info : AlertTriangle;
  return (
    <div className={`adm-flash adm-flash--${kind}`} role={kind === "error" ? "alert" : "status"}>
      <Icon aria-hidden="true" />
      <div>{children}</div>
    </div>
  );
}

/** Shows the form-wide problem (errors.form) and compliance reminders, if any. */
export function FormMessages({ errors, warnings, saved }: { errors?: Errors; warnings?: string[]; saved?: boolean }) {
  return (
    <>
      {saved ? <Flash kind="ok">Saved.</Flash> : null}
      {errors?.form ? <Flash kind="error">{errors.form}</Flash> : null}
      {errors && Object.keys(errors).some((k) => k !== "form") ? (
        <Flash kind="error">Some fields need attention. They are marked below.</Flash>
      ) : null}
      {warnings?.length ? (
        <Flash kind="warn">
          <strong>Check this wording before publishing</strong>
          <ul className="adm-list">
            {warnings.map((w) => (
              <li key={w}>{w}</li>
            ))}
          </ul>
        </Flash>
      ) : null}
    </>
  );
}

type FieldBase = {
  name: string;
  label: string;
  help?: ReactNode;
  errors?: Errors;
  required?: boolean;
};

function FieldShell({ id, label, help, error, required, children }: { id: string; label: string; help?: ReactNode; error?: string; required?: boolean; children: ReactNode }) {
  return (
    <div className="adm-field">
      <label className="adm-field__label" htmlFor={id}>
        {label}
        {required ? <span className="adm-field__req"> (required)</span> : null}
      </label>
      {children}
      {help ? (
        <p className="adm-field__help" id={`${id}-help`}>
          {help}
        </p>
      ) : null}
      {error ? (
        <p className="adm-field__error" id={`${id}-error`}>
          {error}
        </p>
      ) : null}
    </div>
  );
}

function describedBy(id: string, help: unknown, error: unknown) {
  return [help ? `${id}-help` : null, error ? `${id}-error` : null].filter(Boolean).join(" ") || undefined;
}

export function TextField({
  name,
  label,
  help,
  errors,
  required,
  defaultValue,
  type = "text",
  maxLength,
  placeholder,
  autoComplete,
  inputMode,
  onChange,
}: FieldBase & {
  onChange?: (event: ChangeEvent<HTMLInputElement>) => void;
  defaultValue?: string | number | null;
  type?: "text" | "email" | "password" | "url" | "number" | "datetime-local" | "date" | "search" | "tel" | "time";
  maxLength?: number;
  placeholder?: string;
  autoComplete?: string;
  inputMode?: "text" | "numeric" | "email" | "decimal";
}) {
  const id = useId();
  const error = errors?.[name];
  return (
    <FieldShell id={id} label={label} help={help} error={error} required={required}>
      <input
        id={id}
        name={name}
        type={type}
        className="adm-input"
        defaultValue={defaultValue ?? ""}
        maxLength={maxLength}
        placeholder={placeholder}
        autoComplete={autoComplete}
        inputMode={inputMode}
        onChange={onChange}
        required={required}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy(id, help, error)}
      />
    </FieldShell>
  );
}

export function TextArea({
  name,
  label,
  help,
  errors,
  required,
  defaultValue,
  rows = 5,
  maxLength,
}: FieldBase & { defaultValue?: string | null; rows?: number; maxLength?: number }) {
  const id = useId();
  const error = errors?.[name];
  return (
    <FieldShell id={id} label={label} help={help} error={error} required={required}>
      <textarea
        id={id}
        name={name}
        rows={rows}
        className="adm-input adm-input--area"
        defaultValue={defaultValue ?? ""}
        maxLength={maxLength}
        required={required}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy(id, help, error)}
      />
    </FieldShell>
  );
}

export function SelectField({
  name,
  label,
  help,
  errors,
  required,
  defaultValue,
  options,
  emptyLabel,
}: FieldBase & {
  defaultValue?: string | number | null;
  options: readonly { value: string | number; label: string }[];
  /** Adds a first option with an empty value, e.g. "No category". */
  emptyLabel?: string;
}) {
  const id = useId();
  const error = errors?.[name];
  return (
    <FieldShell id={id} label={label} help={help} error={error} required={required}>
      <select
        id={id}
        name={name}
        className="adm-input"
        defaultValue={defaultValue == null ? "" : String(defaultValue)}
        required={required}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy(id, help, error)}
      >
        {emptyLabel !== undefined ? <option value="">{emptyLabel}</option> : null}
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </FieldShell>
  );
}

export function Checkbox({
  name,
  label,
  help,
  errors,
  defaultChecked,
  value = "on",
}: FieldBase & { defaultChecked?: boolean; value?: string }) {
  const id = useId();
  const error = errors?.[name];
  return (
    <div className="adm-check">
      <input
        id={id}
        type="checkbox"
        name={name}
        value={value}
        defaultChecked={defaultChecked}
        aria-describedby={describedBy(id, help, error)}
        aria-invalid={error ? true : undefined}
      />
      <div>
        <label htmlFor={id} className="adm-check__label">
          {label}
        </label>
        {help ? (
          <p className="adm-field__help" id={`${id}-help`}>
            {help}
          </p>
        ) : null}
        {error ? (
          <p className="adm-field__error" id={`${id}-error`}>
            {error}
          </p>
        ) : null}
      </div>
    </div>
  );
}

/** The main save button of a form; shows "Saving…" while the request runs. */
export function SaveButton({ children = "Save", name, value }: { children?: ReactNode; name?: string; value?: string }) {
  const navigation = useNavigation();
  const busy = navigation.state === "submitting";
  return (
    <button type="submit" className="adm-btn adm-btn--primary" name={name} value={value} disabled={busy}>
      {busy ? "Saving…" : children}
    </button>
  );
}

/**
 * A small form with one button that performs an action (publish, delete…).
 * With `confirm`, the browser asks first.
 */
export function ActionButton({
  intent,
  label,
  fields = {},
  confirm,
  tone = "default",
  action,
}: {
  intent: string;
  label: string;
  fields?: Record<string, string | number>;
  confirm?: string;
  tone?: "default" | "danger" | "quiet";
  action?: string;
}) {
  return (
    <Form
      method="post"
      action={action}
      className="adm-inline-form"
      onSubmit={(event) => {
        if (confirm && !window.confirm(confirm)) event.preventDefault();
      }}
    >
      <input type="hidden" name="intent" value={intent} />
      {Object.entries(fields).map(([key, value]) => (
        <input key={key} type="hidden" name={key} value={value} />
      ))}
      <button type="submit" className={`adm-btn adm-btn--sm${tone === "danger" ? " adm-btn--danger" : tone === "quiet" ? " adm-btn--quiet" : ""}`}>
        {label}
      </button>
    </Form>
  );
}

export function Badge({ tone = "neutral", children }: { tone?: "neutral" | "green" | "gold" | "red" | "blue"; children: ReactNode }) {
  return <span className={`adm-badge adm-badge--${tone}`}>{children}</span>;
}

export function EmptyState({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="adm-empty">
      <p className="adm-empty__title">{title}</p>
      {children ? <div className="adm-empty__text">{children}</div> : null}
    </div>
  );
}

/** "Nov 29, 2026, 6:00 PM UTC" */
export function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return "";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleString("en-US", {
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
    timeZone: "UTC",
    timeZoneName: "short",
  });
}

/** A date-time as the value a datetime-local input expects (UTC). */
export function toDateTimeLocal(iso: string | null | undefined): string {
  if (!iso) return "";
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? "" : date.toISOString().slice(0, 16);
}
