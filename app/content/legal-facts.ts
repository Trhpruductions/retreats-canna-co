// Facts the legal documents need that only the company's owner or attorney can
// supply. Every value that is still null is shown on the legal pages as a
// plain sentence saying it will be stated before the document takes effect.
// Never fill one in with a guess: each value here is published as a legal fact.

export type LegalFacts = {
  /** The company's registered legal name, exactly as on its formation documents (for example "Example Holdings LLC"). */
  legalEntityName: string | null;
  /** The kind of legal entity (for example limited liability company or corporation). */
  entityType: string | null;
  /** The state (or other jurisdiction) where the entity is formed or registered. */
  stateOfFormation: string | null;
  /** A postal address where the company accepts legal and privacy correspondence. */
  mailingAddress: string | null;
  /** An email address for privacy requests (what is held, corrections, deletions). */
  privacyContactEmail: string | null;
  /** An email address for legal notices about the Terms and Conditions. */
  legalNoticesEmail: string | null;
  /** The state whose law governs the Terms and Conditions, as chosen by the company's attorney. */
  governingLawState: string | null;
  /** The courts or forum where disputes about the website are to be resolved, as chosen by the company's attorney. */
  disputeVenue: string | null;
  /** How long inquiries are kept before they are deleted, once the owner has decided (for example "24 months after the last reply"). */
  inquiryRetentionPeriod: string | null;
  /** How long launch-list addresses are kept, once the owner has decided (for example "until you ask to be removed, or 12 months after the last email we send"). */
  launchListRetentionPeriod: string | null;
  /** The date the documents take effect, as an ISO date (YYYY-MM-DD), once they have been reviewed. */
  effectiveDate: string | null;
  /** The name of the attorney or firm who reviewed these documents. A record for the company; not shown on the pages. */
  lastReviewedBy: string | null;
  /** The date of that review, as an ISO date (YYYY-MM-DD). A record; once it exists, also set the site's "legal reviewed" setting so the draft banner is removed. */
  lastReviewedOn: string | null;
  /** The date the wording of these documents last changed, as an ISO date (YYYY-MM-DD). */
  lastUpdated: string;
};

export const LEGAL_FACTS: LegalFacts = {
  legalEntityName: null,
  entityType: null,
  stateOfFormation: null,
  mailingAddress: null,
  // Company addresses set up 2026-12-02 at the owner's request (forwarded to the company inbox).
  privacyContactEmail: "privacy@retreatscannaco.com",
  legalNoticesEmail: "legal@retreatscannaco.com",
  governingLawState: null,
  disputeVenue: null,
  inquiryRetentionPeriod: null,
  launchListRetentionPeriod: null,
  effectiveDate: null,
  lastReviewedBy: null,
  lastReviewedOn: null,
  lastUpdated: "2026-11-30",
};
