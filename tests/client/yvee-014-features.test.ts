/**
 * Yvee 0.1.4 — runtime pins for the ten features adopted (or evaluated) in
 * this suite. No CHANGELOG ships with the package, so every claim here is
 * verified against `node_modules/yvee/dist/index.js` / `index.d.ts` at runtime.
 *
 * Browser-only branches that need Yvee's real hydration pass (`ssrData()` on
 * the initial mount, guard redirects after mount, socket frames over a real
 * WebSocket) stay in `tests/e2e/*`; this file pins the parts observable in Bun
 * plus the runner-level guard decisions through `Yvee#load`.
 */

import { afterEach, describe, expect, test } from "bun:test";
import { resolve } from "node:path";
import {
  BrowserStore,
  HTTPError,
  Page,
  SocketController,
  Yvee,
  buildReturnTo,
  dom,
  isClient,
  local,
  readCookie,
  readReturnTo,
  renderDom,
  requestForm,
  requestJSON,
  requireGuard,
  route,
  toURL,
  use,
  type YveeURL,
} from "yvee";

const IS_RECORD = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

interface FetchCall {
  url: string;
  init: RequestInit | undefined;
}

function recordFetch(
  handler: (call: FetchCall) => Response | Promise<Response>,
): FetchCall[] & { impl: typeof fetch } {
  const calls: FetchCall[] = [];
  const impl = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    const call = { url, init };
    calls.push(call);
    return handler(call);
  }) as typeof fetch;
  return Object.assign(calls, { impl });
}

function headerOf(init: RequestInit | undefined, name: string): string | null {
  return new Headers(init?.headers).get(name);
}

function bodyJSON(init: RequestInit | undefined): Record<string, unknown> {
  return JSON.parse(String(init?.body ?? "{}")) as Record<string, unknown>;
}

/** Install a `document` stub for one test, then restore the previous value. */
async function withDocument<T>(value: unknown, run: () => Promise<T> | T): Promise<T> {
  const globals = globalThis as unknown as { document?: unknown };
  const previous = globals.document;
  globals.document = value;
  try {
    return await run();
  } finally {
    if (previous === undefined) delete globals.document;
    else globals.document = previous;
  }
}

/** Install a `window` stub (BrowserStore reads it at call time). */
async function withWindow<T>(run: (store: Map<string, string>) => Promise<T> | T): Promise<T> {
  const globals = globalThis as unknown as { window?: unknown };
  const previous = globals.window;
  const store = new Map<string, string>();
  const localStorage = {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => {
      store.set(key, String(value));
    },
    removeItem: (key: string) => {
      store.delete(key);
    },
    clear: () => store.clear(),
    key: (index: number) => [...store.keys()][index] ?? null,
    get length() {
      return store.size;
    },
  };
  globals.window = { localStorage, sessionStorage: localStorage };
  try {
    return await run(store);
  } finally {
    if (previous === undefined) delete globals.window;
    else globals.window = previous;
  }
}

let mintCounter = 0;
function mintEndpoint(): string {
  mintCounter += 1;
  return `/__probe/csrf-${mintCounter}`;
}

afterEach(() => {
  const globals = globalThis as unknown as { document?: unknown; window?: unknown };
  delete globals.document;
  delete globals.window;
});

// ---------------------------------------------------------------------------
// 2. readCookie(name)
// ---------------------------------------------------------------------------

describe("readCookie — readable double-submit cookie", () => {
  test("returns undefined without a document or when the cookie is absent", async () => {
    expect(readCookie("csrf_token")).toBeUndefined();
    await withDocument({}, () => {
      expect(readCookie("csrf_token")).toBeUndefined();
    });
  });

  test("splits, trims, and decodes the value exactly once", async () => {
    await withDocument({ cookie: "a=1; csrf_token=he%20llo%2Fworld ; b=2" }, () => {
      expect(readCookie("csrf_token")).toBe("he llo/world");
      expect(readCookie("missing")).toBeUndefined();
    });
  });

  test("malformed percent-encoding returns the raw value", async () => {
    await withDocument({ cookie: "csrf_token=%E0%A4%A" }, () => {
      expect(readCookie("csrf_token")).toBe("%E0%A4%A");
    });
  });
});

