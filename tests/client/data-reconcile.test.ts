/**
 * SSR request-data reconciliation (`/lab/data`).
 *
 * Runtime facts pinned here (yvee 0.1.4):
 * - `App.withStatus({ data })` serializes request data into the
 *   `<script type="application/json" id="ssr">` payload and exposes it to the
 *   page as `page.data` during the server render.
 * - `page.ssrData()` returns that payload on every SSR render (no `document`),
 *   so server output stays deterministic.
 * - In the browser it returns the hydrated payload only while the single-use
 *   hydration pass opened by `Yvee.render()` is live; later renders and
 *   client-side navigations get `undefined` and the view takes its local
 *   branch. The browser hydration path is pinned by `tests/e2e/data.e2e.ts`.
 * - Pages rendered without `data` keep the empty `{}` bootstrap.
 *
 * SSR prerequisite: the `client/` bundle must be current (see
 * `tests/ssr/baseline.test.ts`). This file does not build.
 */

import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { renderDom, Page } from "yvee";
import { ROSSA } from "../../server";
import DataView from "../../src/pages/lab/data/data.view";
import { startServer, type TestServer } from "../helpers/server";

const REPO_ROOT = resolve(import.meta.dir, "../..");
const CLIENT_ENTRY = resolve(REPO_ROOT, "client/index.js");

interface ServerStatusResult {
  html: string;
  status: number;
}

interface Renderer {
  (request: { url: string | URL }): Promise<string>;
  withStatus(request: {
    url: string | URL;
    data?: Record<string, unknown>;
  }): Promise<ServerStatusResult>;
}

const SAMPLE = {
  source: "server",
  servedAt: "2026-11-23T09:00:00.000Z",
  items: ["server item 1", "server item 2"],
};

const ISO_8601 = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/;

let App: Renderer;
let server: TestServer;

beforeAll(async () => {
  if (!existsSync(CLIENT_ENTRY)) {
    throw new Error(
      `SSR prerequisite missing: ${CLIENT_ENTRY}. Build the client first ` +
        "(bun run builder/html_builder.ts, which runs xessa build for the .cssx sources).",
    );
  }
  const mod = (await import("../../client/index.js")) as unknown as { default: Renderer };
  App = mod.default;
  server = await startServer(ROSSA);
});

afterAll(async () => {
  if (server) await server.close();
});

function payloadJSON(html: string, id = "ssr"): unknown {
  const match = new RegExp(
    `<script type="application/json" id="${id}">([\\s\\S]*?)</script>`,
  ).exec(html);
  if (!match) throw new Error(`No JSON payload script with id="${id}" in document.`);
  return JSON.parse(match[1] ?? "");
}

function mode(html: string): string | undefined {
  return /data-mode="([^"]*)"/.exec(html)?.[1];
}

/** A real `Page` so `ssrData()` exists; Bun has no open hydration pass. */
function pageWith(data?: Record<string, unknown>): Page {
  const page = new Page();
  page.data = data ?? {};
  return page;
}

/** Render the view directly (Bun has no DOM; `renderDom` snapshots to HTML). */
async function renderPage(page: Page): Promise<string> {
  const tree = await DataView({ page: page as never });
  return (await renderDom(tree as never)).ctx;
}

async function renderView(data?: Record<string, unknown>): Promise<string> {
  return renderPage(pageWith(data));
}

