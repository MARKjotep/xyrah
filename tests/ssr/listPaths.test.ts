/**
 * P1 — `Yvee#listPaths()` versus the routes registered on `Rossa`.
 *
 * The landing app has two route layers:
 * - Yvee page routes (the sixteen pages under `src/pages/`): statically
 *   exportable HTML pages; `listPaths()` reports exactly these.
 * - Rossa-only routes: the `/api/auth/*` and test-only `/lab/api/*` endpoints,
 *   plus the asset catch-alls (`/:a/:b/:c/:d`, `/:a/:b/:c`, `/:dir/:file`,
 *   `/:file`) that serve the built `client/` files. They are deliberately absent
 *   from `listPaths()`.
 *
 * Rossa serves most lab pages through two generic patterns (`/lab/:page` and
 * `/lab/:page/:param`); `/lab/data` is a dedicated route because it needs to
 * pass request data, and Yvee resolves the concrete page from the URL, so the
 * remaining literal lab paths show up as sampling differences rather than a
 * missing route. The delta is asserted as intentional: adding or dropping a
 * page, an API route, or a catch-all fails here.
 *
 * The built client entry exposes the `Yvee` instance at `default.app` in
 * `yvee 0.1.2`, so the inventory is read from the bundle and cross-checked
 * against the source registration in `src/app.tsx`.
 */

import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import type { Yvee } from "yvee";
import { ROSSA } from "../../server";
import { app as sourceApp } from "../../src/app";
import { expectMarker } from "../helpers/html";
import { startServer, type TestServer } from "../helpers/server";

interface ServerStatusResult {
  html: string;
  status: number;
}

interface RenderRequest {
  url: string | URL;
  signal?: AbortSignal;
  error?: number;
}

type Renderer = ((request: RenderRequest) => Promise<ServerStatusResult>) & {
  withStatus(request: RenderRequest): Promise<ServerStatusResult>;
  app: Yvee;
};

const LANDING_PATHS = ["/", "/about", "/garden", "/domkit", "/gridy", "/ios-ui", "/dashboard"];
// Pages covered by the generic Rossa `/lab/:page` patterns; the dedicated
// `/lab/data` route passes request data, so it is a real Rossa static route.
const GENERIC_LAB_PAGE_PATHS = [
  "/lab/hydration",
  "/lab/guard",
  "/lab/params/param",
  "/lab/form",
  "/lab/chat",
];
const DEDICATED_LAB_PAGE_PATHS = ["/lab/data"];
const LAB_PAGE_PATHS = [...GENERIC_LAB_PAGE_PATHS, ...DEDICATED_LAB_PAGE_PATHS];
const AUTH_PAGE_PATHS = ["/login", "/register", "/account"];

const EXPECTED_PAGE_PATHS = [...LANDING_PATHS, ...LAB_PAGE_PATHS, ...AUTH_PAGE_PATHS];

const AUTH_API_PATHS = [
  "/api/auth/register",
  "/api/auth/login",
  "/api/auth/me",
  "/api/auth/refresh",
  "/api/auth/logout",
];

const LAB_API_PATHS = [
  "/lab/api/probe/bearer",
  "/lab/api/probe/api-key",
  "/lab/api/probe/jwt",
  "/lab/api/probe/jwt-refresh",
  "/lab/api/probe/session",
  "/lab/api/probe/rate-limit",
  "/lab/api/probe/csrf",
  "/lab/api/csrf",
  "/lab/api/form",
  "/lab/api/ticker",
];

// Registration order: HTML routes first, so the asset catch-alls cannot shadow
// them. Decorators apply bottom-up, hence the deepest asset pattern first.
const EXPECTED_STATIC_ROUTES = [
  ...LANDING_PATHS,
  ...AUTH_API_PATHS,
  ...LAB_API_PATHS,
  ...DEDICATED_LAB_PAGE_PATHS,
  ...AUTH_PAGE_PATHS,
];
const EXPECTED_LAB_PAGE_PATTERNS = ["/lab/:page/:param", "/lab/:page"];
const EXPECTED_ASSET_PATTERNS = ["/:a/:b/:c/:d", "/:a/:b/:c", "/:dir/:file", "/:file"];
const EXPECTED_PARAM_ROUTES = [...EXPECTED_LAB_PAGE_PATTERNS, ...EXPECTED_ASSET_PATTERNS];

const sample = (pattern: string): string => pattern.replaceAll(":", "");

// Rossa-only paths are the API routes, the generic lab samples, and colon-free
// samples of the asset catch-alls.
const EXPECTED_ROSSA_ONLY = [
  ...AUTH_API_PATHS,
  ...LAB_API_PATHS,
  ...EXPECTED_LAB_PAGE_PATTERNS.map(sample),
  ...EXPECTED_ASSET_PATTERNS.map(sample),
];

let App: Renderer;
let builtApp: Yvee;
let server: TestServer;

beforeAll(async () => {
  const mod = await import("../../client");
  App = (mod as unknown as { default: Renderer }).default;
  builtApp = App.app;
  server = await startServer(ROSSA);
});

afterAll(async () => {
  if (server) await server.close();
});

function paramRoutes(): string[] {
  return ROSSA.httpRoutes.filter((route) => route.paramNames.length > 0).map((route) => route.path);
}

function staticPaths(): string[] {
  return ROSSA.httpRoutes.filter((route) => route.paramNames.length === 0).map((route) => route.path);
}

