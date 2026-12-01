// Shared pieces for the member account pages: the card they sit in, labelled
// fields that show their own errors, and status messages. Built on the same
// form styles as the site's inquiry forms (blocks.css).

import { useId, type ReactNode } from "react";
import { AlertTriangle, CheckCircle2, Info } from "lucide-react";

import { MountainScene } from "~/components/scene/MountainScene";

import "~/styles/pages/account.css";

export type Errors = Record<string, string> | undefined;

/** The page frame: a mountain band behind one focused card. */
export function AccountShell({ title, intro, children, wide = false }: { title: string; intro?: ReactNode; children: ReactNode; wide?: boolean }) {
  return (
    <section className="acct">
      <MountainScene variant="band" />
      <div className={`container acct__wrap${wide ? " acct__wrap--wide" : ""}`}>
        <div className="acct__card">
          <h1 className="display-m acct__title">{title}</h1>
          {intro ? <div className="acct__intro">{intro}</div> : null}
          {children}
        </div>
      </div>
    </section>
  );
}

export function Status({ kind, title, children }: { kind: "ok" | "error" | "info"; title?: string; children?: ReactNode }) {
  const Icon = kind === "ok" ? CheckCircle2 : kind === "error" ? AlertTriangle : Info;
  return (
    <div className={`form-status form-status--${kind === "info" ? "ok" : kind} acct__status`} role={kind === "error" ? "alert" : "status"}>
      <Icon aria-hidden="true" />
      <div>
        {title ? <strong>{title}</strong> : null}
        {children}
      </div>
    </div>
  );
}

type FieldProps = {
  name: string;
  label: string;
  type?: "text" | "email" | "password";
  autoComplete?: string;
  required?: boolean;
  defaultValue?: string;
  help?: ReactNode;
  errors?: Errors;
  maxLength?: number;
  inputMode?: "numeric" | "text";
};

export function Field({ name, label, type = "text", autoComplete, required = true, defaultValue, help, errors, maxLength = 200, inputMode }: FieldProps) {
  const id = useId();
  const error = errors?.[name];
  const describedBy = [error ? `${id}-error` : null, help ? `${id}-help` : null].filter(Boolean).join(" ") || undefined;
  return (
    <div className="field">
      <label className="field__label" htmlFor={id}>
        {label}
        {required ? null : <span className="field__optional">Optional</span>}
      </label>
      <input
        id={id}
        name={name}
        type={type}
        className="field__input"
        autoComplete={autoComplete}
        required={required}
        defaultValue={defaultValue}
        maxLength={maxLength}
        autoCapitalize={type === "email" ? "none" : undefined}
        spellCheck={type === "email" ? false : undefined}
        inputMode={type === "email" ? "email" : inputMode}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy}
      />
      {help ? (
        <p id={`${id}-help`} className="field__help">
          {help}
        </p>
      ) : null}
      {error ? (
        <p id={`${id}-error`} className="field__error">
          {error}
        </p>
      ) : null}
    </div>
  );
}

export function CheckField({ name, children, errors, required = false, defaultChecked = false }: { name: string; children: ReactNode; errors?: Errors; required?: boolean; defaultChecked?: boolean }) {
  const id = useId();
  const error = errors?.[name];
  return (
    <div className="acct__check">
      <input
        id={id}
        name={name}
        type="checkbox"
        value="on"
        required={required}
        defaultChecked={defaultChecked}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? `${id}-error` : undefined}
      />
      <label htmlFor={id}>{children}</label>
      {error ? (
        <p id={`${id}-error`} className="field__error acct__check-error">
          {error}
        </p>
      ) : null}
    </div>
  );
}

/** The bot trap and signed form token every public form carries. */
export function FormGuards({ formToken }: { formToken: string }) {
  const id = useId();
  return (
    <>
      <input type="hidden" name="formToken" value={formToken} />
      <div className="field field--trap" aria-hidden="true">
        <label htmlFor={`${id}-fx`}>Fax number (leave this empty)</label>
        <input id={`${id}-fx`} type="text" name="fax_number" tabIndex={-1} autoComplete="off" defaultValue="" />
      </div>
    </>
  );
}
