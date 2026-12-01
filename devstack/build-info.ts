// Build details baked into the app at build time (shown on /health and the
// System page): git commit, branch, time, and whether there were uncommitted changes.

import { execSync } from "node:child_process";

function git(args: string): string {
  try {
    return execSync(`git ${args}`, { stdio: ["ignore", "pipe", "ignore"] }).toString().trim();
  } catch {
    return "unknown";
  }
}

export function buildInfoDefine(): Record<string, string> {
  const info = {
    commit: git("rev-parse --short HEAD"),
    branch: git("rev-parse --abbrev-ref HEAD"),
    builtAt: new Date().toISOString(),
    dirty: git("status --porcelain") !== "",
  };
  return { __BUILD_INFO__: JSON.stringify(info) };
}
