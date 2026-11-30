// Stand-in for the "cloudflare:workers" module when unit tests run in plain
// Node. Tests here never touch the database or secrets.
export const env = {} as Record<string, unknown>;
