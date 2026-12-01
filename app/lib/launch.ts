// The launch list: what visitors are told and what they can choose. Shared by
// the browser (the signup form) and the server (validation), so the wording a
// person agrees to is exactly the wording that is stored with their address.

export const LAUNCH_INTERESTS = [
  { value: "launch", label: "The product launch" },
  { value: "updates", label: "Company news and milestones" },
  { value: "community", label: "Community events and announcements" },
] as const;

export type LaunchInterest = (typeof LAUNCH_INTERESTS)[number]["value"];

/** Shown next to the tick box, and stored with each signup as the record of consent. */
export const LAUNCH_CONSENT_TEXT =
  "I am 21 or older, and I agree that Retreats Canna Co. may email me about the topics I chose. I can ask to be removed at any time.";

export type LaunchResult =
  | { status: "joined" }
  | { status: "invalid"; errors: Record<string, string>; email: string }
  | { status: "error"; message: string; email: string };

export function isLaunchInterest(value: unknown): value is LaunchInterest {
  return LAUNCH_INTERESTS.some((item) => item.value === value);
}

export function validEmail(value: string): boolean {
  return value.length <= 200 && /^[^\s@<>()[\]\\,;:"]+@[^\s@<>()[\]\\,;:"]+\.[^\s@<>()[\]\\,;:"]{2,}$/.test(value);
}
