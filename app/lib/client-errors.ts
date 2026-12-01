// In the browser: reports errors to /api/client-error so they are not lost in
// a visitor's console. Covers JavaScript errors, unhandled promise
// rejections, React crashes (via reportClientError from error boundaries),
// failed requests (5xx and network failures from fetch, which also carries
// React Router's own data requests) and console.error calls. Each distinct
// message is sent at most once per page view, and at most 15 per page view.

type Report = {
  kind: "error" | "unhandledrejection" | "react" | "fetch" | "console";
  message: string;
  stack?: string;
  source?: string;
  url?: string;
  method?: string;
  status?: number;
  requestId?: string;
};

const seen = new Set<string>();
let sent = 0;
let installed = false;
const ENDPOINT = "/api/client-error";

export function reportClientError(report: Report): void {
  if (typeof window === "undefined") return;
  const key = `${report.kind}|${report.message}|${report.url ?? ""}`;
  if (seen.has(key) || sent >= 15) return;
  seen.add(key);
  sent += 1;
  const body = JSON.stringify({ ...report, page: window.location.pathname });
  try {
    const blob = new Blob([body], { type: "application/json" });
    if (!navigator.sendBeacon?.(ENDPOINT, blob)) {
      void originalFetch?.(ENDPOINT, { method: "POST", body, headers: { "Content-Type": "application/json" }, keepalive: true });
    }
  } catch {
    /* reporting must never cause another error */
  }
}

let originalFetch: typeof fetch | undefined;

export function installClientErrorReporting(): void {
  if (typeof window === "undefined" || installed) return;
  installed = true;
  originalFetch = window.fetch.bind(window);

  window.addEventListener("error", (event) => {
    const err = event.error as Error | undefined;
    reportClientError({ kind: "error", message: err?.message ?? event.message, stack: err?.stack, source: `${event.filename}:${event.lineno}:${event.colno}` });
  });
  window.addEventListener("unhandledrejection", (event) => {
    const reason = event.reason as Error | string | undefined;
    reportClientError({ kind: "unhandledrejection", message: typeof reason === "string" ? reason : reason?.message ?? "Unhandled promise rejection", stack: typeof reason === "object" ? reason?.stack : undefined });
  });

  window.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    const method = (init?.method ?? (typeof input === "object" && "method" in input ? input.method : "GET")).toUpperCase();
    try {
      const response = await originalFetch!(input, init);
      if (response.status >= 500 && !url.includes(ENDPOINT)) {
        reportClientError({ kind: "fetch", message: `Request failed with ${response.status}`, url, method, status: response.status, requestId: response.headers.get("X-Request-Id") ?? undefined });
      }
      return response;
    } catch (error) {
      if (!url.includes(ENDPOINT) && !(error instanceof DOMException && error.name === "AbortError")) {
        reportClientError({ kind: "fetch", message: `Request could not be sent: ${(error as Error).message}`, url, method });
      }
      throw error;
    }
  };

  const consoleError = console.error.bind(console);
  console.error = (...args: unknown[]) => {
    consoleError(...args);
    const first = args[0];
    const message = first instanceof Error ? first.message : typeof first === "string" ? first : "console.error";
    reportClientError({ kind: "console", message: message.slice(0, 300), stack: first instanceof Error ? first.stack : undefined });
  };
}