function routeMatches(path: string): boolean {
  return ROSSA.httpRoutes.some((route) => route.regex.test(path));
}

describe("listPaths() vs Rossa routes", () => {
  test("the built bundle reports exactly the sixteen page routes, in registration order", () => {
    const paths = builtApp.listPaths();
    expect(paths).toEqual(EXPECTED_PAGE_PATHS);

    // Parity with the source registration the bundle was built from.
    expect(paths).toEqual(sourceApp.listPaths());

    const routes = builtApp.listRoutes();
    const pagePaths = routes
      .filter((route) => route.transport === "page")
      .map((route) => route.path.replace(/:([a-zA-Z0-9_]+)/g, "$1"));

    expect(pagePaths).toEqual(EXPECTED_PAGE_PATHS);

    // Route-list parity (transport + path, in order).
    const shape = (list: typeof routes) =>
      list.map((route) => `${route.transport} ${route.path}`);
    expect(shape(routes)).toEqual(shape(sourceApp.listRoutes()));

    // Only the params page carries a route parameter; listPaths() samples it
    // with its own name (`/lab/params/param`).
    const paramPageRoutes = routes.filter((route) => route.transport === "page" && route.names.length > 0);
    expect(paramPageRoutes.map((route) => route.path)).toEqual(["/lab/params/:param"]);
    expect(paramPageRoutes[0]?.names).toEqual(["param"]);

    // The chat socket is a client route too, but not a page path.
    expect(routes.filter((route) => route.transport === "socket").map((route) => route.path)).toEqual(["/lab/api/chat"]);
    expect(paths).not.toContain("/lab/api/chat");
  });

  test("the built client entry exposes the renderer and its app manifest", async () => {
    const mod = await import("../../client");
    const entry = mod.default as unknown as Record<string, unknown>;

    expect(typeof entry).toBe("function");
    expect(typeof entry.withStatus).toBe("function");
    // 0.1.2 attaches the app instance, so route introspection works from the
    // built entry without importing `src/app.tsx`.
    expect(entry.app).toBeDefined();
    const manifest = entry.app as Yvee;
    expect(manifest.listPaths()).toEqual(EXPECTED_PAGE_PATHS);
    expect(typeof manifest.listRoutes).toBe("function");
  });

  test("Rossa registers the static routes, generic lab pages, and asset catch-alls", () => {
    expect(staticPaths()).toEqual(EXPECTED_STATIC_ROUTES);
    expect(paramRoutes()).toEqual(EXPECTED_PARAM_ROUTES);

    expect(ROSSA.getPaths()).toEqual([...EXPECTED_STATIC_ROUTES, ...EXPECTED_PARAM_ROUTES.map(sample)]);
  });

  test("registration order keeps the asset catch-alls last", () => {
    const paths = ROSSA.httpRoutes.map((route) => route.path);

    // Exact API routes precede the generic lab page patterns...
    expect(paths.indexOf("/lab/api/ticker")).toBeLessThan(paths.indexOf("/lab/:page/:param"));
    // ...and every catch-all is registered after all page/API routes.
    const firstCatchAll = paths.indexOf(EXPECTED_ASSET_PATTERNS[0]!);
    expect(firstCatchAll).toBeGreaterThan(paths.indexOf(EXPECTED_STATIC_ROUTES.at(-1)!));
    for (const pattern of EXPECTED_ASSET_PATTERNS) {
      expect(paths.indexOf(pattern)).toBeGreaterThanOrEqual(firstCatchAll);
    }
  });

  test("the delta is exactly the Rossa-only routes plus generic lab sampling", () => {
    const yveePaths = builtApp.listPaths();
    const rossaPaths = ROSSA.getPaths();

    const rossaOnly = rossaPaths.filter((path) => !yveePaths.includes(path));
    const yveeOnly = yveePaths.filter((path) => !rossaPaths.includes(path));

    expect(rossaOnly).toEqual(EXPECTED_ROSSA_ONLY);
    // Lab pages are served by the generic patterns, so only their samples differ.
    // `/lab/data` has its own Rossa route, so it is not in the delta.
    expect(yveeOnly).toEqual(GENERIC_LAB_PAGE_PATHS);

    // Sampling aside, every Yvee page matches a real Rossa HTTP route.
    for (const path of yveePaths) {
      expect(routeMatches(path)).toBe(true);
    }
    expect(paramRoutes()).toHaveLength(EXPECTED_PARAM_ROUTES.length);
  });

  test("every listPaths() entry renders as HTML", async () => {
    for (const path of builtApp.listPaths()) {
      const { html, status } = await App.withStatus({ url: path });
      expect(status).toBe(200);
      expect(html.startsWith("<!doctype html>")).toBe(true);
      expect(html.endsWith("</html>")).toBe(true);
      expect(html).not.toContain("Page not found");
    }
  });

  test("Rossa-only catch-all samples are not Yvee pages", async () => {
    for (const path of [
      "/index.js",
      "/pages/home/home.css",
      "/static/favicon.svg",
      "/pages/lab/hydration/hydration.css",
    ]) {
      const { html, status } = await App.withStatus({ url: path });
      expect(status).toBe(404);
      expectMarker(html, "Page not found:");
    }
  });

  test("the 4-segment catch-all serves nested lab assets", async () => {
    const res = await fetch(`${server.url}/pages/lab/hydration/hydration.css`);
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type") ?? "").toContain("text/css");
    expect((await res.text()).length).toBeGreaterThan(0);
  });
});
