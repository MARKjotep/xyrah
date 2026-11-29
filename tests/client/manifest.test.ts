/**
 * P5 — built-bundle route manifest facts.
 *
 * Runtime facts pinned here (yvee 0.1.2 + the repository build):
 * - The built `client/index.js` default export is the server renderer and
 *   exposes `.app` (the `Yvee` instance) plus `.withStatus()`.
 * - `listRoutes()` returns page **and** socket entries with
 *   `{ path, transport, expression, names, controller }`; `listPaths()` returns
 *   only page paths, deduped, with `:param` names as literal sample values.
 *   `/lab/params/:param` samples as `/lab/params/param`.
 * - A custom `base` is applied by the route book itself, so `listRoutes()` and
 *   `listPaths()` both carry the prefixed paths.
 * - The bundle manifest matches the `src/pages/**` decorator registrations in
 *   `src/app.tsx`, so a missing/extra registration is caught statically.
 *
 * No DOM/server is needed: this is pure data from the built bundle.
 */

import { beforeAll, describe, expect, test } from "bun:test";
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { Page, Yvee as YveeApp, normalizePath, toURL } from "yvee";

const REPO_ROOT = resolve(import.meta.dir, "../..");
const CLIENT_ENTRY = resolve(REPO_ROOT, "client/index.js");

interface RouteEntry {
  path: string;
  transport: string;
  names: string[];
}

interface BuiltRenderer {
  app: {
    listPaths(): string[];
    listRoutes(transport?: string): RouteEntry[];
  };
}

interface StaticRoute {
  file: string;
  path: string;
  transport: "page" | "socket";
  className: string;
}

let built: BuiltRenderer;

beforeAll(async () => {
  if (!existsSync(CLIENT_ENTRY)) {
    throw new Error(
      `SSR prerequisite missing: ${CLIENT_ENTRY}. Build the client first ` +
        "(bun builder/html_builder.ts).",
    );
  }
  const mod = (await import("../../client/index.js")) as unknown as { default: BuiltRenderer };
  built = mod.default;
});

/** `listPaths()` sample substitution: strip the `:` from parameter names. */
function samplePath(routePath: string): string {
  return routePath
    .split("/")
    .map((segment) => (segment.startsWith(":") ? segment.slice(1) : segment))
    .join("/");
}

/** Decorator registrations under `src/pages/**`. */
function staticRoutes(): StaticRoute[] {
  const glob = new Bun.Glob("src/pages/**/*.{ts,tsx}");
  const routes: StaticRoute[] = [];

  for (const relative of glob.scanSync({ cwd: REPO_ROOT })) {
    const file = resolve(REPO_ROOT, relative);
    const source = readFileSync(file, "utf8");
    const className = /export class (\w+)/.exec(source)?.[1];
    if (!className) continue;

    for (const match of source.matchAll(/@(route|socketRoute)\("([^"]*)"\)/g)) {
      routes.push({
        file: relative,
        path: match[2] ?? "",
        transport: match[1] === "socketRoute" ? "socket" : "page",
        className,
      });
    }
  }

  return routes;
}

function appTsxRegisterBlock(): string {
  const source = readFileSync(resolve(REPO_ROOT, "src/app.tsx"), "utf8");
  const start = source.indexOf("app.register(");
  const end = source.indexOf(");", start);
  if (start < 0 || end < 0) throw new Error("Could not locate app.register(...) in src/app.tsx.");
  return source.slice(start, end);
}

describe("built manifest — listRoutes/listPaths parity", () => {
  test("listPaths() equals listRoutes page paths with params sampled", () => {
    const routes = built.app.listRoutes();
    const expected = routes
      .filter((route) => route.transport === "page")
      .map((route) => samplePath(route.path));

    expect(built.app.listPaths()).toEqual(expected);
    expect(built.app.listPaths()).toEqual([...new Set(built.app.listPaths())]);
    expect(built.app.listPaths().length).toBe(expected.length);
  });

  test("/lab/params/:param samples as the literal name /lab/params/param", () => {
    const paramRoute = built.app
      .listRoutes("page")
      .find((route) => route.path.includes("/:"));
    expect(paramRoute).toBeDefined();
    expect(paramRoute?.path).toBe("/lab/params/:param");
    expect(paramRoute?.names).toEqual(["param"]);

    const paths = built.app.listPaths();
    expect(paths).toContain("/lab/params/param");
    expect(paths.some((path) => path.includes(":"))).toBe(false);
  });

  test("listRoutes() covers both page and socket transports", () => {
    const all = built.app.listRoutes();
    const pages = built.app.listRoutes("page");
    const sockets = built.app.listRoutes("socket");

    expect(all.length).toBe(pages.length + sockets.length);
    expect(sockets.length).toBeGreaterThan(0);
    expect(sockets.map((route) => route.path)).toContain("/lab/api/chat");
    // Socket routes never appear in listPaths().
    expect(built.app.listPaths()).not.toContain("/lab/api/chat");
  });

  test("every listed page path is a concrete path starting with /", () => {
    for (const path of built.app.listPaths()) {
      expect(path.startsWith("/")).toBe(true);
      expect(path.includes("//")).toBe(false);
      expect(path === "/" || path.length > 1).toBe(true);
    }
  });
});

describe("manifest parity with src/app.tsx", () => {
  test("decorator paths match listRoutes exactly", () => {
    const routes = built.app.listRoutes();
    const registered = staticRoutes();

    expect(registered.length).toBeGreaterThan(0);
    expect(routes.length).toBe(registered.length);

    const expected = registered
      .map((entry) => `${entry.transport} ${entry.path}`)
      .sort();
    const actual = routes
      .map((entry) => `${entry.transport} ${entry.path}`)
      .sort();

    expect(actual).toEqual(expected);
  });

  test("every route class is registered inside app.register(...)", () => {
    const block = appTsxRegisterBlock();

    for (const entry of staticRoutes()) {
      expect(block).toContain(entry.className);
    }
  });

  test("page paths in listPaths match the sampled src/app.tsx registrations", () => {
    const declared = new Set(
      staticRoutes()
        .filter((entry) => entry.transport === "page")
        .map((entry) => samplePath(entry.path)),
    );

    for (const path of built.app.listPaths()) {
      expect(declared.has(path)).toBe(true);
    }
  });
});

describe("manifest uses the route book's base prefix", () => {
  class BasePage extends Page {
    override body() {
      return "BASE_PAGE";
    }
  }

  test("the real app has base \"/\" so paths are unprefixed", () => {
    expect(built.app.listPaths()[0]).toBe("/");
  });

  test("a custom base prefixes listRoutes and listPaths", () => {
    const app = new YveeApp({ base: "/app" });
    app.route("/x")(BasePage);
    app.route("/p/:id")(BasePage);

    expect(app.listRoutes().map((route) => route.path)).toEqual(["/app/x", "/app/p/:id"]);
    expect(app.listPaths()).toEqual(["/app/x", "/app/p/id"]);
  });
});

describe("path helpers exported by yvee", () => {
  test("normalizePath collapses duplicate/trailing slashes and forces a leading one", () => {
    expect(normalizePath("/a//b/")).toBe("/a/b");
    expect(normalizePath("a/b")).toBe("/a/b");
    expect(normalizePath("/")).toBe("/");
    expect(normalizePath("")).toBe("/");
  });

  test("toURL returns { path, search, hash, params }", () => {
    const url = toURL("/lab/params/x?q=1#top");
    expect(url.path).toBe("/lab/params/x");
    expect(url.search).toBe("?q=1");
    expect(url.hash).toBe("#top");
    expect([...url.params]).toEqual([["q", "1"]]);
  });
});
