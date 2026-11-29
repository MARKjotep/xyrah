/**
 * Bun layer — `src/auth/client.ts` without a browser.
 *
 * The module is written for the browser (localStorage via Yvee's `local`
 * BrowserStore) but is import-safe during SSR. Bun has no `window`, so this
 * file pins:
 * - import works with no window; the only import-time global probe is Yvee
 *   0.1.4's module-scope `isClient` (`typeof window`), so a hostile throwing
 *   getter is observed at import (dated pin below);
 * - `isAuthUser` shape validation;
 * - the in-memory session cache (`write`/`read`/`clear`) works without storage;
 * - the `yvee.auth.session` storage key and JSON round-trip through a
 *   browser-shaped `window.localStorage`, rejected stored shapes, and
 *   `isClient === true` in a child process that defines `window` before import;
 * - `requestJSON` flows (`login`, `register`, `fetchMe`, `hasSession`,
 *   `refreshAuthSession`, `logout`) against a stubbed `fetch`, including
 *   response-shape and HTTP error mapping.
 *
 * Browser-side persistence across reloads is pinned by `tests/e2e/auth.e2e.ts`.
 */

import { afterEach, beforeAll, describe, expect, test } from "bun:test";
import { resolve } from "node:path";
import {
  clearAuthSession,
  fetchMe,
  hasSession,
  isAuthUser,
  login,
  logout,
  readAuthSession,
  refreshAuthSession,
  register,
  writeAuthSession,
  type AuthSession,
} from "../../src/auth/client";

const REPO_ROOT = resolve(import.meta.dir, "../..");
const STORAGE_KEY = "yvee.auth.session";

const SESSION: AuthSession = {
  accessToken: "access-1",
  refreshToken: "refresh-1",
  user: { id: "u-1", username: "mark" },
};

const originalFetch = globalThis.fetch;

afterEach(() => {
  globalThis.fetch = originalFetch;
  clearAuthSession();
});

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

function stubFetch(handler: (call: FetchCall) => Response | Promise<Response>): FetchCall[] {
  const calls: FetchCall[] = [];
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    const call = { url, init };
    calls.push(call);
    return handler(call);
  }) as typeof fetch;
  return calls;
}

function bodyOf(call: FetchCall): Record<string, unknown> {
  return JSON.parse(String(call.init?.body ?? "{}")) as Record<string, unknown>;
}

describe("module import is browser-gated", () => {
  test("Bun has no window/document, yet the module imported and pure exports work", () => {
    expect(typeof window).toBe("undefined");
    expect(typeof document).toBe("undefined");
    expect(typeof readAuthSession).toBe("function");
    expect(readAuthSession()).toBeUndefined();
  });

  test("a child Bun process imports the module when `window` resolves to undefined", () => {
    const script = [
      'Object.defineProperty(globalThis, "window", {',
      "  configurable: true,",
      "  get() { return undefined; },",
      "});",
      'const mod = await import("./src/auth/client.ts");',
      'console.log([typeof mod.login, typeof mod.readAuthSession].join(":"));',
    ].join("\n");

    const child = Bun.spawnSync([process.execPath, "-e", script], {
      cwd: REPO_ROOT,
      stdout: "pipe",
      stderr: "pipe",
    });

    expect(child.exitCode).toBe(0);
    expect(child.stderr.toString()).not.toContain("window touched");
    expect(child.stdout.toString().trim()).toBe("function:function");
  });

  test("yvee 0.1.4 probes `typeof window` once at import (dated pin)", () => {
    // Dated 2026-11-23, yvee 0.1.4: `isClient` is evaluated at module scope
    // with `typeof window`, so a hostile throwing getter is now observed while
    // importing a module that imports yvee. Real Bun/SSR environments simply
    // have no `window` property, so this does not affect server rendering.
    const script = [
      'Object.defineProperty(globalThis, "window", {',
      "  configurable: true,",
      '  get() { throw new Error("window touched during import"); },',
      "});",
      'await import("./src/auth/client.ts");',
    ].join("\n");

    const child = Bun.spawnSync([process.execPath, "-e", script], {
      cwd: REPO_ROOT,
      stdout: "pipe",
      stderr: "pipe",
    });

    expect(child.exitCode).not.toBe(0);
    expect(child.stderr.toString()).toContain("window touched during import");
  });
});

