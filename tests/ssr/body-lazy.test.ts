/**
 * P1 — lazy `Page.body()` resolution under the module cache.
 *
 * Every landing route returns `body()` as a dynamic `import("./<page>.view")`.
 * The first render resolves that module; later renders hit the module cache.
 * Both must succeed and produce the same normalized document.
 */

import { beforeAll, describe, expect, test } from "bun:test";
import { expectMarker } from "../helpers/html";

interface ServerStatusResult {
  html: string;
  status: number;
}

type Renderer = (request: { url: string | URL }) => Promise<ServerStatusResult>;

const PAGES = [
  {
    path: "/",
    page: "home",
    marker: "Notes from the workbench",
    pageClass: "home-page",
    stylesheet: "/pages/home/home.css",
  },
  {
    path: "/about",
    page: "about",
    marker: "Fullstack developer · Bun and TypeScript",
    pageClass: "about-page",
    stylesheet: "/pages/about/about.css",
  },
  {
    path: "/garden",
    page: "garden",
    marker: "The garden",
    pageClass: "garden-page",
    stylesheet: "/pages/garden/garden.css",
  },
] as const;

let App: Renderer;

beforeAll(async () => {
  const mod = await import("../../client");
  App = (mod as unknown as { default: Renderer }).default;
});

/** Whitespace-insensitive document comparison. */
function normalize(html: string): string {
  return html.replace(/\s+/g, " ").trim();
}

describe("lazy body()", () => {
  for (const page of PAGES) {
    test(`${page.path}: two consecutive renders are structurally identical`, async () => {
      const first = await App.withStatus({ url: page.path });
      const second = await App.withStatus({ url: page.path });

      expect(first.status).toBe(200);
      expect(second.status).toBe(200);

      for (const result of [first, second]) {
        expect(result.html.startsWith("<!doctype html>")).toBe(true);
        expect(result.html.endsWith("</html>")).toBe(true);
        expectMarker(result.html, page.marker);
        expect(result.html).toContain(`class="${page.pageClass}"`);
        expect(result.html.split(page.stylesheet)).toHaveLength(2); // once
      }

      expect(normalize(second.html)).toBe(normalize(first.html));
    });
  }

  test("interleaving pages does not corrupt cached view modules", async () => {
    const order = ["/", "/about", "/garden", "/", "/about", "/garden"] as const;
    const warm = new Map<string, string>();

    for (const [index, path] of order.entries()) {
      const { html, status } = await App.withStatus({ url: path });
      expect(status).toBe(200);

      const page = PAGES.find((candidate) => candidate.path === path);
      expect(page).toBeDefined();
      expectMarker(html, page!.marker);

      const previous = warm.get(path);
      if (index >= 3) {
        expect(normalize(html)).toBe(previous as string);
      } else {
        warm.set(path, normalize(html));
      }
    }
  });
});