// ---------------------------------------------------------------------------
// 3. HTTPError.body
// ---------------------------------------------------------------------------

describe("HTTPError — parsed body without re-consuming the response", () => {
  test("fromResponse parses a JSON { error } body and keeps the response readable", async () => {
    const response = jsonResponse({ error: "Invalid credentials", extra: 1 }, 401);
    const error = await HTTPError.fromResponse(response);

    expect(error).toBeInstanceOf(HTTPError);
    expect(error.body).toEqual({ error: "Invalid credentials", extra: 1 });
    expect(error.message).toBe("Invalid credentials");
    expect(error.response).toBe(response);
    expect(await response.json()).toEqual({ error: "Invalid credentials", extra: 1 });
  });

  test("prefers { message }, falls back to the status text, and honours an explicit message", async () => {
    const messageBody = await HTTPError.fromResponse(jsonResponse({ message: "try again" }, 400));
    expect(messageBody.message).toBe("try again");

    const plain = await HTTPError.fromResponse(new Response("nope", { status: 500 }));
    expect(plain.body).toBeUndefined();
    expect(plain.message).toContain("HTTP 500");

    const explicit = await HTTPError.fromResponse(jsonResponse({ error: "ignored" }, 400), "explicit");
    expect(explicit.message).toBe("explicit");
    expect(explicit.body).toEqual({ error: "ignored" });
  });

  test("requestJSON throws an HTTPError with the parsed body", async () => {
    const calls = recordFetch(() => jsonResponse({ error: "denied" }, 422));

    let caught: unknown;
    try {
      await requestJSON("/__probe/http-error", {
        validate: IS_RECORD,
        fetch: calls.impl,
      });
    } catch (error) {
      caught = error;
    }

    expect(caught).toBeInstanceOf(HTTPError);
    expect((caught as HTTPError).body).toEqual({ error: "denied" });
    expect((caught as HTTPError).message).toBe("denied");
    expect(calls.length).toBe(1);
  });
});

// ---------------------------------------------------------------------------
// 1 + 10. requestJSON CSRF awareness and token minting
// ---------------------------------------------------------------------------