describe("isAuthUser — response shape validation", () => {
  test("accepts a string or numeric id with a string username", () => {
    expect(isAuthUser({ id: "u-1", username: "mark" })).toBe(true);
    expect(isAuthUser({ id: 1, username: "mark" })).toBe(true);
    expect(isAuthUser({ id: 0, username: "" })).toBe(true);
    expect(isAuthUser({ id: -1, username: "mark", extra: true })).toBe(true);
  });

  test("rejects non-records, missing fields, and wrong field types", () => {
    for (const value of [
      null,
      undefined,
      "mark",
      1,
      true,
      [],
      [{ id: 1, username: "mark" }],
      {},
      { id: "u-1" },
      { username: "mark" },
      { id: true, username: "mark" },
      { id: {}, username: "mark" },
      { id: 1, username: 2 },
      { id: 1, username: null },
    ]) {
      expect(isAuthUser(value)).toBe(false);
    }
  });
});

describe("session cache without window", () => {
  test("read is undefined and does not create storage", () => {
    expect(readAuthSession()).toBeUndefined();
  });

  test("write caches the exact session object and never throws without storage", () => {
    const written = writeAuthSession(SESSION);
    expect(written).toBe(SESSION);
    expect(readAuthSession()).toBe(SESSION);
  });

  test("clear drops the in-memory copy", () => {
    writeAuthSession(SESSION);
    clearAuthSession();
    expect(readAuthSession()).toBeUndefined();
  });
});

interface BrowserProbe {
  isClient: boolean;
  writeKeys: string[];
  stored: unknown;
  readBack: unknown;
  clearRemoved: boolean;
  corruptIgnored: boolean;
}

/**
 * Run the storage paths in a child Bun process that defines `window` *before*
 * importing the module. `isClient` is a module-scope evaluation in yvee 0.1.4,
 * so a browser-shaped environment has to exist before the import.
 */
function runBrowserPersistenceProbe(): BrowserProbe {
  const corruptValues = [
    "{not json",
    "null",
    "[]",
    "{}",
    JSON.stringify({ ...SESSION, accessToken: "" }),
    JSON.stringify({ ...SESSION, refreshToken: "" }),
    JSON.stringify({ accessToken: "a", refreshToken: "r" }),
    JSON.stringify({ accessToken: 1, refreshToken: "r", user: { id: "u-1", username: "mark" } }),
  ];

  const script = [
    "const store = new Map();",
    "const localStorage = {",
    "  getItem: (key) => store.get(key) ?? null,",
    "  setItem: (key, value) => { store.set(key, String(value)); },",
    "  removeItem: (key) => { store.delete(key); },",
    "  clear: () => store.clear(),",
    "  key: (index) => [...store.keys()][index] ?? null,",
    "  get length() { return store.size; },",
    "};",
    'globalThis.window = { localStorage, sessionStorage: localStorage };',
    'const { isClient } = await import("yvee");',
    'const mod = await import("./src/auth/client.ts");',
    `const SESSION = ${JSON.stringify(SESSION)};`,
    'const KEY = "yvee.auth.session";',
    "const out = { isClient };",
    "mod.writeAuthSession(SESSION);",
    "out.writeKeys = [...store.keys()];",
    "out.stored = JSON.parse(store.get(KEY));",
    "mod.clearAuthSession();",
    "out.clearRemoved = !store.has(KEY);",
    "store.set(KEY, JSON.stringify(SESSION));",
    "out.readBack = mod.readAuthSession();",
    `const corrupt = ${JSON.stringify(corruptValues)};`,
    "out.corruptIgnored = corrupt.every((raw) => {",
    "  mod.clearAuthSession();",
    "  store.set(KEY, raw);",
    "  return mod.readAuthSession() === undefined && store.has(KEY);",
    "});",
    "console.log(JSON.stringify(out));",
  ].join("\n");

  const child = Bun.spawnSync([process.execPath, "-e", script], {
    cwd: REPO_ROOT,
    stdout: "pipe",
    stderr: "pipe",
  });

  expect(child.exitCode, child.stderr.toString()).toBe(0);
  return JSON.parse(child.stdout.toString().trim()) as BrowserProbe;
}

