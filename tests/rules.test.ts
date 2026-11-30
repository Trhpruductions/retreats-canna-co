import { describe, expect, it } from "vitest";

import { complianceWarnings, linkProblem, urlProblem } from "~/lib/admin/forms";
import { can, enabledPanels } from "~/lib/admin/labels";
import { defaultsOf, defineContent, longText, mergeContent, text } from "~/lib/content";
import { validateInquiry } from "~/lib/inquiries";
import { safeReturnPath } from "~/lib/http.server";
import { slugify } from "~/lib/types";

describe("inquiry validation", () => {
  const good = {
    company: "Test Labs LLC",
    name: "Test Sender",
    email: "Test.Sender@Example.com",
    website: "testlabs.example",
    location: "Austin, Texas",
    capabilities: "We make things in a licensed facility.",
    message: "",
  };

  it("accepts a complete manufacturer inquiry and cleans it", () => {
    const result = validateInquiry("manufacturer", good);
    expect(result.ok).toBe(true);
    expect(result.values.email).toBe("test.sender@example.com");
    expect(result.values.website).toBe("https://testlabs.example");
  });

  it("names every field that needs fixing", () => {
    const result = validateInquiry("manufacturer", { ...good, name: "  ", email: "nope", capabilities: "" });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(Object.keys(result.errors).sort()).toEqual(["capabilities", "email", "name"]);
  });

  it("refuses answers that are too long", () => {
    const result = validateInquiry("general", { name: "A", email: "a@b.co", inquiryType: "general", message: "x".repeat(5000) });
    expect(result.ok).toBe(false);
  });

  it("refuses an inquiry type that is not offered", () => {
    const result = validateInquiry("general", { name: "A", email: "a@b.co", inquiryType: "hack", message: "Hello there, a real message." });
    expect(result.ok).toBe(false);
  });

  it("strips control characters", () => {
    const result = validateInquiry("general", { name: "A\u0000B", email: "a@b.co", inquiryType: "media", message: "Hello there, a real message." });
    expect(result.values.name).toBe("AB");
  });
});

describe("safe redirects", () => {
  it.each([
    ["/news", "/news"],
    ["https://evil.example", "/"],
    ["//evil.example", "/"],
    ["/\\evil.example", "/"],
    ["javascript:alert(1)", "/"],
    [42, "/"],
  ])("%s -> %s", (input, expected) => {
    expect(safeReturnPath(input)).toBe(expected);
  });
});

describe("permissions", () => {
  it("lets an editor change content but not read inquiries", () => {
    expect(can({ role: "editor", disabled: false }, "content.write")).toBe(true);
    expect(can({ role: "editor", disabled: false }, "inquiries.read")).toBe(false);
  });
  it("keeps the compliance switches for owners", () => {
    expect(can({ role: "owner", disabled: false }, "compliance.manage")).toBe(true);
    expect(can({ role: "admin", disabled: false }, "compliance.manage")).toBe(false);
  });
  it("gives a disabled account nothing", () => {
    expect(can({ role: "owner", disabled: true }, "content.read")).toBe(false);
  });
  it("shows every dashboard panel until a choice is saved", () => {
    expect(enabledPanels({})).toHaveLength(5);
    expect(enabledPanels({ dashboard_panels: "news,bogus" })).toEqual(["news"]);
  });
});

describe("claim wording reminders", () => {
  it("flags health, approval, sales and potency wording", () => {
    expect(complianceWarnings("Relieves pain fast")).toHaveLength(2);
    expect(complianceWarnings("FDA-approved")).toHaveLength(1);
    expect(complianceWarnings("Buy now for $20")).toHaveLength(1);
    expect(complianceWarnings("100mg THC per pack")).toHaveLength(1);
  });
  it("stays quiet on ordinary brand copy", () => {
    expect(complianceWarnings("Find your retreat. 42 planned products. One vision.")).toEqual([]);
  });
});

describe("links in admin forms", () => {
  it("accepts https and site paths, refuses scripts", () => {
    expect(urlProblem("https://x.com/a")).toBeNull();
    expect(urlProblem("javascript:alert(1)")).not.toBeNull();
    expect(linkProblem("/news/a")).toBeNull();
    expect(linkProblem("//evil.example")).not.toBeNull();
  });
});

describe("editable text", () => {
  const page = defineContent("t", "Test", { a: text("A", "Alpha"), b: longText("B", "Beta") });
  it("uses saved edits and ignores empty or unknown ones", () => {
    expect(mergeContent(page, { a: "Edited", b: "  ", z: "x" })).toEqual({ a: "Edited", b: "Beta" });
    expect(defaultsOf(page)).toEqual({ a: "Alpha", b: "Beta" });
  });
});

describe("web addresses", () => {
  it("makes clean slugs", () => {
    expect(slugify("Café & Crème Blend!")).toBe("cafe-and-creme-blend");
    expect(slugify("---")).toBe("");
  });
});
