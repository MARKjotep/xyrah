/**
 * P0 characterization baseline for the current landing app.
 *
 * Locks in: the three SSR pages and their markers, `<base href="/">`, per-page
 * stylesheet links, static asset content types, unknown-path 404s, and the
 * catch-all serving the built (cache-busted) client bundle.
 *
 * SSR prerequisite (not a test concern): `server/index.ts` imports `../client`.
 * If `client/index.js` is missing/stale, run:
 *   bun run builder/html_builder.ts
 * (it runs `xessa build` for the `.cssx` style sources first).
 */

import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { makeClient, type TestClient } from "../helpers/client";
import { sqliteFile, sweepTmp, tmpRoot } from "../helpers/db";
import {
  collectScripts,
  expectMarker,
  expectStatus,
  getBaseHref,
  resolvedLinks,
} from "../helpers/html";
import { startServer, type TestServer } from "../helpers/server";

const REPO_ROOT = resolve(import.meta.dir, "../..");
const CLIENT_ENTRY = resolve(REPO_ROOT, "client/index.js");

const PAGES = [
  {
    path: "/",
    page: "home",
    marker: "Notes from the workbench",
    stylesheet: "/pages/home/home.css",
  },
  {
    path: "/about",
    page: "about",
    marker: "Fullstack developer · Bun and TypeScript",
    stylesheet: "/pages/about/about.css",
  },
  {
    path: "/garden",
    page: "garden",
    marker: "The garden",
    stylesheet: "/pages/garden/garden.css",
  },
] as const;

let server: TestServer;
let client: TestClient;

function absolute(ref: string, base: string | null): URL {
  return new URL(ref, new URL(base ?? "/", `${server.url}/`));
}

beforeAll(async () => {
  if (!existsSync(CLIENT_ENTRY)) {
    throw new Error(
      `SSR prerequisite missing: ${CLIENT_ENTRY}. ` +
        "Build the client first (bun run builder/html_builder.ts, which runs " +
        "xessa build for the .cssx sources before bundling).",
    );
  }

  const { ROSSA } = await import("../../server");
  server = await startServer(ROSSA);
  client = makeClient(server.url);
});

afterAll(async () => {
  if (server) await server.close();
  await sweepTmp();
});

describe("SSR pages", () => {
  for (const page of PAGES) {
    test(`GET ${page.path} returns 200 with the ${page.page} marker`, async () => {
      const res = await client.get(page.path);
      expectStatus(res, 200);
      expect(res.headers.get("content-type") ?? "").toContain("text/html");

      const html = await res.text();
      expectMarker(html, page.marker);
    });
  }

  test("every SSR document declares <base href=\"/\">", async () => {
    for (const page of PAGES) {
      const html = await (await client.get(page.path)).text();
      expect(getBaseHref(html)).toBe("/");
    }
  });

  test("every SSR document links its own page stylesheet", async () => {
    for (const page of PAGES) {
      const html = await (await client.get(page.path)).text();
      expect(resolvedLinks(html)).toContain(page.stylesheet);
    }
  });

  test("unknown deep path returns 404", async () => {
    const res = await client.get("/nope/deep/path");
    expectStatus(res, 404);
  });
});

describe("static assets", () => {
  test("/app.css is served as text/css", async () => {
    const res = await client.get("/app.css");
    expectStatus(res, 200);
    expect(res.headers.get("content-type") ?? "").toContain("text/css");
  });

  test("/pages/home/home.css is served as text/css", async () => {
    const res = await client.get("/pages/home/home.css");
    expectStatus(res, 200);
    expect(res.headers.get("content-type") ?? "").toContain("text/css");
  });

  test("/static/favicon.svg is served as image/svg+xml", async () => {
    const res = await client.get("/static/favicon.svg");
    expectStatus(res, 200);
    expect(res.headers.get("content-type") ?? "").toContain("image/svg+xml");
  });

  test("/index.js is served as JavaScript", async () => {
    const res = await client.get("/index.js");
    expectStatus(res, 200);
    expect(res.headers.get("content-type") ?? "").toContain("javascript");
  });
});

describe("client bundle", () => {
  test("SSR HTML references /index.js, which imports the cache-busted chunk", async () => {
    const html = await (await client.get("/")).text();
    const base = getBaseHref(html);
    expect(base).toBe("/");

    const scripts = collectScripts(html);
    expect(scripts.length).toBeGreaterThan(0);

    // `<base href="/">` resolves the emitted `./index.js` to `/index.js`.
    const entry = absolute(scripts[0], base);
    expect(entry.pathname).toBe("/index.js");

    const entryRes = await client.get(entry.href);
    expectStatus(entryRes, 200);
    expect(entryRes.headers.get("content-type") ?? "").toContain("javascript");

    // The stable entry re-exports the content-hashed chunk from the same build.
    const chunk = /(index-[A-Za-z0-9_-]+\.js)/.exec(await entryRes.text())?.[1];
    expect(chunk).toBeDefined();

    const chunkRes = await client.get(`/${chunk}`);
    expectStatus(chunkRes, 200);
    expect(chunkRes.headers.get("content-type") ?? "").toContain("javascript");
  });
});

describe("harness sanity", () => {
  test("sqliteFile creates and disposes a file under tests/.tmp", async () => {
    const file = sqliteFile("baseline");
    expect(file.path.startsWith(tmpRoot())).toBe(true);
    expect(existsSync(file.path)).toBe(true);

    await file.dispose();
    expect(existsSync(file.path)).toBe(false);
  });
});