describe("requestJSON — CSRF header, body field, and minting", () => {
  test("a readable cookie attaches the header and body field without a mint request", async () => {
    await withDocument({ cookie: "csrf_token=abc%2Fdef" }, async () => {
      const calls = recordFetch(() => jsonResponse({ ok: true }));

      await requestJSON("/__probe/cookie", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ message: "hi" }),
        csrf: { endpoint: mintEndpoint() },
        validate: IS_RECORD,
        fetch: calls.impl,
      });

      expect(calls.length).toBe(1);
      expect(calls[0]!.url).toBe("/__probe/cookie");
      expect(headerOf(calls[0]!.init, "x-csrf-token")).toBe("abc/def");
      expect(bodyJSON(calls[0]!.init)).toEqual({ message: "hi", csrfToken: "abc/def" });
    });
  });

  test("the meta tag is the fallback when no cookie is readable", async () => {
    await withDocument(
      {
        cookie: "",
        querySelector: (selector: string) =>
          selector === 'meta[name="csrf-token"]'
            ? { getAttribute: (name: string) => (name === "content" ? "meta-token" : null) }
            : null,
      },
      async () => {
        const calls = recordFetch(() => jsonResponse({ ok: true }));

        await requestJSON("/__probe/meta", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ message: "meta" }),
          csrf: { endpoint: mintEndpoint() },
          validate: IS_RECORD,
          fetch: calls.impl,
        });

        expect(calls.length).toBe(1);
        expect(headerOf(calls[0]!.init, "x-csrf-token")).toBe("meta-token");
        expect(bodyJSON(calls[0]!.init).csrfToken).toBe("meta-token");
      },
    );
  });

  test("csrf.endpoint mints once, caches per endpoint, and a rotated cookie wins", async () => {
    await withDocument({ cookie: "" }, async () => {
      const endpoint = mintEndpoint();
      const calls = recordFetch((call) =>
        call.url === endpoint
          ? jsonResponse({ success: true, csrfToken: "minted-1" })
          : jsonResponse({ ok: true }),
      );

      const options = {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ message: "x" }),
        csrf: { endpoint },
        validate: IS_RECORD,
        fetch: calls.impl,
      };

      await requestJSON("/__probe/mint-a", options);
      await requestJSON("/__probe/mint-b", options);

      expect(calls.map((call) => call.url)).toEqual([endpoint, "/__probe/mint-a", "/__probe/mint-b"]);
      expect(calls[0]!.init?.method).toBe("GET");
      expect(headerOf(calls[1]!.init, "x-csrf-token")).toBe("minted-1");
      expect(headerOf(calls[2]!.init, "x-csrf-token")).toBe("minted-1");
      expect(bodyJSON(calls[2]!.init).csrfToken).toBe("minted-1");

      // A readable cookie always takes precedence over the minted cache.
      (globalThis as unknown as { document: { cookie: string } }).document.cookie =
        "csrf_token=rotated";
      await requestJSON("/__probe/mint-c", options);

      expect(calls.length).toBe(4);
      expect(headerOf(calls[3]!.init, "x-csrf-token")).toBe("rotated");
      expect(bodyJSON(calls[3]!.init).csrfToken).toBe("rotated");
    });
  });

  test("csrf: true uses the default /csrf endpoint, header, and field", async () => {
    await withDocument({ cookie: "" }, async () => {
      const calls = recordFetch((call) =>
        call.url === "/csrf"
          ? jsonResponse({ csrfToken: "default-token" })
          : jsonResponse({ ok: true }),
      );

      await requestJSON("/__probe/default", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ message: "default" }),
        csrf: true,
        validate: IS_RECORD,
        fetch: calls.impl,
      });

      expect(calls.map((call) => call.url)).toEqual(["/csrf", "/__probe/default"]);
      expect(headerOf(calls[1]!.init, "x-csrf-token")).toBe("default-token");
      expect(bodyJSON(calls[1]!.init).csrfToken).toBe("default-token");
    });
  });

  test("an existing body field and a non-JSON body are never overwritten", async () => {
    await withDocument({ cookie: "csrf_token=from-cookie" }, async () => {
      const calls = recordFetch(() => jsonResponse({ ok: true }));

      await requestJSON("/__probe/existing-field", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ message: "keep", csrfToken: "keep-me" }),
        csrf: { endpoint: mintEndpoint() },
        validate: IS_RECORD,
        fetch: calls.impl,
      });
      await requestJSON("/__probe/text-body", {
        method: "POST",
        headers: { "content-type": "text/plain" },
        body: "raw payload",
        csrf: { endpoint: mintEndpoint() },
        validate: IS_RECORD,
        fetch: calls.impl,
      });

      expect(headerOf(calls[0]!.init, "x-csrf-token")).toBe("from-cookie");
      expect(bodyJSON(calls[0]!.init)).toEqual({ message: "keep", csrfToken: "keep-me" });
      expect(headerOf(calls[1]!.init, "x-csrf-token")).toBe("from-cookie");
      expect(calls[1]!.init?.body).toBe("raw payload");
    });
  });

  test("csrf: false and a token-less endpoint:false reject before sending", async () => {
    const calls = recordFetch(() => jsonResponse({ ok: true }));

    await requestJSON("/__probe/no-csrf", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ message: "none", csrfToken: "" }),
      csrf: false,
      validate: IS_RECORD,
      fetch: calls.impl,
    });

    expect(calls.length).toBe(1);
    expect(headerOf(calls[0]!.init, "x-csrf-token")).toBeNull();
    expect(bodyJSON(calls[0]!.init)).toEqual({ message: "none", csrfToken: "" });

    let afterReject = 0;
    const rejecting = recordFetch(() => {
      afterReject += 1;
      return jsonResponse({ ok: true });
    });

    await expect(
      requestJSON("/__probe/no-token", {
        method: "POST",
        csrf: { endpoint: false },
        validate: IS_RECORD,
        fetch: rejecting.impl,
      }),
    ).rejects.toThrow("No CSRF token is available");
    expect(afterReject).toBe(0);
  });
});

// ---------------------------------------------------------------------------
// 4. requestForm
// ---------------------------------------------------------------------------