describe("localStorage persistence with a browser-shaped window (child process)", () => {
  let probe: BrowserProbe;

  beforeAll(() => {
    probe = runBrowserPersistenceProbe();
  });

  test("isClient is true and writes JSON under the yvee.auth.session key", () => {
    expect(probe.isClient).toBe(true);
    expect(probe.writeKeys).toEqual([STORAGE_KEY]);
    expect(probe.stored).toEqual(SESSION);
  });

  test("a stored session is read back after the memory cache is cleared", () => {
    expect(probe.readBack).toEqual(SESSION);
  });

  test("clear removes the stored key", () => {
    expect(probe.clearRemoved).toBe(true);
  });

  test("malformed or incomplete stored values are ignored and retained", () => {
    expect(probe.corruptIgnored).toBe(true);
  });
});

describe("login", () => {
  test("posts credentials and stores the returned session", async () => {
    const calls = stubFetch(() =>
      jsonResponse({
        success: true,
        user: { id: 7, username: "ada" },
        accessToken: "a",
        refreshToken: "r",
      }),
    );

    const session = await login("ada", "secret");

    expect(session).toEqual({
      accessToken: "a",
      refreshToken: "r",
      user: { id: 7, username: "ada" },
    });
    expect(readAuthSession()).toBe(session);

    expect(calls.length).toBe(1);
    expect(calls[0]?.url).toBe("/api/auth/login");
    expect(calls[0]?.init?.method).toBe("POST");
    expect(calls[0]?.init?.credentials).toBe("same-origin");
    expect(bodyOf(calls[0]!)).toEqual({ username: "ada", password: "secret" });
  });

  test("surfaces the server error message from an HTTP error body", async () => {
    stubFetch(() => jsonResponse({ error: "Invalid credentials" }, 401));

    await expect(login("ada", "nope")).rejects.toThrow("Invalid credentials");
    expect(readAuthSession()).toBeUndefined();
  });

  test("falls back to the status when the error body is not JSON", async () => {
    stubFetch(() => new Response("nope", { status: 500, headers: { "content-type": "text/plain" } }));

    await expect(login("ada", "nope")).rejects.toThrow("Request failed (HTTP 500)");
  });

  test("rejects a success payload without a user or token pair", async () => {
    stubFetch(() => jsonResponse({ success: true, accessToken: "a", refreshToken: "r" }));
    await expect(login("ada", "secret")).rejects.toThrow(
      "Login response did not include a user",
    );

    stubFetch(() =>
      jsonResponse({ success: true, user: { id: 1, username: "ada" }, accessToken: 1, refreshToken: "r" }),
    );
    await expect(login("ada", "secret")).rejects.toThrow(
      "Login response did not include a token pair",
    );
  });

  test("rejects a payload the request validator refuses", async () => {
    stubFetch(() => jsonResponse({ success: false, error: "denied" }));

    await expect(login("ada", "secret")).rejects.toThrow("Response JSON failed validation.");
  });
});

describe("register", () => {
  test("returns the user id from a success payload", async () => {
    const calls = stubFetch(() => jsonResponse({ success: true, userId: "u-9" }));

    await expect(register("new", "pw")).resolves.toBe("u-9");

    expect(calls[0]?.url).toBe("/api/auth/register");
    expect(calls[0]?.init?.method).toBe("POST");
    expect(bodyOf(calls[0]!)).toEqual({ username: "new", password: "pw" });
  });

  test("rejects a success payload without a user id", async () => {
    stubFetch(() => jsonResponse({ success: true }));
    await expect(register("new", "pw")).rejects.toThrow(
      "Registration response did not include a user id",
    );
  });

  test("maps HTTP errors to the server message", async () => {
    stubFetch(() => jsonResponse({ error: "Username taken" }, 409));
    await expect(register("new", "pw")).rejects.toThrow("Username taken");
  });
});

