import { describe, expect, it } from "vitest";

// sniffImage only inspects bytes, so it can be tested without a database.
import { sniffImage } from "~/lib/admin/media.server";

const png = (w: number, h: number) => {
  const b = new Uint8Array(33);
  b.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const v = new DataView(b.buffer);
  v.setUint32(16, w);
  v.setUint32(20, h);
  return b;
};

describe("image recognition", () => {
  it("reads a PNG's size from its bytes", () => {
    expect(sniffImage(png(64, 48))).toMatchObject({ contentType: "image/png", width: 64, height: 48 });
  });
  it("reads a GIF", () => {
    const b = new Uint8Array(16);
    b.set([...new TextEncoder().encode("GIF89a"), 10, 0, 20, 0]);
    expect(sniffImage(b)).toMatchObject({ contentType: "image/gif", width: 10, height: 20 });
  });
  it("refuses SVG and text, whatever the file is called", () => {
    expect(sniffImage(new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg"><script/></svg>'))).toBeNull();
    expect(sniffImage(new TextEncoder().encode("hello"))).toBeNull();
  });
});
