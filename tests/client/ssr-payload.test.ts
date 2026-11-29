/**
 * P5 — SSR payload and hydration metadata against the built client bundle.
 *
 * Runtime facts pinned here (yvee 0.1.2 + the repository build):
 * - `renderJSONScript(value, { id, nonce? })` emits
 *   `<script type="application/json" id="<id>"[ nonce="..."]>JSON</script>`
 *   where JSON is `serializePayload` output (escapes `<`, `>`, `&`, U+2028).
 * - Every SSR document carries `<script type="application/json" id="ssr">`.
 *   The payload is the **app/request data bootstrap** (the built app passes no
 *   data, so it is `{}`); page fields (`title`, fetched data) are not part of
 *   it. The client `hydrate` mount reads exactly this script (`Nr()` in the
 *   bundle) and `JSON.parse`s it.
 * - `hydrate` is a client mount option only: `render({ hydrate })` produces
 *   identical server HTML with or without it, and no hydrate marker exists in
 *   markup. Browser mounting itself is P7 scope.
 * - Head links are emitted with `data-yv="root"` so client navigation can
 *   replace them; `/app.css` always precedes the page stylesheet.
 * - Guard behavior under SSR: `/account` returns 200 because `sessionGuard`
 *   deliberately allows the server render (no `window`), while
 *   `paramsGuard` stops `/lab/params/<invalid>` with status 403,
 *   `reason: "guard-stop"` and `data-error="403"` on `<body>`.
 *
 * SSR prerequisite: the `client/` bundle must be current (see
 * `tests/ssr/baseline.test.ts` for the build commands). This file does not
 * build; it fails loudly when the bundle is missing.
 */

import { beforeAll, describe, expect, test } from "bun:test";
import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { Page, Yvee as YveeApp, renderJSONScript, serializePayload } from "yvee";
import { collectLinks, getBaseHref, resolvedLinks } from "../helpers/html";

const REPO_ROOT = resolve(import.meta.dir, "../..");
const CLIENT_ENTRY = resolve(REPO_ROOT, "client/index.js");

interface BuiltRouteEntry {
  path: string;
  transport: string;
  names: string[];
}

interface BuiltRenderer {
  (request: { url: string | URL; data?: Record<string, unknown> }): Promise<string>;
  withStatus(request: {
    url: string | URL;
    data?: Record<string, unknown>;
  }): Promise<{ html: string; status: number; reason?: string }>;
  app: {
    listPaths(): string[];
    listRoutes(transport?: string): BuiltRouteEntry[];
  };
}

/** Every real app page, with its SSR title and own stylesheet. */
const PAGES = [
  { path: "/", title: "Home · markjotep", stylesheet: "/pages/home/home.css" },
  { path: "/about", title: "About me · markjotep", stylesheet: "/pages/about/about.css" },
  { path: "/garden", title: "Garden · markjotep", stylesheet: "/pages/garden/garden.css" },
  {
    path: "/lab/hydration",
    title: "Hydration lab · markjotep",
    stylesheet: "/pages/lab/hydration/hydration.css",
  },
  {
    path: "/lab/guard",
    title: "Guard lab · markjotep",
    stylesheet: "/pages/lab/guard/guard.css",
  },
  { path: "/lab/form", title: "Form lab · markjotep", stylesheet: "/pages/lab/form/form.css" },
  { path: "/lab/chat", title: "Chat lab · markjotep", stylesheet: "/pages/lab/chat/chat.css" },
  { path: "/lab/data", title: "Data lab · markjotep", stylesheet: "/pages/lab/data/data.css" },
  { path: "/lab/params/hello", title: "Params lab · markjotep", stylesheet: "/pages/lab/params/params.css" },
  { path: "/login", title: "Sign in · markjotep", stylesheet: "/pages/login/login.css" },
  {
    path: "/register",
    title: "Create account · markjotep",
    stylesheet: "/pages/register/register.css",
  },
  { path: "/account", title: "Account · markjotep", stylesheet: "/pages/account/account.css" },
] as const;

let render: BuiltRenderer;

beforeAll(async () => {
  if (!existsSync(CLIENT_ENTRY)) {
    throw new Error(
      `SSR prerequisite missing: ${CLIENT_ENTRY}. Build the client first ` +
        "(bun run builder/html_builder.ts, which runs xessa build for the .cssx sources).",
    );
  }
  const mod = (await import("../../client/index.js")) as unknown as { default: BuiltRenderer };
  render = mod.default;
});

