/**
 * P7a bun-test SSR characterization for the six lab pages.
 *
 * Renders the **built** Yvee bundle (`client/index.js`) directly with
 * `App.withStatus({ url })` — no Rossa server, no socket, no HTTP hop. Locks in
 * per page: status 200, `<title>`, the view `<h1>`, the page stylesheet link,
 * `<base href="/">`; and the guard/param rejection statuses Yvee produces.
 *
 * Observed on 2026-11-23 (yvee 0.1.3 / rossa 0.1.3), pinned as
 * characterization:
 *   /lab/params/INVALID -> 403 `data-error="403"`, `role="alert"`
 *   /lab/params         -> 404 `data-error="404"` (missing page, not params)
 *   /lab/nope           -> 404
 *   /lab/params/x/y     -> 404 (extra segment is not a lab route)
 *
 * SSR prerequisite (not a test concern): if `client/index.js` is missing or
 * stale, run `bun run builder/html_builder.ts` (which runs `xessa build` for the
 * `.cssx` style sources first). The
 * `beforeAll` check below fails with that message instead of a bare import
 * error.
 *
 * Probe originated in testsv2/ (2026-11-23 review); moved to tests/ssr on completion.
 */

import { beforeAll, describe, expect, test } from "bun:test";
import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { collectLinks, getBaseHref, resolvedLinks } from "../helpers/html";

const REPO_ROOT = resolve(import.meta.dir, "../..");
const CLIENT_ENTRY = resolve(REPO_ROOT, "client/index.js");

interface ServerStatusResult {
  html: string;
  status: number;
}

interface ServerRequest {
  url: string | URL;
  signal?: AbortSignal;
  error?: number;
}

type Renderer = (request: ServerRequest) => Promise<ServerStatusResult>;

const PAGES = [
  {
    path: "/lab/hydration",
    page: "hydration",
    title: "Hydration lab · markjotep",
    heading: "Hydration lab",
  },
  {
    path: "/lab/guard",
    page: "guard",
    title: "Guard lab · markjotep",
    heading: "Guard lab",
  },
  {
    path: "/lab/form",
    page: "form",
    title: "Form lab · markjotep",
    heading: "Form lab",
  },
  {
    path: "/lab/chat",
    page: "chat",
    title: "Chat lab · markjotep",
    heading: "Chat lab",
  },
  {
    path: "/lab/data",
    page: "data",
    title: "Data lab · markjotep",
    heading: "Data lab",
  },
  {
    path: "/lab/params/valid-slug",
    page: "params",
    title: "Params lab · markjotep",
    heading: "Params lab",
  },
] as const;

let App: Renderer;

beforeAll(async () => {
  if (!existsSync(CLIENT_ENTRY)) {
    throw new Error(
      `SSR prerequisite missing: ${CLIENT_ENTRY}. ` +
        "Build the client first (bun run builder/html_builder.ts, which runs " +
        "xessa build for the .cssx sources before bundling).",
    );
  }

  // Dynamic import after the check, like tests/ssr/{baseline,status}.test.ts,
  // so a missing build reports the message above rather than a resolution error.
  const mod = await import("../../client");
  App = (mod as unknown as { default: Renderer }).default;
});

/** Text inside `<title …>` (yvee adds `data-yv`/`id` attributes). */
function titleText(html: string): string | null {
  return /<title\b[^>]*>([\s\S]*?)<\/title>/i.exec(html)?.[1] ?? null;
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** The view's own `<h1>`, not the same words in the document title. */
function expectHeading(html: string, heading: string): void {
  expect(html).toMatch(new RegExp(`<h1\\b[^>]*>${escapeRegExp(heading)}</h1>`, "i"));
}

function expectCompleteDocument(html: string): void {
  expect(html.startsWith("<!doctype html>")).toBe(true);
  expect(html.endsWith("</html>")).toBe(true);
}

describe("lab SSR pages (built renderer, no server)", () => {
  for (const page of PAGES) {
    test(`withStatus(${page.path}) renders 200 with title, heading and page CSS`, async () => {
      const { html, status } = await App.withStatus({ url: page.path });

      expect(status).toBe(200);
      expectCompleteDocument(html);

      // Title marker: exact text inside <title>, and therefore also a
      // document-level marker.
      expect(titleText(html)).toBe(page.title);
      expect(html).toContain(page.title);

      // View heading rendered as content, not only in the head.
      expectHeading(html, page.heading);

      // Page stylesheet link appears among rel=stylesheet links, and resolves
      // from `<base href="/">` to the page's public asset URL.
      const stylesheets = resolvedLinks(html);
      expect(stylesheets).toEqual(["/app.css", `/pages/lab/${page.page}/${page.page}.css`]);
    });
  }

  test("every lab document declares <base href=\"/\">", async () => {
    for (const page of PAGES) {
      const { html } = await App.withStatus({ url: page.path });
      expect(getBaseHref(html)).toBe("/");
    }
  });

  test("the shared app stylesheet is linked on every lab page", async () => {
    for (const page of PAGES) {
      const { html } = await App.withStatus({ url: page.path });
      expect(collectLinks(html)).toContain("/app.css");
    }
  });
});

describe("lab SSR param guards and unknown paths", () => {
  test("/lab/params/INVALID is a guard-stop 403 error page", async () => {
    const { html, status } = await App.withStatus({ url: "/lab/params/INVALID" });

    expect(status).toBe(403);
    expectCompleteDocument(html);
    expect(html).toContain('data-error="403"');
    expect(html).toContain('role="alert"');
    // The rejected page must not render the params view.
    expect(html).not.toContain("lab_params-heading");
  });

  test("/lab/params without a param is a 404 missing page", async () => {
    const { html, status } = await App.withStatus({ url: "/lab/params" });

    expect(status).toBe(404);
    expect(html).toContain('data-error="404"');
    expect(html).toContain('role="status"');
    expect(html).toContain("Page not found: /lab/params");
    expect(html).not.toContain("lab_params-heading");
  });

  test("unknown /lab/nope is a 404", async () => {
    const { html, status } = await App.withStatus({ url: "/lab/nope" });

    expect(status).toBe(404);
    expect(html).toContain('data-error="404"');
    expect(html).toContain("Page not found: /lab/nope");
  });

  test("extra segment /lab/params/x/y is a 404", async () => {
    const { html, status } = await App.withStatus({ url: "/lab/params/x/y" });

    expect(status).toBe(404);
    expect(html).toContain('data-error="404"');
    expect(html).toContain("Page not found: /lab/params/x/y");
  });
});
