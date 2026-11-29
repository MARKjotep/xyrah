/**
 * App guards — the real `src/auth/guards.ts` exports used by the page routes.
 *
 * Yvee 0.1.5 fills `GuardContext.server` (`true` for SSR/static export and
 * Bun, `false` for browser navigation), so the guards' client branch can be
 * exercised without a DOM: pass `server: false` and stub `fetch` for the
 * cookie-only `/api/auth/me` fallback. `writeAuthSession` seeds the in-memory
 * session cache that `hasSession` reads first.
 *
 * Pinned here:
 * - `sessionGuard` allows a stored or server-cookie session on the client and
 *   rejects anonymous visitors with `{ kind: "redirect", to: "/login" }`;
 * - `guestGuard` mirrors that for guest-only pages, redirecting signed-in
 *   visitors to `/account`;
 * - both guards allow during server rendering so static export still works;
 * - `slugParamGuard` accepts lowercase slugs and stops invalid/missing params;
 * - `blockNavigationWhenRequested` stops client navigation only for `?block=1`;
 * - the built app renders those pages on the server with the expected status.
 *
 * SSR prerequisite: the `client/` bundle must exist (see
 * `tests/ssr/baseline.test.ts`); this file does not build.
 */

import { afterEach, beforeAll, describe, expect, test } from "bun:test";
import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { toURL } from "yvee";
import type { GuardContext } from "yvee";
import {
  clearAuthSession,
  writeAuthSession,
  type AuthSession,
} from "../../src/auth/client";
import {
  blockNavigationWhenRequested,
  guestGuard,
  sessionGuard,
  slugParamGuard,
} from "../../src/auth/guards";

const SESSION: AuthSession = {
  accessToken: "access-1",
  refreshToken: "refresh-1",
  user: { id: 7, username: "ada" },
};

const REPO_ROOT = resolve(import.meta.dir, "../..");
const CLIENT_ENTRY = resolve(REPO_ROOT, "client/index.js");

interface BuiltRenderer {
  withStatus(request: {
    url: string | URL;
  }): Promise<{ html: string; status: number; reason?: string }>;
}

let built: BuiltRenderer;

beforeAll(async () => {
  if (!existsSync(CLIENT_ENTRY)) {
    throw new Error(
      `SSR prerequisite missing: ${CLIENT_ENTRY}. Build the client first ` +
        "(bun builder/html_builder.ts).",
    );
  }
  const mod = (await import("../../client/index.js")) as unknown as {
    default: BuiltRenderer;
  };
  built = mod.default;
});

const originalFetch = globalThis.fetch;

afterEach(() => {
  globalThis.fetch = originalFetch;
  clearAuthSession();
});