function payloadJSON(html: string, id = "ssr"): unknown {
  const match = new RegExp(
    `<script type="application/json" id="${id}">([\\s\\S]*?)</script>`,
  ).exec(html);
  if (!match) throw new Error(`No JSON payload script with id="${id}" in document.`);
  return JSON.parse(match[1] ?? "");
}

function titleOf(html: string): string | undefined {
  return /<title[^>]*>([\s\S]*?)<\/title>/.exec(html)?.[1];
}

function stylesheetTag(html: string, href: string): string | undefined {
  const base = new URL(getBaseHref(html) ?? "/", "http://ssr.test/");
  for (const match of html.matchAll(/<link\b[^>]*>/gi)) {
    const tag = match[0];
    if (!/\brel="stylesheet"/i.test(tag)) continue;
    const raw = /\bhref="([^"]*)"/i.exec(tag)?.[1];
    if (raw === undefined) continue;
    if (new URL(raw, base).pathname === href) return tag;
  }
  return undefined;
}

describe("SSR JSON payload in the built bundle", () => {
  test("every real page emits the { id: \"ssr\" } payload script", async () => {
    for (const page of PAGES) {
      const { status, html } = await render.withStatus({ url: page.path });
      expect(status).toBe(200);
      expect(html).toContain('<script type="application/json" id="ssr">');
      expect(html).toContain("</script>");
    }
  });

  test("the built app payload is the empty app-data bootstrap, not page state", async () => {
    for (const page of PAGES) {
      const { html } = await render.withStatus({ url: page.path });
      expect(payloadJSON(html)).toEqual({});
    }
  });

  test("request data round-trips through SSR JSON -> JSON.parse", async () => {
    const data = {
      user: { id: "u-1", roles: ["admin", "editor"] },
      count: 3,
      enabled: true,
      note: "line\nbreak & <tag>",
    };
    const { html } = await render.withStatus({ url: "/", data });
    expect(payloadJSON(html)).toEqual(data);
  });

  test("renderJSONScript emits type/id(/nonce) and escapes script-breaking JSON", () => {
    const script = renderJSONScript({ s: "</script><b>&" }, { id: "payload" });
    expect(script.startsWith('<script type="application/json" id="payload">')).toBe(true);
    expect(script.endsWith("</script>")).toBe(true);
    expect(script).toContain("\\u003c/script\\u003e");
    expect(script).not.toContain("</script><b>");

    const withNonce = renderJSONScript({ ok: true }, { id: "payload", nonce: "n-123" });
    expect(withNonce).toContain('<script type="application/json" id="payload" nonce="n-123">');
    expect(JSON.parse(script.slice(script.indexOf(">") + 1, script.lastIndexOf("</script>")))).toEqual({
      s: "</script><b>&",
    });
  });

  test("serializePayload rejects non-JSON roots/values with TypeError", () => {
    expect(() => serializePayload(undefined)).toThrow(TypeError);
    const cyclic: Record<string, unknown> = {};
    cyclic.self = cyclic;
    expect(() => serializePayload(cyclic)).toThrow(TypeError);
    expect(() => serializePayload({ fn: () => {} })).toThrow(TypeError);
    expect(serializePayload({ ok: [1, "two", null] })).toBe('{"ok":[1,"two",null]}');
  });
});

describe("SSR payload — synthetic app with data", () => {
  class ProbePage extends Page {
    override body() {
      return "PROBE_PAGE";
    }
  }

  test("withStatus data is serialized as the id=\"ssr\" payload", async () => {
    const app = new YveeApp({ id: "payload-probe" });
    app.route("/probe")(ProbePage);

    const data = { theme: "dark", items: [{ id: 1 }, { id: 2 }] };
    const { html, status } = await app.server().withStatus({ url: "/probe", data });

    expect(status).toBe(200);
    expect(html).toContain("PROBE_PAGE");
    expect(payloadJSON(html)).toEqual(data);
  });

  test("page fetch data renders into HTML but stays out of the hydration payload", async () => {
    class FetchPage extends Page {
      override async fetch() {
        return { fetched: "server-only" };
      }

      override body() {
        return `FETCHED:${String(this.data.fetched)}`;
      }
    }

    const app = new YveeApp({ id: "fetch-probe" });
    app.route("/fetch")(FetchPage);

    const { html } = await app.server().withStatus({ url: "/fetch" });
    expect(html).toContain("FETCHED:server-only");
    expect(payloadJSON(html)).toEqual({});
  });

  test("dataFactory output is the serialized payload when JSON-safe", async () => {
    const app = new YveeApp({ id: "datafactory-probe" });
    app.route("/probe")(ProbePage);

    const { html } = await app
      .server({
        data: { raw: true },
        dataFactory: () => ({ service: "fresh" }),
      })
      .withStatus({ url: "/probe" });

    expect(payloadJSON(html)).toEqual({ service: "fresh" });
  });

  test("a non-serializable dataFactory output falls back to the raw request data", async () => {
    const app = new YveeApp({ id: "datafactory-fallback-probe" });
    app.route("/probe")(ProbePage);

    const { html } = await app
      .server({
        data: { raw: true },
        dataFactory: () => ({ service: () => {} }) as unknown as Record<string, unknown>,
      })
      .withStatus({ url: "/probe" });

    // `Ir` serializes the factory result, then retries with the raw request
    // data when `serializePayload` throws.
    expect(payloadJSON(html)).toEqual({ raw: true });
  });
});

