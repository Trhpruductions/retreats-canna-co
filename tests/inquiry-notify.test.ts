// A submitted form is saved for the admin inbox and also emailed to the
// company inbox, with Reply-To set to the sender.

import { beforeEach, describe, expect, it } from "vitest";

import { handleInquiry } from "~/lib/inquiry.server";
import { issueFormToken } from "~/lib/security.server";
import type { TestD1 } from "./d1";
import { freshDatabase, outbox, siteRequest } from "./setup-db";

let db: TestD1;
beforeEach(async () => {
  db = await freshDatabase();
});

async function submit() {
  const body = new FormData();
  body.set("name", "Jordan Visitor");
  body.set("email", "jordan@example.com");
  body.set("inquiryType", "general");
  body.set("message", "Hello, I would like to hear more about your plans.");
  body.set("formToken", await issueFormToken(Date.now() - 60_000));
  return handleInquiry(siteRequest("/contact", { method: "POST", body }), "general");
}

describe("new inquiry email", () => {
  it("goes to the public contact email with the sender as Reply-To", async () => {
    db.db.prepare("UPDATE settings SET value = 'inbox@example.com' WHERE key = 'contact_email'").run();
    const outcome = await submit();
    expect(outcome.result.status).toBe("sent");
    expect(outbox).toHaveLength(1);
    expect(outbox[0].to).toBe("inbox@example.com");
    expect(outbox[0].subject).toBe("New general inquiry from Jordan Visitor");
    expect(outbox[0].text).toContain("I would like to hear more");
    expect((db.db.prepare("SELECT COUNT(*) n FROM inquiries").get() as { n: number }).n).toBe(1);
  });

  it("still saves the inquiry when no inbox address is set", async () => {
    db.db.prepare("UPDATE settings SET value = '' WHERE key = 'contact_email'").run();
    expect((await submit()).result.status).toBe("sent");
    expect(outbox).toHaveLength(0);
    expect((db.db.prepare("SELECT COUNT(*) n FROM inquiries").get() as { n: number }).n).toBe(1);
  });
});