describe("requestForm — one result shape, never throws", () => {
  test("serializes JSON with POST and reports { ok, status, data }", async () => {
    const calls = recordFetch((call) => jsonResponse({ ok: true, echo: call.url }));

    const result = await requestForm<Record<string, unknown>>("/__probe/form-ok", {
      data: { message: "hello" },
      fetch: calls.impl,
    });

    expect(result).toEqual({ ok: true, status: 200, data: { ok: true, echo: "/__probe/form-ok" } });
    expect(calls[0]!.init?.method).toBe("POST");
    expect(headerOf(calls[0]!.init, "content-type")).toBe("application/json");
    expect(bodyJSON(calls[0]!.init)).toEqual({ message: "hello" });
  });

  test("HTTP failures resolve { ok: false, status, error } instead of throwing", async () => {
    const calls = recordFetch(() => jsonResponse({ error: "bad form" }, 403));

    const result = await requestForm("/__probe/form-403", {
      data: {},
      fetch: calls.impl,
    });

    expect(result).toEqual({ ok: false, status: 403, error: "bad form" });
  });

  test("network failures report status 0 and no response", async () => {
    const result = await requestForm("/__probe/form-offline", {
      data: {},
      fetch: (async () => {
        throw new TypeError("offline");
      }) as unknown as typeof fetch,
    });

    expect(result).toEqual({ ok: false, status: 0, error: "offline" });
  });

  test("204 is a success with no data; a rejected validator is a failure", async () => {
    const noContent = await requestForm("/__probe/form-204", {
      data: {},
      fetch: (async () => new Response(null, { status: 204 })) as unknown as typeof fetch,
    });
    expect(noContent).toEqual({ ok: true, status: 204, data: undefined });

    const invalid = await requestForm("/__probe/form-invalid", {
      data: {},
      validate: (value): value is { id: string } =>
        IS_RECORD(value) && typeof value.id === "string",
      fetch: (async () => jsonResponse({ nope: true })) as unknown as typeof fetch,
    });
    expect(invalid).toEqual({
      ok: false,
      status: 200,
      error: "Response JSON failed validation.",
    });
  });

  test("serialization failures resolve a failure result instead of throwing", async () => {
    const circular: Record<string, unknown> = {};
    circular.self = circular;

    const result = await requestForm("/__probe/form-circular", {
      data: circular,
      fetch: (async () => {
        throw new Error("must not fetch");
      }) as unknown as typeof fetch,
    });

    expect(result.ok).toBe(false);
    expect(result.status).toBe(0);
    expect(result.error).toMatch(/cyclic|circular/i);
  });

  test("passes FormData bodies through and forwards CSRF options", async () => {
    const endpoint = mintEndpoint();
    const calls = recordFetch((call) =>
      call.url === endpoint
        ? jsonResponse({ csrfToken: "form-token" })
        : jsonResponse({ ok: true }),
    );
    const form = new FormData();
    form.set("message", "from form data");

    const result = await requestForm("/__probe/form-data", {
      body: form,
      csrf: { endpoint },
      fetch: calls.impl,
    });

    expect(result.ok).toBe(true);
    expect(calls.map((call) => call.url)).toEqual([endpoint, "/__probe/form-data"]);
    expect(calls[1]!.init?.body).toBe(form);
    expect(headerOf(calls[1]!.init, "x-csrf-token")).toBe("form-token");
  });
});

// ---------------------------------------------------------------------------
// 5. SocketController queueing and reactive state
// ---------------------------------------------------------------------------

interface FakeSocket {
  readyState: number;
  send(value: string): void;
}

function fakeSocket(): { socket: FakeSocket; sent: string[] } {
  const sent: string[] = [];
  return {
    sent,
    socket: {
      readyState: 0,
      send: (value: string) => sent.push(value),
    },
  };
}

const OPEN = 1;
const CLOSED = 3;