describe("hydration mount option is client-only", () => {
  class HydratePage extends Page {
    override body() {
      return "MOUNT_PAGE";
    }
  }

  test("render({ hydrate }) does not change server markup and exposes .app", async () => {
    const app = new YveeApp({ id: "mount-probe" });
    app.route("/mount")(HydratePage);

    const withHydrate = app.render({ hydrate: true });
    const withoutHydrate = app.render({ hydrate: false });

    expect(withHydrate.app).toBe(app);

    const [a, b] = await Promise.all([
      withHydrate({ url: "/mount" }),
      withoutHydrate({ url: "/mount" }),
    ]);

    expect(a).toBe(b);
    expect(a).toContain("MOUNT_PAGE");
    expect(a).toContain('<script type="application/json" id="ssr">');
    // No hydrate marker/attribute exists in server markup; the option only
    // reaches the browser mount path (`zt()`), which needs a DOM.
    expect(a).not.toContain("data-hydrate");
    expect(a).not.toContain("hydrate=");
  });

  test("ServerStatusResult carries only html/status/reason", async () => {
    const { html, status, reason } = await render.withStatus({ url: "/" });
    expect(typeof html).toBe("string");
    expect(status).toBe(200);
    expect(reason).toBeUndefined();
  });
});

describe("SSR head metadata for client navigation", () => {
  test("each page has its title and root-scoped stylesheet links", async () => {
    for (const page of PAGES) {
      const { html } = await render.withStatus({ url: page.path });

      expect(titleOf(html)).toBe(page.title);

      const links = collectLinks(html);
      expect(links[0]).toBe("/app.css");
      expect(resolvedLinks(html)).toContain(page.stylesheet);

      const tag = stylesheetTag(html, page.stylesheet);
      expect(tag).toBeDefined();
      // `applyHead`/`Re()` selects `[data-yv]` nodes; without this marker the
      // client cannot replace per-route links on navigation.
      expect(tag).toContain('data-yv="root"');
    }
  });

  test("the shared base/script/icon metadata is root-scoped too", async () => {
    const { html } = await render.withStatus({ url: "/" });
    expect(html).toContain('<base href="/" data-yv="root">');
    expect(html).toContain('<script type="module" src="/index.js" data-yv="root">');
    expect(html).toContain('<link rel="icon" type="image/svg+xml" href="/static/favicon.svg"');
  });
});

describe("guards during SSR (server-provable boundary)", () => {
  test("/account returns 200: sessionGuard defers the decision to the browser", async () => {
    const { status, html, reason } = await render.withStatus({ url: "/account" });
    expect(status).toBe(200);
    expect(reason).toBeUndefined();
    expect(titleOf(html)).toBe("Account · markjotep");
  });

  test("/lab/guard?block=1 returns 200: the block guard allows without window", async () => {
    const { status, reason } = await render.withStatus({ url: "/lab/guard?block=1" });
    expect(status).toBe(200);
    expect(reason).toBeUndefined();
  });

  test("an invalid params slug stops SSR with 403 reason guard-stop", async () => {
    const { status, html, reason } = await render.withStatus({ url: "/lab/params/NOT_A_SLUG" });
    expect(status).toBe(403);
    expect(reason).toBe("guard-stop");
    expect(html).toContain('data-error="403"');
    expect(payloadJSON(html)).toEqual({});
  });

  test("a valid params slug renders 200", async () => {
    const { status } = await render.withStatus({ url: "/lab/params/hello" });
    expect(status).toBe(200);
  });

  test("an unknown route still renders the missing page with 404", async () => {
    const { status, html } = await render.withStatus({ url: "/nope/deep/path" });
    expect(status).toBe(404);
    expect(html).toContain('data-error="404"');
  });
});
