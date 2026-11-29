/**
 * P1 — `Page.head()` merged with the app-level head.
 *
 * Characterizes the built landing app's SSR head:
 * - per-page `<title>` / `<meta name="description">` text,
 * - the app-level favicon,
 * - `/app.css` (emitted as `././app.css`, resolved through `<base href="/">`),
 * - the per-page `/pages/<page>/<page>.css`,
 * each emitted exactly once, with a stable relative order across renders.
 */

import { beforeAll, describe, expect, test } from "bun:test";
import { collectLinks, getBaseHref } from "../helpers/html";

interface ServerStatusResult {
  html: string;
  status: number;
}

type Renderer = (request: { url: string | URL }) => Promise<ServerStatusResult>;

const PAGES = [
  {
    path: "/",
    page: "home",
    title: "Home · markjotep",
    description: "Notes, projects, and experiments from markjotep.",
    stylesheet: "/pages/home/home.css",
  },
  {
    path: "/about",
    page: "about",
    title: "About me · markjotep",
    description: "A short bio for markjotep: fullstack developer, designer, and tinkerer.",
    stylesheet: "/pages/about/about.css",
  },
  {
    path: "/garden",
    page: "garden",
    title: "Garden · markjotep",
    description: "A small garden of web apps and experiments by markjotep.",
    stylesheet: "/pages/garden/garden.css",
  },
] as const;

let App: Renderer;

beforeAll(async () => {
  const mod = await import("../../client");
  App = (mod as unknown as { default: Renderer }).default;
});

function count(html: string, needle: string): number {
  if (needle.length === 0) throw new Error("count() needs a non-empty needle");
  return html.split(needle).length - 1;
}

function headOf(html: string): string {
  const end = html.indexOf("</head>");
  return end === -1 ? html : html.slice(0, end + "</head>".length);
}

/** Tag-level signature of the head, preserving order. */
function headTokens(head: string): string[] {
  return Array.from(
    head.matchAll(/<(base|meta|title|link|script)\b[^>]*>/gi),
    (match) => match[0],
  );
}

function resolved(href: string, base: string | null): string {
  return new URL(href, new URL(base ?? "/", "http://ssr.test/")).pathname;
}

function titleOf(html: string): string | null {
  return /<title[^>]*>([^<]*)<\/title>/.exec(html)?.[1] ?? null;
}

function descriptionOf(html: string): string | null {
  return /<meta\s+name="description"\s+content="([^"]*)"/.exec(html)?.[1] ?? null;
}

function faviconHref(head: string): string | null {
  const tag = /<link\b[^>]*\brel="icon"[^>]*>/i.exec(head)?.[0];
  if (!tag) return null;
  return /\bhref="([^"]*)"/i.exec(tag)?.[1] ?? null;
}

describe("head merge", () => {
  for (const page of PAGES) {
    test(`${page.path}: title, description, favicon, /app.css and page CSS appear once`, async () => {
      const first = await App.withStatus({ url: page.path });
      const second = await App.withStatus({ url: page.path });

      expect(first.status).toBe(200);
      expect(second.status).toBe(200);

      for (const html of [first.html, second.html]) {
        const base = getBaseHref(html);
        expect(base).toBe("/");

        const head = headOf(html);
        expect(titleOf(html)).toBe(page.title);
        expect(descriptionOf(html)).toBe(page.description);
        expect(count(html, "<title")).toBe(1);
        expect(count(html, 'name="description"')).toBe(1);

        const icon = faviconHref(head);
        expect(icon).not.toBeNull();
        expect(resolved(icon as string, base)).toBe("/static/favicon.svg");
        expect(count(html, 'rel="icon"')).toBe(1);
        expect(count(html, icon as string)).toBe(1);

        const stylesheets = collectLinks(html).map((href) => resolved(href, base));
        expect(stylesheets.filter((href) => href === "/app.css")).toHaveLength(1);
        expect(stylesheets.filter((href) => href === page.stylesheet)).toHaveLength(1);
        expect(stylesheets).toEqual(["/app.css", page.stylesheet]);

        // Root-relative page CSS next to the root-relative app CSS: no duplicate
        // page stylesheet is emitted by the head merge.
        expect(count(html, page.stylesheet)).toBe(1);
      }

      // The documented order is stable: favicon → app CSS → title →
      // description → page CSS. Characterized, not prescribed by the framework.
      const head = headOf(first.html);
      const icon = faviconHref(head) as string;
      const stylesheets = collectLinks(head);
      const appCss = stylesheets.find(
        (href) => resolved(href, getBaseHref(first.html)) === "/app.css",
      ) as string;
      const pageCss = stylesheets.find(
        (href) => resolved(href, getBaseHref(first.html)) === page.stylesheet,
      ) as string;

      const positions = [
        head.indexOf(icon),
        head.indexOf(appCss),
        head.indexOf("<title"),
        head.indexOf('name="description"'),
        head.indexOf(pageCss),
      ];
      expect(positions.every((position) => position >= 0)).toBe(true);
      expect(positions).toEqual([...positions].sort((a, b) => a - b));

      // Two consecutive renders produce the same head, token for token.
      expect(headTokens(headOf(second.html))).toEqual(headTokens(head));
      expect(headOf(second.html)).toBe(head);
    });
  }

  test("each page's head owns only its own page stylesheet and title", async () => {
    const results = await Promise.all(
      PAGES.map(async (page) => ({
        page,
        html: (await App.withStatus({ url: page.path })).html,
      })),
    );

    for (const { page, html } of results) {
      const base = getBaseHref(html);
      const stylesheets = collectLinks(html).map((href) => resolved(href, base));

      expect(stylesheets).toEqual(["/app.css", page.stylesheet]);
      expect(titleOf(html)).toBe(page.title);

      for (const other of PAGES) {
        if (other.page === page.page) continue;
        expect(stylesheets).not.toContain(other.stylesheet);
        expect(titleOf(html)).not.toBe(other.title);
      }
    }
  });
});
