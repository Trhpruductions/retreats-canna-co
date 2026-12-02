// Forms must come from this site. In-app browsers (Gmail on iPhone) may send
// no Origin, or "null", so Sec-Fetch-Site or a same-site Referer decides then.

import { describe, expect, it } from "vitest";

import { crossSiteWriteRefusal } from "~/lib/http.server";

const post = (headers: Record<string, string>) =>
  new Request("https://retreatscannaco.com/age-check", { method: "POST", headers: { Host: "retreatscannaco.com", ...headers } });

describe("cross-site form check", () => {
  it("accepts posts from this site", () => {
    expect(crossSiteWriteRefusal(post({ Origin: "https://retreatscannaco.com" }))).toBeNull();
    expect(crossSiteWriteRefusal(post({ Origin: "null", "Sec-Fetch-Site": "same-origin" }))).toBeNull();
    expect(crossSiteWriteRefusal(post({ "Sec-Fetch-Site": "same-origin" }))).toBeNull();
    expect(crossSiteWriteRefusal(post({ Origin: "null", Referer: "https://retreatscannaco.com/account/verify?token=x" }))).toBeNull();
    expect(crossSiteWriteRefusal(post({ Referer: "https://retreatscannaco.com/" }))).toBeNull();
  });

  it("refuses posts from anywhere else", () => {
    expect(crossSiteWriteRefusal(post({ Origin: "https://evil.example" }))?.status).toBe(403);
    expect(crossSiteWriteRefusal(post({ Origin: "https://evil.example", "Sec-Fetch-Site": "same-origin" }))?.status).toBe(403);
    expect(crossSiteWriteRefusal(post({ Origin: "null", "Sec-Fetch-Site": "cross-site", Referer: "https://retreatscannaco.com/" }))?.status).toBe(403);
    expect(crossSiteWriteRefusal(post({ Referer: "https://evil.example/" }))?.status).toBe(403);
    expect(crossSiteWriteRefusal(post({ Origin: "null" }))?.status).toBe(403);
    expect(crossSiteWriteRefusal(post({}))?.status).toBe(403);
  });

  it("does not check reads", () => {
    expect(crossSiteWriteRefusal(new Request("https://retreatscannaco.com/", { headers: { Origin: "https://evil.example" } }))).toBeNull();
  });
});