describe("SocketController — FIFO queue and connection state", () => {
  test("starts connecting, queues before open, and flushes in order on open", () => {
    const { socket, sent } = fakeSocket();
    const controller = new SocketController();

    expect(controller.state.value).toBe("connecting");
    controller.send({ seq: 1 });
    controller.send({ seq: 2 });
    controller.attach(socket as unknown as WebSocket);
    expect(controller.state.value).toBe("connecting");
    expect(sent).toEqual([]);

    socket.readyState = OPEN;
    controller.opened();
    controller.flush();

    expect(controller.state.value).toBe("open");
    expect(sent).toEqual([JSON.stringify({ seq: 1 }), JSON.stringify({ seq: 2 })]);
  });

  test("sends immediately while open; queues during a closed retry and flushes after reconnect", () => {
    const { socket, sent } = fakeSocket();
    const controller = new SocketController();
    controller.attach(socket as unknown as WebSocket);
    socket.readyState = OPEN;
    controller.opened();

    controller.send({ seq: 3 });
    expect(sent).toEqual([JSON.stringify({ seq: 3 })]);

    socket.readyState = CLOSED;
    controller.closed();
    expect(controller.state.value).toBe("closed");

    controller.send({ seq: 4 });
    expect(sent).toHaveLength(1);

    controller.attach(socket as unknown as WebSocket);
    expect(controller.state.value).toBe("connecting");
    socket.readyState = OPEN;
    controller.opened();
    controller.flush();

    expect(controller.state.value).toBe("open");
    expect(sent).toEqual([JSON.stringify({ seq: 3 }), JSON.stringify({ seq: 4 })]);
  });

  test("sendJson stays fire-and-forget while the socket is not open", () => {
    const { socket, sent } = fakeSocket();
    const controller = new SocketController();
    controller.attach(socket as unknown as WebSocket);

    controller.sendJson({ dropped: true });
    expect(sent).toEqual([]);

    socket.readyState = OPEN;
    controller.sendJson({ kept: true });
    expect(sent).toEqual([JSON.stringify({ kept: true })]);
  });

  test("dispose clears the queue and closes the state", () => {
    const { socket, sent } = fakeSocket();
    const controller = new SocketController();
    controller.attach(socket as unknown as WebSocket);
    controller.send({ queued: true });

    controller.dispose();
    expect(controller.state.value).toBe("closed");

    socket.readyState = OPEN;
    controller.flush();
    expect(sent).toEqual([]);
  });
});

// ---------------------------------------------------------------------------
// 6. page.ssrData()
// ---------------------------------------------------------------------------

describe("page.ssrData() — consume-once boundary", () => {
  test("returns the request data on every call without a document (SSR)", async () => {
    const page = new Page();
    page.data = { source: "server", items: ["a"] };

    expect(page.ssrData()).toEqual({ source: "server", items: ["a"] });
    expect(page.ssrData()).toEqual({ source: "server", items: ["a"] });
    expect(page.data).toEqual({ source: "server", items: ["a"] });
  });

  test("returns undefined once no hydration pass is live (client re-render / navigation)", async () => {
    // `Yvee.render()` opens the pass only for the initial browser mount. Bun
    // cannot open it; this is the post-hydration/SPA branch. The reconciled
    // first mount is pinned by `tests/e2e/data.e2e.ts`.
    await withDocument({}, () => {
      const page = new Page();
      page.data = { source: "server" };

      expect(page.ssrData()).toBeUndefined();
      expect(page.ssrData()).toBeUndefined();
      expect(page.data).toEqual({ source: "server" });
    });
  });
});

// ---------------------------------------------------------------------------
// 7. Guard returnTo helpers + runner wiring
// ---------------------------------------------------------------------------

interface LoadResult {
  kind: string;
  to?: string;
}

type Loadable = {
  load(url: unknown, signal: AbortSignal): Promise<LoadResult>;
};

function loadResult(app: Yvee, path: string): Promise<LoadResult> {
  return (app as unknown as Loadable).load(toURL(path), new AbortController().signal);
}

