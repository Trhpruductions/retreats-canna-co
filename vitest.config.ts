import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

// Unit tests for the pure rules (validation, parsing, wording checks). They run
// in plain Node, without the Cloudflare runtime or a database.
export default defineConfig({
  resolve: {
    tsconfigPaths: true,
    alias: { "cloudflare:workers": fileURLToPath(new URL("./tests/cloudflare-workers-stub.ts", import.meta.url)) },
  },
  test: { include: ["tests/**/*.test.ts"], environment: "node" },
});
