import { useEffect, useId, useRef, useState } from "react";
import { Link, useFetcher, useRouteLoaderData } from "react-router";
import { AlertTriangle, ArrowUpRight, CircleCheck } from "lucide-react";

import { INQUIRY_FORMS, type FieldSpec, type InquiryKind, type InquiryResult } from "~/lib/inquiries";

type InquiryFormProps = {
  /** Which form to show: "manufacturer", "supplier", "investor" or "general". */
  kind: InquiryKind;
  /** Pre-selects the "Inquiry type" on the general form, e.g. "media" or "careers". */
  defaultInquiryType?: string;
  /**
   * The outcome of a submission made without scripts (the standalone form
   * page passes its action result here). Leave out everywhere else.
   */
  result?: InquiryResult;
};

/**
 * A working inquiry form. Place it anywhere on a public page:
 *
 *   <InquiryForm kind="manufacturer" />
 *
 * It sends to /inquiry/<kind>, where the server validates every field, screens
 * out automated submissions, applies sending limits and stores the inquiry for
 * the admin inbox. With scripts running the result appears in place; without
 * them the visitor lands on the standalone form page with the same result.
 */
export function InquiryForm({ kind, defaultInquiryType, result: pageResult }: InquiryFormProps) {
  const spec = INQUIRY_FORMS[kind];
  const fetcher = useFetcher<InquiryResult>({ key: `inquiry-${kind}` });
  const site = useRouteLoaderData("routes/site") as { formToken?: string } | undefined;
  const uid = useId();
  const statusRef = useRef<HTMLDivElement>(null);
  const formRef = useRef<HTMLFormElement>(null);
  const [hydrated, setHydrated] = useState(false);

  useEffect(() => setHydrated(true), []);

  const result = fetcher.data ?? pageResult;
  const sending = fetcher.state !== "idle";
  const sent = result?.status === "sent" && result.kind === kind;
  const errors = result?.status === "invalid" ? result.errors : {};
  const values = result && result.status !== "sent" ? result.values : {};
  const problem =
    result?.status === "error"
      ? result.message
      : result?.status === "invalid"
        ? "Please fix the highlighted fields and send the form again."
        : null;

  // After a response: move to the message, or to the first field that needs fixing.
  useEffect(() => {
    if (fetcher.state !== "idle" || !fetcher.data) return;
    if (fetcher.data.status === "invalid") {
      const firstBad = Object.keys(fetcher.data.errors)[0];
      formRef.current?.querySelector<HTMLElement>(`[name="${firstBad}"]`)?.focus();
    } else {
      statusRef.current?.focus();
    }
  }, [fetcher.state, fetcher.data]);

  if (sent) {
    return (
      <div ref={statusRef} tabIndex={-1} className="form-status form-status--ok" role="status">
        <CircleCheck aria-hidden="true" />
        <div>
          <strong>Inquiry received</strong>
          Thank you. Your message has reached our team and we will reply to the email address you gave. There is no
          need to send it again.
        </div>
      </div>
    );
  }

  const rows: FieldSpec[][] = [];
  for (const field of spec.fields) {
    const last = rows[rows.length - 1];
    if (field.row && last && last[0].row === field.row && last.length < 2) last.push(field);
    else rows.push([field]);
  }

  return (
    <fetcher.Form
      ref={formRef}
      method="post"
      action={`/inquiry/${kind}`}
      className="form"
      // The server gives every answer. Built-in browser checks stay on only when scripts are off.
      noValidate={hydrated}
      aria-label={spec.title}
    >
      {problem ? (
        <div ref={statusRef} tabIndex={-1} className="form-status form-status--error" role="alert">
          <AlertTriangle aria-hidden="true" />
          <div>
            <strong>Not sent yet</strong>
            {problem}
          </div>
        </div>
      ) : null}

      <input type="hidden" name="formToken" value={site?.formToken ?? ""} />
      <div className="field field--trap" aria-hidden="true">
        <label htmlFor={`${uid}-fx`}>Fax number (leave this empty)</label>
        <input id={`${uid}-fx`} type="text" name="fax_number" tabIndex={-1} autoComplete="off" defaultValue="" />
      </div>

      {rows.map((row) => (
        <div key={row[0].name} className={`form__row${row.length > 1 ? " form__row--2" : ""}`}>
          {row.map((field) => {
            const id = `${uid}-${field.name}`;
            const error = errors[field.name];
            const describedBy = [error ? `${id}-error` : null, field.help ? `${id}-help` : null].filter(Boolean).join(" ");
            const shared = {
              id,
              name: field.name,
              className: "field__input",
              required: field.required,
              "aria-invalid": error ? (true as const) : undefined,
              "aria-describedby": describedBy || undefined,
            };
            const initial =
              values[field.name] ?? (field.name === "inquiryType" ? (defaultInquiryType ?? "") : "");
            return (
              <div key={field.name} className="field">
                <label className="field__label" htmlFor={id}>
                  {field.label}
                  {field.required ? null : <span className="field__optional">Optional</span>}
                </label>
                {field.type === "textarea" ? (
                  <textarea {...shared} rows={5} maxLength={field.maxLength} defaultValue={initial} />
                ) : field.type === "select" ? (
                  <select {...shared} defaultValue={initial}>
                    <option value="">Choose one</option>
                    {field.options?.map((option) => (
                      <option key={option.value} value={option.value}>
                        {option.label}
                      </option>
                    ))}
                  </select>
                ) : (
                  <input
                    {...shared}
                    // Web addresses are accepted without "https://", so the field is typed as text.
                    type={field.type === "url" ? "text" : field.type}
                    inputMode={field.type === "url" ? "url" : field.type === "email" ? "email" : undefined}
                    maxLength={field.maxLength}
                    placeholder={field.placeholder}
                    autoComplete={field.autoComplete}
                    autoCapitalize={field.type === "email" || field.type === "url" ? "none" : undefined}
                    spellCheck={field.type === "email" || field.type === "url" ? false : undefined}
                    defaultValue={initial}
                  />
                )}
                {field.help ? (
                  <p id={`${id}-help`} className="field__help">
                    {field.help}
                  </p>
                ) : null}
                {error ? (
                  <p id={`${id}-error`} className="field__error">
                    {error}
                  </p>
                ) : null}
              </div>
            );
          })}
        </div>
      ))}

      <div className="form__foot">
        <button type="submit" className="btn btn--neon" disabled={sending} aria-disabled={sending}>
          {sending ? "Sending…" : spec.submitLabel}
          <ArrowUpRight aria-hidden="true" />
        </button>
        <p className="form__privacy">
          We use what you send only to reply to your inquiry. Please do not include confidential or sensitive personal
          information. See our <Link to="/legal/privacy">Privacy Policy</Link>.
        </p>
      </div>
    </fetcher.Form>
  );
}