describe("guards — returnTo preservation", () => {
  test("buildReturnTo appends an encoded target and readReturnTo decodes it", () => {
    const url: YveeURL = toURL("/account?tab=1#top");

    expect(buildReturnTo(url, "/login")).toBe("/login?returnTo=%2Faccount%3Ftab%3D1%23top");
    expect(buildReturnTo(toURL("/account"), "/login?next=1")).toBe(
      "/login?next=1&returnTo=%2Faccount",
    );

    expect(readReturnTo("/login?returnTo=%2Faccount%3Ftab%3D1")).toBe("/account?tab=1");
    expect(readReturnTo(new URL("https://x.test/login?returnTo=%2Faccount"))).toBe("/account");
    expect(readReturnTo("/login")).toBeUndefined();
  });

  test("the runner appends returnTo for client and SSR guard decisions", async () => {
    @route("/__probe/account")
    @use(() => ({ kind: "redirect", to: "/login", returnTo: true }))
    class Account extends Page {
      body() {
        return dom("p", {}, "account");
      }
    }

    const app = new Yvee();
    app.register(Account);

    expect(await loadResult(app, "/__probe/account")).toEqual({
      kind: "redirect",
      to: "/login?returnTo=%2F__probe%2Faccount",
    });
  });

  test("a guard without returnTo keeps the exact bare redirect", async () => {
    const fallback = { kind: "redirect", to: "/login" } as const;
    const guard = requireGuard(() => false, fallback);
    expect(await guard({} as never)).toBe(fallback);

    @route("/__probe/bare")
    @use(guard)
    class Bare extends Page {
      body() {
        return dom("p", {}, "bare");
      }
    }

    const app = new Yvee();
    app.register(Bare);

    expect(await loadResult(app, "/__probe/bare")).toEqual({ kind: "redirect", to: "/login" });
  });

  test("the runner fills ctx.server = true without a window", async () => {
    let server: unknown;
    const guard = requireGuard(
      (context) => {
        server = (context as { server?: unknown }).server;
        return false;
      },
      { kind: "stop" },
    );

    @route("/__probe/flag")
    @use(guard)
    class Flagged extends Page {
      body() {
        return dom("p", {}, "flagged");
      }
    }

    const app = new Yvee();
    app.register(Flagged);

    expect(await loadResult(app, "/__probe/flag")).toEqual({ kind: "stop" });
    expect(server).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// 8. isClient
// ---------------------------------------------------------------------------

describe("isClient — single module-scope environment flag", () => {
  test("is false in Bun (no window)", () => {
    expect(typeof window).toBe("undefined");
    expect(isClient).toBe(false);
  });

  test("is true in a child process that defines window before importing yvee", () => {
    const child = Bun.spawnSync(
      [
        process.execPath,
        "-e",
        [
          "globalThis.window = {};",
          'const { isClient } = await import("yvee");',
          "console.log(String(isClient));",
        ].join("\n"),
      ],
      {
        cwd: resolveRepoRoot(),
        stdout: "pipe",
        stderr: "pipe",
      },
    );

    expect(child.exitCode, child.stderr.toString()).toBe(0);
    expect(child.stdout.toString().trim()).toBe("true");
  });
});

function resolveRepoRoot(): string {
  return resolve(import.meta.dir, "../..");
}

// ---------------------------------------------------------------------------
// 9. Validated BrowserStore reads
// ---------------------------------------------------------------------------

interface StoredSession {
  token: string;
}

function isStoredSession(value: unknown): value is StoredSession {
  return IS_RECORD(value) && typeof value.token === "string";
}

describe("BrowserStore.get(key, validate) — validated reads", () => {
  test("returns the parsed value only when the validator accepts it", async () => {
    await withWindow((store) => {
      const key = "probe:session";
      const localStore = new BrowserStore("localStorage");
      store.set(key, JSON.stringify({ token: "t" }));

      expect(localStore.get(key, isStoredSession).value).toEqual({ token: "t" });
    });
  });

  test("invalid entries yield undefined but stay in storage for later removal", async () => {
    await withWindow((store) => {
      const key = "probe:invalid";
      const localStore = new BrowserStore("localStorage");
      store.set(key, JSON.stringify({ token: 1 }));

      const stored = localStore.get(key, isStoredSession);
      expect(stored.value).toBeUndefined();
      expect(localStore.has(key)).toBe(true);

      stored.remove();
      expect(localStore.has(key)).toBe(false);
      expect(store.has(key)).toBe(false);
    });
  });

  test("absent keys are undefined; the fallback overload is unchanged", async () => {
    await withWindow(() => {
      const localStore = new BrowserStore("localStorage");
      expect(localStore.get("probe:missing", isStoredSession).value).toBeUndefined();
      expect(localStore.get("probe:missing-fallback", "fallback").value).toBe("fallback");
    });
  });

  test("the local singleton exposes the same overload", async () => {
    await withWindow((store) => {
      store.set("probe:singleton", JSON.stringify({ token: "x" }));
      expect(local.get("probe:singleton", isStoredSession).value).toEqual({ token: "x" });
      expect(local.get("probe:singleton", isStoredSession).value).toEqual({ token: "x" });
    });
  });
});