describe("/lab/data — server payload", () => {
  test("the server handler passes data into the id=\"ssr\" payload", async () => {
    const res = await fetch(`${server.url}/lab/data`);
    const html = await res.text();

    expect(res.status).toBe(200);

    const payload = payloadJSON(html) as Record<string, unknown>;
    expect(payload.source).toBe("server");
    expect(typeof payload.servedAt).toBe("string");
    expect(payload.servedAt as string).toMatch(ISO_8601);
    expect(payload.items).toEqual(["server item 1", "server item 2"]);

    // The rendered markup and the serialized payload carry the same request data.
    expect(mode(html)).toBe("reconciled");
    expect(html).toContain(`>${payload.servedAt as string}<`);
    expect(html).toContain(">server item 1<");
    expect(html).toContain(">server item 2<");
  });

  test("withStatus data is serialized as the payload and rendered verbatim", async () => {
    const { html, status } = await App.withStatus({ url: "/lab/data", data: SAMPLE });

    expect(status).toBe(200);
    expect(payloadJSON(html)).toEqual(SAMPLE);
    expect(mode(html)).toBe("reconciled");
    expect(html).toContain(`>${SAMPLE.servedAt}<`);
    expect(html).toContain(">server item 1<");
    expect(html).toContain(">server item 2<");
  });

  test("without request data the page takes the local branch", async () => {
    const { html, status } = await App.withStatus({ url: "/lab/data" });

    expect(status).toBe(200);
    expect(payloadJSON(html)).toEqual({});
    expect(mode(html)).toBe("local");
    expect(html).toContain(">local item 1<");
    expect(html).toContain(">local item 2<");
  });

  test("every other page keeps the empty app-data bootstrap (regression guard)", async () => {
    for (const path of [
      "/",
      "/about",
      "/garden",
      "/lab/hydration",
      "/lab/guard",
      "/lab/params/hello",
      "/lab/form",
      "/lab/chat",
      "/login",
      "/register",
      "/account",
    ]) {
      const { html } = await App.withStatus({ url: path });
      expect(payloadJSON(html)).toEqual({});
    }
  });
});

describe("/lab/data — view branches", () => {
  test("request data renders the reconciled branch", async () => {
    const html = await renderView(SAMPLE);

    expect(mode(html)).toBe("reconciled");
    expect(html).toContain(">server<");
    expect(html).toContain(`>${SAMPLE.servedAt}<`);
    expect(html).toContain(">server item 1<");
    expect(html).toContain(">server item 2<");
  });

  test("absent request data renders the local defaults", async () => {
    for (const html of [await renderView(), await renderView({})]) {
      expect(mode(html)).toBe("local");
      expect(html).toContain(">local<");
      expect(html).toContain(">local item 1<");
      expect(html).toContain(">local item 2<");
    }
  });

  test("malformed request data falls back to the local defaults", async () => {
    const html = await renderView({ source: 1, servedAt: null, items: "nope" });

    expect(mode(html)).toBe("local");
    expect(html).toContain(">local item 1<");
  });

  test("SSR renders return the request data on every call without mutating it", async () => {
    const page = pageWith(SAMPLE);

    const first = await renderPage(page);
    const second = await renderPage(page);

    expect(mode(first)).toBe("reconciled");
    expect(mode(second)).toBe("reconciled");
    expect(first).toContain(">server item 1<");
    expect(second).toContain(">server item 2<");
    expect(page.data).toEqual(SAMPLE);
  });

  test("without a live hydration pass (client re-render) the local branch wins", async () => {
    // Bun has no DOM. Stub one before constructing each page so it captures no
    // open hydration pass: `Yvee.render()` opens that pass for the initial
    // browser mount only, and `ssrData()` is undefined once it is absent.
    const globals = globalThis as unknown as { document?: unknown };
    const previous = globals.document;
    globals.document = {};

    let first: unknown;
    let second: unknown;
    try {
      first = await DataView({ page: pageWith(SAMPLE) as never });
      second = await DataView({ page: pageWith(SAMPLE) as never });
    } finally {
      if (previous === undefined) delete globals.document;
      else globals.document = previous;
    }

    const firstHtml = (await renderDom(first as never)).ctx;
    const secondHtml = (await renderDom(second as never)).ctx;

    expect(mode(firstHtml)).toBe("local");
    expect(firstHtml).toContain(">local item 1<");
    expect(mode(secondHtml)).toBe("local");
    expect(secondHtml).toContain(">local item 1<");
  });
});
