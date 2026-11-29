/**
 * Yvee 0.1.3 feature verification (SSR side only).
 *
 * Assertions pin the behavior shipped in `yvee 0.1.3`: relative head hrefs
 * resolve against `base`, `data:` hrefs pass through, the built entry exposes
 * the app manifest, and a guard `stop` resolves a structured 403. The 0.1.1
 * repros are archived in `.ai/frameworks/archive/yvee-bug-0.1.1.md`; verdicts
 * are in `.ai/reports/REPORT-yvee-fixforward.md`. Hydration of the SSR
 * `body[data-error]` marker is probed in `yvee-hydration.test.ts`; remaining
 * browser-only behavior is covered by the P7 Playwright suite.
 */

import { describe, expect, test } from "bun:test";
import type { ServerRenderer, ServerStatusResult, Yvee } from "yvee";
import { makeYveeDataLinkApp, makeYveeFeatureApp } from "./yvee-fixture";

const HOME_MARKER = "features-home";
const ABOUT_MARKER = "features-about";

// Page inventory of the real landing app (`src/app.tsx`) as shipped in the
// built `client/index.js` bundle.
const BUILT_PAGE_PATHS = [
  "/",
  "/about",
  "/garden",
  "/domkit",
  "/gridy",
  "/ios-ui",
  "/dashboard",
  "/lab/hydration",
  "/lab/guard",
  "/lab/params/param",
  "/lab/form",
  "/lab/chat",
  "/lab/data",
  "/login",
  "/register",
  "/account",
];

function rendererFor(app: Yvee): ServerRenderer<Record<string, unknown>> {
  return app.server() as ServerRenderer<Record<string, unknown>>;
}

function linkTags(html: string): string[] {
  return html.match(/<link\b[^>]*>/gi) ?? [];
}

function hrefOf(tag: string): string | null {
  const match = /\bhref\s*=\s*"([^"]*)"/i.exec(tag);
  return match ? match[1]! : null;
}

async function outcome(
  renderer: ServerRenderer<Record<string, unknown>>,
  url: string,
): Promise<{ kind: "html"; result: ServerStatusResult } | { kind: "error"; message: string }> {
  try {
    return { kind: "html", result: await renderer.withStatus({ url }) };
  } catch (error) {
    return { kind: "error", message: error instanceof Error ? error.message : String(error) };
  }
}

describe("built-in asset path handling for head links", () => {
  test("relative file-loader hrefs resolve against a subpath base", async () => {
    const app = makeYveeFeatureApp({ base: "/notes/" });
    const renderer = rendererFor(app);
    const result = await renderer.withStatus({ url: "/notes/" });
    const hrefs = linkTags(result.html).map((tag) => hrefOf(tag));

    // base "/notes/" => "/notes/static/favicon.svg"; "../" resolves to the
    // site root, so "/static/logo.svg".
    expect(hrefs).toContain("/notes/static/favicon.svg");
    expect(hrefs).toContain("/static/logo.svg");
    expect(hrefs).not.toContain("./static/favicon.svg");
    expect(hrefs).not.toContain("../static/logo.svg");
  });

  test("the default base resolves './' and '../'", async () => {
    const app = makeYveeFeatureApp({ base: "/" });
    const result = await rendererFor(app).withStatus({ url: "/" });
    const hrefs = linkTags(result.html).map((tag) => hrefOf(tag));

    expect(hrefs).toContain("/static/favicon.svg");
    expect(hrefs).toContain("/static/logo.svg");
    expect(hrefs).not.toContain("./static/favicon.svg");
    expect(hrefs).not.toContain("../static/logo.svg");
  });

  test("absolute, protocol-relative, remote, fragment and empty hrefs stay byte-identical", async () => {
    const app = makeYveeFeatureApp({ base: "/notes/" });
    const result = await rendererFor(app).withStatus({ url: "/notes/" });
    const hrefs = linkTags(result.html).map((tag) => hrefOf(tag));

    expect(hrefs).toContain("/static/absolute.ico");
    expect(hrefs).toContain("//cdn.example.test/b.svg");
    expect(hrefs).toContain("https://cdn.example.test/a.svg");
    expect(hrefs).toContain("#icon");
    expect(hrefs).toContain("");
  });

  test("a data: link href passes through byte-identical", async () => {
    const app = makeYveeDataLinkApp();
    const result = await outcome(rendererFor(app), "/");

    expect(result.kind).toBe("html");
    if (result.kind !== "html") return;
    expect(result.result.status).toBe(200);
    // The URL itself is neither rejected nor rewritten; only standard HTML
    // attribute escaping (angle brackets) is applied on output.
    expect(result.result.html).toContain(
      'href="data:image/svg+xml,&lt;svg&gt;&lt;/svg&gt;"',
    );
  });
});

