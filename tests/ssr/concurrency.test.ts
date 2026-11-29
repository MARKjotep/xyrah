/**
 * P1 — 50 concurrent `App.withStatus` renders across the three landing routes.
 *
 * Proves per-request isolation: every document keeps its own page title,
 * stylesheet, body class and marker, with no cross-request bleed from the
 * shared `Yvee` instance or the lazy view modules.
 */

import { beforeAll, describe, expect, test } from "bun:test";
import { getBaseHref } from "../helpers/html";

interface ServerStatusResult {
  html: string;
  status: number;
}

type Renderer = (request: { url: string | URL }) => Promise<ServerStatusResult>;

const PAGES = [
  {
    path: "/",
    title: "Home · markjotep",
    marker: "Notes from the workbench",
    pageClass: "home-page",
    stylesheet: "/pages/home/home.css",
  },
  {
    path: "/about",
    title: "About me · markjotep",
    marker: "Fullstack developer · Bun and TypeScript",
    pageClass: "about-page",
    stylesheet: "/pages/about/about.css",
  },
  {
    path: "/garden",
    title: "Garden · markjotep",
    marker: "The garden",
    pageClass: "garden-page",
    stylesheet: "/pages/garden/garden.css",
  },
] as const;

const PARALLEL_CALLS = 50;

let App: Renderer;

beforeAll(async () => {
  const mod = await import("../../client");
  App = (mod as unknown as { default: Renderer }).default;
});

describe("concurrent SSR renders", () => {
  test("50 parallel renders are independent, complete documents", async () => {
    const requests = Array.from({ length: PARALLEL_CALLS }, (_, index) => {
      const page = PAGES[index % PAGES.length];
      return App.withStatus({ url: page.path }).then((result) => ({ page, result }));
    });

    const settled = await Promise.all(requests);
    expect(settled).toHaveLength(PARALLEL_CALLS);

    const perPage = new Map<string, number>();

    for (const { page, result } of settled) {
      const { html, status } = result;

      expect(status).toBe(200);
      expect(html.startsWith("<!doctype html>")).toBe(true);
      expect(html).toContain("<html");
      expect(html.endsWith("</html>")).toBe(true);
      expect(getBaseHref(html)).toBe("/");

      // Exactly one title, and it belongs to the page this call requested.
      expect(html.split("<title").length - 1).toBe(1);
      expect(/<title[^>]*>([^<]*)<\/title>/.exec(html)?.[1]).toBe(page.title);

      expect(html).toContain(`class="${page.pageClass}"`);
      expect(html).toContain(page.marker);
      expect(html.split(page.stylesheet).length - 1).toBe(1);
      expect(html).not.toContain("Page not found");

      // No other page's title, body class or stylesheet bled into this document.
      for (const other of PAGES) {
        if (other.pageClass === page.pageClass) continue;
        expect(html).not.toContain(`class="${other.pageClass}"`);
        expect(html).not.toContain(other.stylesheet);
        expect(/<title[^>]*>([^<]*)<\/title>/.exec(html)?.[1]).not.toBe(other.title);
      }

      perPage.set(page.path, (perPage.get(page.path) ?? 0) + 1);
    }

    // Mix check: every route took part in the burst.
    expect([...perPage.keys()].sort()).toEqual(PAGES.map((page) => page.path).sort());
    expect([...perPage.values()].reduce((total, count) => total + count, 0)).toBe(PARALLEL_CALLS);
  });
});