function makeContext(overrides: Partial<GuardContext> = {}): GuardContext {
  return {
    app: { id: "mock-app" },
    page: { id: "mock-page" },
    url: toURL("/lab/guard"),
    params: {},
    data: {},
    signal: new AbortController().signal,
    server: false,
    ...overrides,
  } as GuardContext;
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

/** Stub `/api/auth/me` so `hasSession` can probe without a browser cookie. */
function stubMe(handler: () => Response | Promise<Response>): string[] {
  const calls: string[] = [];
  globalThis.fetch = (async (input: RequestInfo | URL) => {
    calls.push(typeof input === "string" ? input : input instanceof URL ? input.href : input.url);
    return handler();
  }) as typeof fetch;
  return calls;
}

/** The anonymous browser response: no session row, so `/me` is a 401. */
function stubAnonymousMe(): string[] {
  return stubMe(() => jsonResponse({ success: false }, 401));
}

describe("sessionGuard — protected pages", () => {
  test("client accept with a locally stored session", async () => {
    writeAuthSession(SESSION);

    expect(await sessionGuard(makeContext())).toEqual({ kind: "allow" });
  });

  test("client accept when only the server cookie resolves /api/auth/me", async () => {
    const calls = stubMe(() =>
      jsonResponse({ success: true, user: { id: 7, username: "ada" } }),
    );

    expect(await sessionGuard(makeContext())).toEqual({ kind: "allow" });
    expect(calls).toEqual(["/api/auth/me"]);
  });

  test("client reject for anonymous visitors redirects to /login", async () => {
    const calls = stubAnonymousMe();

    expect(await sessionGuard(makeContext())).toEqual({
      kind: "redirect",
      to: "/login",
    });
    expect(calls).toEqual(["/api/auth/me"]);
  });

  test("SSR always allows so /account remains statically exportable", async () => {
    // No fetch stub: the server branch must not probe /me.
    const result = await sessionGuard(makeContext({ server: true }));

    expect(result).toEqual({ kind: "allow" });
  });

  test("a missing `server` flag is treated as server-side (fail open, old behavior)", async () => {
    const result = await sessionGuard({
      ...makeContext(),
      server: undefined,
    } as unknown as GuardContext);

    expect(result).toEqual({ kind: "allow" });
  });
});

describe("guestGuard — guest-only pages", () => {
  test("client accept for anonymous visitors", async () => {
    stubAnonymousMe();

    expect(await guestGuard(makeContext())).toEqual({ kind: "allow" });
  });

  test("client reject with a stored session redirects to /account", async () => {
    writeAuthSession(SESSION);

    expect(await guestGuard(makeContext())).toEqual({
      kind: "redirect",
      to: "/account",
    });
  });

  test("client reject when /api/auth/me resolves without a local token pair", async () => {
    const calls = stubMe(() =>
      jsonResponse({ success: true, user: { id: 7, username: "ada" } }),
    );

    expect(await guestGuard(makeContext())).toEqual({
      kind: "redirect",
      to: "/account",
    });
    expect(calls).toEqual(["/api/auth/me"]);
  });

  test("SSR always allows so /login and /register remain statically exportable", async () => {
    writeAuthSession(SESSION);

    expect(await guestGuard(makeContext({ server: true }))).toEqual({
      kind: "allow",
    });
  });
});

describe("slugParamGuard — /lab/params/:param", () => {
  test("accepts a lowercase slug", async () => {
    expect(await slugParamGuard(makeContext({ params: { param: "hello-world" } }))).toEqual({
      kind: "allow",
    });
  });

  test("stops an invalid slug on both client and server", async () => {
    expect(await slugParamGuard(makeContext({ params: { param: "NOT_A_SLUG" } }))).toEqual({
      kind: "stop",
    });
    expect(
      await slugParamGuard(makeContext({ params: { param: "NO" }, server: true })),
    ).toEqual({ kind: "stop" });
  });

  test("stops a missing param without calling a validator", async () => {
    expect(await slugParamGuard(makeContext({ params: {} }))).toEqual({ kind: "stop" });
  });
});

describe("blockNavigationWhenRequested", () => {
  test("stops client navigation only when ?block=1 is present", async () => {
    expect(
      await blockNavigationWhenRequested(makeContext({ url: toURL("/lab/guard?block=1") })),
    ).toEqual({ kind: "stop" });
    expect(
      await blockNavigationWhenRequested(makeContext({ url: toURL("/lab/guard") })),
    ).toEqual({ kind: "allow" });
  });

  test("allows the SSR/static render even with ?block=1", async () => {
    expect(
      await blockNavigationWhenRequested(
        makeContext({ url: toURL("/lab/guard?block=1"), server: true }),
      ),
    ).toEqual({ kind: "allow" });
  });
});

describe("built app — SSR guard decisions", () => {
  test("session-protected and guest-only pages render 200 on the server", async () => {
    for (const path of ["/account", "/login", "/register"]) {
      const { status, reason } = await built.withStatus({ url: path });
      expect(status).toBe(200);
      expect(reason).toBeUndefined();
    }
  });

  test("the params guard stops an invalid slug with 403 during SSR", async () => {
    const { status, reason } = await built.withStatus({
      url: "/lab/params/NOT_A_SLUG",
    });
    expect(status).toBe(403);
    expect(reason).toBe("guard-stop");
  });

  test("a valid slug and a blocked guard link still render 200", async () => {
    for (const path of ["/lab/params/hello", "/lab/guard?block=1"]) {
      const { status, reason } = await built.withStatus({ url: path });
      expect(status).toBe(200);
      expect(reason).toBeUndefined();
    }
  });
});