describe("fetchMe / hasSession", () => {
  test("fetchMe sends the bearer token when a session is cached", async () => {
    writeAuthSession(SESSION);
    const calls = stubFetch(() => jsonResponse({ success: true, user: { id: "u-1", username: "mark" } }));

    expect(await fetchMe()).toEqual({ id: "u-1", username: "mark" });

    expect(calls[0]?.url).toBe("/api/auth/me");
    expect(calls[0]?.init?.method).toBe("GET");
    expect(calls[0]?.init?.credentials).toBe("same-origin");
    expect((calls[0]?.init?.headers as Record<string, string>).authorization).toBe("Bearer access-1");
  });

  test("fetchMe sends no Authorization header without a session", async () => {
    const calls = stubFetch(() => jsonResponse({ success: true, user: { id: "u-1", username: "mark" } }));

    expect(await fetchMe()).toEqual({ id: "u-1", username: "mark" });
    expect(calls[0]?.init?.headers).toBeUndefined();
  });

  test("fetchMe returns undefined for an invalid user or an HTTP error", async () => {
    stubFetch(() => jsonResponse({ success: true, user: { id: "u-1" } }));
    expect(await fetchMe()).toBeUndefined();

    stubFetch(() => jsonResponse({ success: true, user: { id: "u-1", username: "mark" } }, 401));
    expect(await fetchMe()).toBeUndefined();
  });

  test("hasSession short-circuits on the local session", async () => {
    writeAuthSession(SESSION);
    const calls = stubFetch(() => jsonResponse({ success: false }));

    expect(await hasSession()).toBe(true);
    expect(calls.length).toBe(0);
  });

  test("hasSession falls back to /me without a local session", async () => {
    stubFetch(() => jsonResponse({ success: true, user: { id: "u-1", username: "mark" } }));
    expect(await hasSession()).toBe(true);

    stubFetch(() => jsonResponse({ success: false }, 401));
    expect(await hasSession()).toBe(false);
  });
});

describe("refreshAuthSession", () => {
  test("returns undefined and makes no request without a session", async () => {
    const calls = stubFetch(() => jsonResponse({}));

    expect(await refreshAuthSession()).toBeUndefined();
    expect(calls.length).toBe(0);
  });

  test("rotates the pair, preserves the user, and updates the cache", async () => {
    writeAuthSession(SESSION);
    const calls = stubFetch(() =>
      jsonResponse({ success: true, accessToken: "access-2", refreshToken: "refresh-2" }),
    );

    const refreshed = await refreshAuthSession();

    expect(refreshed).toEqual({
      accessToken: "access-2",
      refreshToken: "refresh-2",
      user: SESSION.user,
    });
    expect(readAuthSession()).toEqual(refreshed);

    expect(calls[0]?.url).toBe("/api/auth/refresh");
    expect(calls[0]?.init?.method).toBe("POST");
    expect((calls[0]?.init?.headers as Record<string, string>)["x-refresh-token"]).toBe("refresh-1");
  });

  test("an incomplete or failed refresh keeps the previous session", async () => {
    writeAuthSession(SESSION);

    stubFetch(() => jsonResponse({ success: true, accessToken: "access-2" }));
    expect(await refreshAuthSession()).toBeUndefined();
    expect(readAuthSession()).toBe(SESSION);

    stubFetch(() => jsonResponse({ error: "expired" }, 401));
    expect(await refreshAuthSession()).toBeUndefined();
    expect(readAuthSession()).toBe(SESSION);
  });
});

describe("logout", () => {
  test("posts the bearer token and always clears the local copy", async () => {
    writeAuthSession(SESSION);
    const calls = stubFetch(() => new Response(null, { status: 204 }));

    await logout();

    expect(calls[0]?.url).toBe("/api/auth/logout");
    expect(calls[0]?.init?.method).toBe("POST");
    expect((calls[0]?.init?.headers as Record<string, string>).authorization).toBe("Bearer access-1");
    expect(readAuthSession()).toBeUndefined();
  });

  test("network failure still clears the local copy", async () => {
    writeAuthSession(SESSION);
    stubFetch(() => {
      throw new TypeError("offline");
    });

    await expect(logout()).resolves.toBeUndefined();
    expect(readAuthSession()).toBeUndefined();
  });
});
