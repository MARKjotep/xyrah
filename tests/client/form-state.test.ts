/**
 * Lab CSRF form — the yvee 0.1.4 adoption at the view boundary.
 *
 * The form state module now submits through `requestForm` (which forwards to
 * `requestJSON`'s `csrf` option) instead of a hand-rolled token reader and
 * `fetch`. These probes pin the wire shape the server still expects
 * (`x-csrf-token` header + `csrfToken` JSON field + `message`) and the result
 * markup the Playwright lab spec reads (`data-testid`, `data-status`,
 * success/failure classes).
 *
 * `ensureCsrfToken()` is browser-gated by `isClient` and cannot run in Bun;
 * its mount status line stays covered by `tests/e2e/lab.e2e.ts`.
 */

import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { renderDom } from "yvee";
import { message, result, send } from "../../src/pages/lab/form/state";

interface FetchCall {
  url: string;
  init: RequestInit | undefined;
}

const originalFetch = globalThis.fetch;

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

function recordFetch(
  handler: (call: FetchCall) => Response | Promise<Response>,
): FetchCall[] {
  const calls: FetchCall[] = [];
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    const call = { url, init };
    calls.push(call);
    return handler(call);
  }) as typeof fetch;
  return calls;
}

function bodyJSON(init: RequestInit | undefined): Record<string, unknown> {
  return JSON.parse(String(init?.body ?? "{}")) as Record<string, unknown>;
}

function headerOf(init: RequestInit | undefined, name: string): string | null {
  return new Headers(init?.headers).get(name);
}

function installDocument(cookie: string): () => void {
  const globals = globalThis as unknown as { document?: unknown };
  const previous = globals.document;
  const document = { cookie };
  globals.document = document;
  return () => {
    if (previous === undefined) delete globals.document;
    else globals.document = previous;
  };
}

async function resultHTML(): Promise<string> {
  return (await renderDom(result.value as never)).ctx;
}

beforeEach(() => {
  message.value = "hello from the form lab";
  result.value = "No request sent yet.";
});

afterEach(() => {
  globalThis.fetch = originalFetch;
  delete (globalThis as unknown as { document?: unknown }).document;
});

describe("lab form — with token", () => {
  test("posts the header, body field, and message the server expects", async () => {
    const restore = installDocument("csrf_token=probe-token");
    const calls = recordFetch(() => jsonResponse({ ok: true, echo: "e2e message" }));

    try {
      message.value = "e2e message";
      await send(true);
    } finally {
      restore();
    }

    expect(calls.length).toBe(1);
    expect(calls[0]!.url).toBe("/lab/api/form");
    expect(calls[0]!.init?.method).toBe("POST");
    expect(headerOf(calls[0]!.init, "content-type")).toBe("application/json");
    expect(headerOf(calls[0]!.init, "x-csrf-token")).toBe("probe-token");
    expect(bodyJSON(calls[0]!.init)).toEqual({
      message: "e2e message",
      csrfToken: "probe-token",
    });

    const html = await resultHTML();
    expect(html).toContain('data-testid="form-result"');
    expect(html).toContain('data-status="200"');
    expect(html).toContain("lab_form-success");
    expect(html).toContain("accepted");
    expect(html).toContain("e2e message");
  });

  test("a cold load mints the token through the csrf endpoint before submitting", async () => {
    const document = { cookie: "" };
    const globals = globalThis as unknown as { document?: unknown };
    const previous = globals.document;
    globals.document = document;

    const calls = recordFetch((call) => {
      if (call.url === "/lab/api/csrf") {
        // The real route sets the readable double-submit cookie.
        document.cookie = "csrf_token=minted-token";
        return jsonResponse({ success: true, csrfToken: "minted-token" });
      }
      return jsonResponse({ ok: true, echo: "cold" });
    });

    try {
      message.value = "cold";
      await send(true);
    } finally {
      if (previous === undefined) delete globals.document;
      else globals.document = previous;
    }

    expect(calls.map((call) => call.url)).toEqual(["/lab/api/csrf", "/lab/api/form"]);
    expect(calls[0]!.init?.method).toBe("GET");
    expect(headerOf(calls[1]!.init, "x-csrf-token")).toBe("minted-token");
    expect(bodyJSON(calls[1]!.init)).toEqual({
      message: "cold",
      csrfToken: "minted-token",
    });
    expect(await resultHTML()).toContain('data-status="200"');
  });
});

describe("lab form — without token", () => {
  test("keeps the explicit empty body token and omits the CSRF header", async () => {
    const restore = installDocument("csrf_token=probe-token");
    const calls = recordFetch(() =>
      jsonResponse({ success: false, error: "CSRF Token Validation Failed" }, 403),
    );

    try {
      message.value = "no token";
      await send(false);
    } finally {
      restore();
    }

    expect(calls.length).toBe(1);
    expect(headerOf(calls[0]!.init, "x-csrf-token")).toBeNull();
    expect(bodyJSON(calls[0]!.init)).toEqual({ csrfToken: "", message: "no token" });

    const html = await resultHTML();
    expect(html).toContain('data-status="403"');
    expect(html).toContain("lab_form-failure");
    expect(html).toContain("rejected");
    expect(html).toContain("CSRF Token Validation Failed");
  });
});

describe("lab form — network failure", () => {
  test("renders the network branch without a data-status attribute", async () => {
    const restore = installDocument("csrf_token=probe-token");
    globalThis.fetch = (async () => {
      throw new TypeError("offline");
    }) as unknown as typeof fetch;

    try {
      await send(true);
    } finally {
      restore();
    }

    const html = await resultHTML();
    expect(html).toContain('data-testid="form-result"');
    expect(html).toContain("Network error: offline");
    expect(html).not.toContain("data-status=");
  });
});
