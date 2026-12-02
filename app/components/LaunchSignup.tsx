// "Hear it first": the launch-list signup form. It posts to
// /launch-list with the site's form token and the hidden trap field; with
// scripts running the answer appears in place, without them the visitor lands
// on the /launch-list page with the same answer. It never shows how many
// people have signed up.

import { useEffect, useId, useRef, useState } from "react";
import { Link, useFetcher, useRouteLoaderData } from "react-router";
import { AlertTriangle, ArrowUpRight, BellRing, CircleCheck } from "lucide-react";

import { RichLine } from "~/components/blocks";
import { LAUNCH_CONSENT_TEXT, LAUNCH_INTERESTS, type LaunchResult } from "~/lib/launch";

import "~/styles/launch.css";

type LaunchSignupProps = {
  /** Where the form sits; keeps each placement's answer separate. */
  placement: "home" | "products" | "page";
  /** "split" puts the intro beside the form on wide screens; "panel" centres both. */
  layout?: "split" | "panel";
  /** Use *asterisks* around the words that take the colour gradient. */
  title?: string;
  text?: string;
  /** The heading level that fits the surrounding page outline. */
  headingLevel?: 2 | 3;
  /** The answer to a submission made without scripts (the /launch-list page passes it). */
  result?: LaunchResult;
};

export function LaunchSignup({
  placement,
  layout = "split",
  title = "Hear it first.",
  text = "Leave your email address and choose the topics you want to hear about. We will write to you only about those.",
  headingLevel = 3,
  result: pageResult,
}: LaunchSignupProps) {
  const fetcher = useFetcher<LaunchResult>({ key: `launch-${placement}` });
  const site = useRouteLoaderData("routes/site") as { formToken?: string } | undefined;
  const uid = useId();
  const formRef = useRef<HTMLFormElement>(null);
  const statusRef = useRef<HTMLDivElement>(null);
  const [hydrated, setHydrated] = useState(false);

  useEffect(() => setHydrated(true), []);

  const result = fetcher.data ?? pageResult;
  const sending = fetcher.state !== "idle";
  const joined = result?.status === "joined";
  const errors = result?.status === "invalid" ? result.errors : {};
  const email = result && result.status !== "joined" ? result.email : "";
  const problem =
    result?.status === "error"
      ? result.message
      : result?.status === "invalid"
        ? "Please fix the highlighted fields and try again."
        : null;

  // After an answer: move to the message, or to the first field that needs fixing.
  useEffect(() => {
    if (fetcher.state !== "idle" || !fetcher.data) return;
    if (fetcher.data.status === "invalid") {
      const firstBad = Object.keys(fetcher.data.errors)[0];
      formRef.current?.querySelector<HTMLElement>(`[name="${firstBad}"]`)?.focus();
    } else {
      statusRef.current?.focus();
    }
  }, [fetcher.state, fetcher.data]);

  const Heading = headingLevel === 2 ? "h2" : "h3";
  const titleId = `${uid}-title`;
  const emailId = `${uid}-email`;
  const consentId = `${uid}-consent`;

  return (
    <div className={`launch launch--${layout}`} aria-labelledby={titleId} role="group">
      <div className="launch__intro">
        <p className="launch__tag">
          <BellRing aria-hidden="true" />
          Launch list
        </p>
        <Heading id={titleId} className="title launch__title">
          <RichLine text={title} />
        </Heading>
        <p className="launch__text">{text}</p>
      </div>

      {joined ? (
        <div ref={statusRef} tabIndex={-1} className="form-status form-status--ok launch__done" role="status">
          <CircleCheck aria-hidden="true" />
          <div>
            <strong>Check your email</strong>
            We sent a link to confirm it is you. Click it and you are on the list. Nothing arrives? Look in Spam and
            Promotions. To be removed at any time, <Link to="/contact">send us a note</Link>.
          </div>
        </div>
      ) : (
        <fetcher.Form
          ref={formRef}
          method="post"
          action="/launch-list"
          className="launch__form"
          // The server gives every answer. Built-in browser checks stay on only when scripts are off.
          noValidate={hydrated}
          aria-labelledby={titleId}
        >
          {problem ? (
            <div ref={statusRef} tabIndex={-1} className="form-status form-status--error" role="alert">
              <AlertTriangle aria-hidden="true" />
              <div>
                <strong>Not added yet</strong>
                {problem}
              </div>
            </div>
          ) : null}

          <input type="hidden" name="formToken" value={site?.formToken ?? ""} />
          <div className="field field--trap" aria-hidden="true">
            <label htmlFor={`${uid}-fx`}>Fax number (leave this empty)</label>
            <input id={`${uid}-fx`} type="text" name="fax_number" tabIndex={-1} autoComplete="off" defaultValue="" />
          </div>

          <div className="launch__entry">
            <div className="field">
              <label className="field__label" htmlFor={emailId}>
                Email address
              </label>
              <input
                id={emailId}
                name="email"
                type="email"
                className="field__input"
                required
                maxLength={200}
                autoComplete="email"
                autoCapitalize="none"
                spellCheck={false}
                inputMode="email"
                placeholder="name@example.com"
                defaultValue={email}
                aria-invalid={errors.email ? true : undefined}
                aria-describedby={errors.email ? `${emailId}-error` : undefined}
              />
            </div>
            <button type="submit" className="btn btn--neon" disabled={sending} aria-disabled={sending}>
              {sending ? "Adding…" : "Notify me"}
              <ArrowUpRight aria-hidden="true" />
            </button>
            {errors.email ? (
              <p id={`${emailId}-error`} className="field__error">
                {errors.email}
              </p>
            ) : null}
          </div>

          <fieldset className="launch__topics" aria-describedby={`${uid}-topics-help`}>
            <legend>
              <span className="field__label">Topics</span>
              <span id={`${uid}-topics-help`} className="field__help">
                Optional. Leave all unticked to hear about all three.
              </span>
            </legend>
            <div className="launch__topic-list">
              {LAUNCH_INTERESTS.map((topic) => (
                <label key={topic.value} className="launch__topic">
                  <input type="checkbox" name="interests" value={topic.value} className="launch__box" />
                  {topic.label}
                </label>
              ))}
            </div>
          </fieldset>

          <div className="field">
            <label className="launch__consent" htmlFor={consentId}>
              <input
                id={consentId}
                type="checkbox"
                name="consent"
                value="yes"
                className="launch__box"
                required
                aria-invalid={errors.consent ? true : undefined}
                aria-describedby={errors.consent ? `${consentId}-error` : undefined}
              />
              <span>{LAUNCH_CONSENT_TEXT}</span>
            </label>
            {errors.consent ? (
              <p id={`${consentId}-error`} className="field__error">
                {errors.consent}
              </p>
            ) : null}
          </div>

          <p className="launch__foot">
            We use your address only to email you about the topics you chose. See our <Link to="/legal/privacy">Privacy Policy</Link>.
          </p>
        </fetcher.Form>
      )}
    </div>
  );
}
