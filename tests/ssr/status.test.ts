/**
 * P1 — `App.withStatus` status propagation (Yvee SSR contract).
 *
 * Facts characterized here (runtime, not docs):
 * - `withStatus({ url })` returns `{ html, status }` for the built client entry
 *   (`../../client`), which only exports the renderer, not the `Yvee` instance.
 * - Registered landing routes render 200.
 * - An unregistered URL renders the built-in `MissingPage` inside the app
 *   shell and reports 404 — it is never a 200 with landing-page content.
 *
 * Direct renderer calls are used (no HTTP hop); `tests/ssr/baseline.test.ts`
 * characterizes the HTTP status path through Rossa.
 */

import { beforeAll, describe, expect, test } from "bun:test";
import { expectMarker } from "../helpers/html";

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
    path: "/",
    page: "home",
    marker: "Notes from the workbench",
    pageClass: "home-page",
  },
  {
    path: "/about",
    page: "about",
    marker: "Fullstack developer · Bun and TypeScript",
    pageClass: "about-page",
  },
  {
    path: "/garden",
    page: "garden",
    marker: "The garden",
    pageClass: "garden-page",
  },
] as const;

let App: Renderer;

beforeAll(async () => {
  const mod = await import("../../client");
  App = (mod as unknown as { default: Renderer }).default;
});

function expectCompleteDocument(html: string): void {
  expect(html.startsWith("<!doctype html>")).toBe(true);
  expect(html).toContain("<html");
  expect(html.endsWith("</html>")).toBe(true);
}

describe("registered routes", () => {
  for (const page of PAGES) {
    test(`withStatus(${page.path}) reports 200 with page content`, async () => {
      const { html, status } = await App.withStatus({ url: page.path });

      expect(status).toBe(200);
      expectCompleteDocument(html);
      expectMarker(html, page.marker);
      expect(html).toContain(`class="${page.pageClass}"`);
      expect(html).not.toContain("Page not found");
    });
  }

  test("query strings do not change a registered route's status", async () => {
    const results = await Promise.all([
      App.withStatus({ url: "/about?tab=1" }),
      App.withStatus({ url: "/garden?sort=new" }),
      App.withStatus({ url: "/?ref=test" }),
    ]);

    expect(results.map((result) => result.status)).toEqual([200, 200, 200]);
  });
});

describe("unregistered routes", () => {
  test("Yvee exports MissingPage and FailurePage page classes", async () => {
    const { FailurePage, MissingPage, Page } = await import("yvee");

    expect(new MissingPage()).toBeInstanceOf(Page);
    expect(new FailurePage()).toBeInstanceOf(Page);
    // Class defaults; `withStatus` assigns the requested status (404 missing,
    // 500 failure) when it renders the document.
    expect(new MissingPage().status).toBe(200);
    expect(new FailurePage().status).toBe(500);
  });

  test("deep unknown path reports 404, not a false 200", async () => {
    const { html, status } = await App.withStatus({ url: "/nope/deep/path" });

    expect(status).toBe(404);
    expectCompleteDocument(html);
    expectMarker(html, "Page not found: /nope/deep/path");

    // The shell still renders, but no landing page body leaked into the 404.
    expect(html).toContain("app-siteNav");
    for (const page of PAGES) {
      expect(html).not.toContain(page.marker);
      expect(html).not.toContain(`class="${page.pageClass}"`);
    }
  });

  test("an explicit error status renders FailurePage, not 200", async () => {
    const { html, status } = await App.withStatus({ url: "/", error: 500 });

    expect(status).toBe(500);
    expect(html.startsWith("<!doctype html>")).toBe(true);
    expect(html.endsWith("</html>")).toBe(true);
    expect(html).toContain('data-error="500"');
    expect(html).toContain('role="alert"');
    expectMarker(html, "This page could not be loaded.");

    // The successful page content is not rendered for a failure status.
    expect(html).not.toContain(PAGES[0].marker);
    expect(html).not.toContain("<title");
  });

  test("unknown single segment reports 404", async () => {
    const { html, status } = await App.withStatus({ url: "/missing" });

    expect(status).toBe(404);
    expectMarker(html, "Page not found: /missing");
    expect(html).toContain('data-error="404"');
    expect(html).toContain('role="status"');
  });

  test("status agrees across static and dynamic unknown paths", async () => {
    const paths = ["/missing", "/nope/deep/path", "/assets/app.js.map"];
    const statuses = await Promise.all(
      paths.map(async (path) => (await App.withStatus({ url: path })).status),
    );

    expect(statuses).toEqual([404, 404, 404]);
  });
});
