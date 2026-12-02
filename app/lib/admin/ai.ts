// AI Intelligence Center (Specialization Phase 5): the assistants and their
// rules, shared by the server and the page.
//
// The assistants only read and draft. They see only the records the signed-in
// person may see, they never change a record, and anything they draft becomes
// a record only when a person presses a button. Legal statements must cite the
// Legal Research Center; an answer without a valid citation is not shown.

import type { Capability } from "~/lib/admin/labels";

export type AssistantKey = "legal" | "compliance" | "product" | "finance" | "supplier" | "contract" | "operations" | "executive";

export type Assistant = {
  key: AssistantKey;
  label: string;
  description: string;
  needs: Capability;
  /** Must cite library entries ([LAW-001]) or say it has no source. */
  mustCite: boolean;
  placeholder: string;
};

export const ASSISTANTS: Assistant[] = [
  {
    key: "legal",
    label: "Legal Research Assistant",
    description: "Answers from the Legal Research Center only, with citations. Says so when the library has no source.",
    needs: "operations.read",
    mustCite: true,
    placeholder: "What THC limit applies to our products after December 11, 2026?",
  },
  {
    key: "compliance",
    label: "Compliance Analyst",
    description: "Licenses, inspections, corrective actions, regulatory changes and the law behind them.",
    needs: "operations.read",
    mustCite: true,
    placeholder: "What do we still need before we could sell in Texas?",
  },
  {
    key: "product",
    label: "Product Classification Assistant",
    description: "Reads a product's compliance file and the laws linked to it. Name the product in your question.",
    needs: "operations.read",
    mustCite: true,
    placeholder: "How should our CBD tincture be classified, and what is missing from its file?",
  },
  {
    key: "finance",
    label: "Financial Reporting Assistant",
    description: "Expenses, contributions, the startup budget and cash flow, from the recorded numbers only.",
    needs: "finance.read",
    mustCite: false,
    placeholder: "Summarize spending by category this year.",
  },
  {
    key: "supplier",
    label: "Supplier Research Assistant",
    description: "Vendors and their verification status (what was paid to each only for roles that can see finance).",
    needs: "contacts.read",
    mustCite: false,
    placeholder: "Which vendors are not verified yet?",
  },
  {
    key: "contract",
    label: "Contract Review Assistant",
    description: "Contracts and insurance on record: terms you wrote down, dates, notice periods. Not legal advice.",
    needs: "documents.read",
    mustCite: false,
    placeholder: "Which contracts need notice soon, and what did we note about their terms?",
  },
  {
    key: "operations",
    label: "Company Operations Assistant",
    description: "Tasks, the calendar, risks and incidents.",
    needs: "tasks.read",
    mustCite: false,
    placeholder: "What should I focus on this week?",
  },
  {
    key: "executive",
    label: "Executive Reporting Assistant",
    description: "Writes a short briefing from the Executive Command Center numbers.",
    needs: "content.read",
    mustCite: false,
    placeholder: "Write this week's owner briefing.",
  },
];

export const assistantFor = (key: string) => ASSISTANTS.find((a) => a.key === key) ?? null;

export const AI_STATUS_LABELS: Record<string, string> = {
  answered: "Answered",
  no_source: "No source in the library",
  refused: "Not allowed",
  limit: "Daily limit reached",
  error: "Could not answer",
  disabled: "AI is switched off",
};

/** The model and its published price (Cloudflare pricing page, checked 2026-12-01). */
export const AI_MODEL = "@cf/meta/llama-3.1-8b-instruct-fp8-fast";
export const NEURONS_PER_M_INPUT = 4119;
export const NEURONS_PER_M_OUTPUT = 34868;
/** Cloudflare's free allowance is 10,000 Neurons per UTC day; the site stops well before it. */
export const FREE_NEURONS_PER_DAY = 10_000;
export const DAILY_NEURON_CAP = 7_000;
export const MAX_OUTPUT_TOKENS = 700;
export const MAX_REQUESTS_PER_PERSON_PER_DAY = 40;

export const neuronsFor = (inputTokens: number, outputTokens: number) => (inputTokens * NEURONS_PER_M_INPUT + outputTokens * NEURONS_PER_M_OUTPUT) / 1_000_000;
