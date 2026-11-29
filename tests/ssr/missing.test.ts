/**
 * P1 — malformed URL input and missing-page rendering.
 *
 * `withStatus` never throws for malformed paths; it normalizes or reports a
 * status. The built-in `MissingPage` renders inside the app shell with a 404,
 * no page `<title>`, and the requested path echoed in `role="status"`.
 *
 * Recorded normalization (runtime):
 * - `""` and `"?"` resolve to `/` (200 home);
 * - `"about"` is treated as root-relative (200 about);
 * - `"/?x=1"` ignores the query for routing (200 home);
 * - a query or trailing slash is stripped from the `Page not found:` message.
 */

import { beforeAll, describe, expect, test } from "bun:test";
import { expectMarker } from "../helpers/html";

interface ServerStatusResult {
  html: string;
  status: number;
}

type Renderer = (request: { url: string | URL }) => Promise<ServerStatusResult>;

type Outcome =
  | { kind: "html"; status: number; html: string }
  | { kind: "error"; error: unknown };

const HOME_MARKER = "Notes from the workbench";
const ABOUT_MARKER = "Fullstack developer · Bun and TypeScript";

const CASES = [
  { label: "empty string", url: "", status: 200, marker: HOME_MARKER },
  { label: "no leading slash", url: "about", status: 200, marker: ABOUT_MARKER },
  { label: "query-only root", url: "/?x=1", status: 200, marker: HOME_MARKER },
  { label: "bare query mark", url: "?", status: 200, marker: HOME_MARKER },
  { label: "double-encoded dot", url: "/%252e", status: 404 },
  { label: "encoded traversal", url: "/..%2f..%2fetc%2fpasswd", status: 404 },
  { label: "null byte", url: "/%00", status: 404 },
  { label: "very long path", url: `/${"a".repeat(8192)}`, status: 404 },
] as const;

let App: Renderer;

beforeAll(async () => {
  const mod = await import("../../client");
  App = (mod as unknown as { default: Renderer }).default;
});

async function probe(url: string): Promise<Outcome> {
  try {
    const { html, status } = await App.withStatus({ url });
    return { kind: "html", html, status };
  } catch (error) {
    return { kind: "error", error };
  }
}

function expectDocument(html: string): void {
  expect(html.startsWith("<!doctype html>")).toBe(true);
  expect(html).toContain("<html");
  expect(html.endsWith("</html>")).toBe(true);
}

describe("malformed URL input", () => {
  for (const entry of CASES) {
    test(`${entry.label} does not throw and reports ${entry.status}`, async () => {
      const outcome = await probe(entry.url);

      expect(outcome.kind).toBe("html");
      if (outcome.kind !== "html") return;

      expect(outcome.status).toBe(entry.status);
      expectDocument(outcome.html);

      if (entry.status === 200) {
        expectMarker(outcome.html, entry.marker);
        expect(outcome.html).not.toContain("Page not found");
      } else {
        expectMarker(outcome.html, "Page not found:");
        expect(outcome.html).toContain('data-error="404"');
        expect(outcome.html).not.toContain(HOME_MARKER);
        expect(outcome.html).not.toContain(ABOUT_MARKER);
      }
    });
  }
});

describe("missing page", () => {
  test("unknown path renders MissingPage inside the shell with 404", async () => {
    const { html, status } = await App.withStatus({ url: "/nope/deep/path" });

    expect(status).toBe(404);
    expectDocument(html);
    expect(html).toContain('data-error="404"');
    expect(html).toContain('role="status"');
    expectMarker(html, "Page not found: /nope/deep/path");

    // The shared shell is still present; the missing page owns no head tags.
    expect(html).toContain("app-siteNav");
    expect(html).toContain("markjotep");
    expect(html).not.toContain("<title");
    expect(html).not.toContain("/pages/home/home.css");
    expect(html).toContain('<base href="/"');
  });

  test("query strings are stripped from the missing-path message", async () => {
    const { html, status } = await App.withStatus({ url: "/nope?x=1" });

    expect(status).toBe(404);
    expectMarker(html, "Page not found: /nope");
    expect(html).not.toContain("Page not found: /nope?x=1");
  });

  test("a trailing slash is normalized in the missing-path message", async () => {
    const { html, status } = await App.withStatus({ url: "/missing/" });

    expect(status).toBe(404);
    expectMarker(html, "Page not found: /missing");
    expect(html).not.toContain("Page not found: /missing/");
  });

  test("markup in the missing path is percent-encoded, not echoed as HTML", async () => {
    const { html, status } = await App.withStatus({
      url: "/<script>alert(1)</script>",
    });

    expect(status).toBe(404);
    expect(html).not.toContain("<script>alert(1)</script>");
    expectMarker(html, "Page not found: /%3Cscript%3Ealert(1)%3C/script%3E");
  });
});