describe("expose the app/route manifest from the built entry", () => {
  test("the built client entry exposes the renderer and its app manifest", async () => {
    const mod = (await import("../../client/index.js")) as Record<string, unknown>;
    const entry = mod.default as Record<string, unknown> & {
      withStatus?: unknown;
      listPaths?: unknown;
      listRoutes?: unknown;
      app?: unknown;
      manifest?: unknown;
    };

    expect(Object.keys(mod)).toEqual(["default"]);
    expect(typeof entry).toBe("function");
    expect(typeof entry.withStatus).toBe("function");
    // 0.1.3 still attaches the app instance to the renderer; the manifest is
    // the app itself, not a separate `manifest` object.
    expect(entry.app).toBeDefined();
    expect(entry.manifest).toBeUndefined();

    const app = entry.app as Yvee;
    expect(app.listPaths()).toEqual(BUILT_PAGE_PATHS);
    expect(
      app.listRoutes().filter((route) => route.transport === "page").map((route) => route.path),
    ).toEqual([
      "/",
      "/about",
      "/garden",
      "/domkit",
      "/gridy",
      "/ios-ui",
      "/dashboard",
      "/lab/hydration",
      "/lab/guard",
      "/lab/params/:param",
      "/lab/form",
      "/lab/chat",
      "/lab/data",
      "/login",
      "/register",
      "/account",
    ]);
    expect(
      app.listRoutes().filter((route) => route.transport === "socket").map((route) => route.path),
    ).toEqual(["/lab/api/chat"]);
  });

  test("the source Yvee instance exposes listPaths and listRoutes", async () => {
    const app = makeYveeFeatureApp({ links: false });
    expect(app.listPaths()).toEqual(["/", "/about", "/guard/param"]);
    expect(app.listRoutes().map((entry) => entry.path)).toEqual(["/", "/about", "/guard/:param"]);
  });
});

describe("withStatus URL normalization", () => {
  const cases = [
    { label: "empty string", url: "", status: 200, marker: HOME_MARKER },
    { label: "bare query mark", url: "?", status: 200, marker: HOME_MARKER },
    { label: "relative (no leading slash)", url: "about", status: 200, marker: ABOUT_MARKER },
    { label: "root with query", url: "/?x=1", status: 200, marker: HOME_MARKER },
    { label: "double-encoded dot", url: "/%252e", status: 404 },
    { label: "encoded traversal", url: "/..%2f..%2fetc%2fpasswd", status: 404 },
    { label: "null byte", url: "/%00", status: 404 },
    { label: "very long path", url: `/${"a".repeat(8192)}`, status: 404 },
  ] as const;

  for (const entry of cases) {
    test(`${entry.label} normalizes to ${entry.status}`, async () => {
      const app = makeYveeFeatureApp({ links: false });
      const result = await outcome(rendererFor(app), entry.url);

      expect(result.kind).toBe("html");
      if (result.kind !== "html") return;
      expect(result.result.status).toBe(entry.status);
      expect(result.result.html.startsWith("<!doctype html>")).toBe(true);
      if (entry.status === 200 && "marker" in entry) {
        expect(result.result.html).toContain(entry.marker);
      } else {
        expect(result.result.html).toContain('data-error="404"');
      }
    });
  }

  test("the missing-page message rules stay stable (strip query/trailing slash, encode markup)", async () => {
    const app = makeYveeFeatureApp({ links: false });
    const renderer = rendererFor(app);

    const queried = await renderer.withStatus({ url: "/nope/?x=1" });
    expect(queried.status).toBe(404);
    expect(queried.html).toContain("Page not found: /nope");
    expect(queried.html).not.toContain("Page not found: /nope/?x=1");

    const markup = await renderer.withStatus({ url: "/<script>alert(1)</script>" });
    expect(markup.status).toBe(404);
    expect(markup.html).not.toContain("<script>alert(1)</script>");
    expect(markup.html).toContain("Page not found: /%3Cscript%3Ealert(1)%3C/script%3E");
  });
});

describe("surface SSR guard rejections as a structured status result", () => {
  test("a guard stop resolves a structured 403 without throwing", async () => {
    const app = makeYveeFeatureApp({ links: false });
    const renderer = rendererFor(app);

    const ok = await renderer.withStatus({ url: "/guard/ok" });
    expect(ok.status).toBe(200);
    expect(ok.html).toContain("features-guarded");

    const rejected = await outcome(renderer, "/guard/nope");
    expect(rejected.kind).toBe("html");
    if (rejected.kind !== "html") return;
    expect(rejected.result.status).toBe(403);
    expect(rejected.result.reason).toBe("guard-stop");
    expect(rejected.result.html).toContain('data-error="403"');
    expect(rejected.result.html).toContain('role="alert"');
    expect(rejected.result.html).not.toContain("features-guarded");
  });

  test("an explicit error: 403 still renders the built-in 403 page", async () => {
    const app = makeYveeFeatureApp({ links: false });
    const result = await rendererFor(app).withStatus({ url: "/", error: 403 });

    expect(result.status).toBe(403);
    expect(result.html).toContain('data-error="403"');
    expect(result.html).toContain('role="alert"');
    expect(result.html).not.toContain(HOME_MARKER);
  });
});

// Browser-bound checks: Bun SSR cannot exercise the client head writer or an
// actual favicon request. TODO(P7): port these to the Playwright suite.
describe("deferred to E2E (P7 Playwright)", () => {
  test.skip("client-applied head emits the same asset href as SSR", () => {
    // TODO(P7): mount the fixture app in a browser, apply the head, and compare
    // the `<link rel="icon">` href with the SSR output for base "/" and "/notes/".
  });

  test.skip("a subpath-base favicon actually loads over HTTP", () => {
    // TODO(P7): start the fixture app with `base: "/notes/"` and assert the
    // browser's favicon request returns 200 (or the resolved path is fetched).
  });
});
