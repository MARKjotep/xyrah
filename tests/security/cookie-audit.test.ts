/**
 * P6 — Cookie audit across login/logout/session flows.
 *
 * Inline Map-backed `SessionAuthInterface` (the canonical SQLite store is
 * already covered by P3); this fixture exists only to observe what hits the
 * wire. Verified against rossa@0.1.2:
 * - `setCookie` → `Set-Cookie: <COOKIE_NAME>=<signed sid>; Path=...; Expires=...;
 *   HttpOnly; Secure; SameSite=...` (no `Max-Age`; `Expires` comes from
 *   `COOKIE_LIFETIME`).
 * - `removeCookie` reuses the same name/flags with `Max-Age=0`.
 * - Session values never appear in handler bodies or framework logs; the only
 *   place the sid is visible is the `Set-Cookie` header itself.
 */

import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import {
  Methods,
  Rossa,
  SessionAuthInterface,
  ctx,
  requireSession,
  route,
  session,
  use,
  type AuthConfig,
  type ServerSide,
} from "rossa";
import { makeClient, type TestClient } from "../helpers/client";
import { startServer, type TestServer } from "../helpers/server";

const COOKIE_NAME = "sid_audit";

interface Entry {
  data: Record<string, unknown>;
  expiration: number;
}

class MapSessionAuth extends SessionAuthInterface {
  readonly entries = new Map<string, Entry>();

  constructor(config: AuthConfig) {
    super({ COOKIE_SECURE: false, ...config }, "p6-cookie-audit-salt");
  }

  async fetchData(sid: string): Promise<{ data: Record<string, unknown>; expiration: Date } | undefined> {
    const entry = this.entries.get(sid);
    return entry ? { data: { ...entry.data }, expiration: new Date(entry.expiration) } : undefined;
  }

  async saveSession(current: ServerSide, headers: Headers): Promise<void> {
    this.entries.set(current.sid, {
      data: { ...current.data },
      expiration: Date.now() + this.config.SESSION_LIFETIME * 86_400_000,
    });
    this.setCookie(current, headers);
  }

  async deleteSession(current: ServerSide, headers: Headers): Promise<void> {
    this.entries.delete(current.sid);
    this.removeCookie(current, headers);
  }
}

const auth = new MapSessionAuth({
  COOKIE_NAME,
  COOKIE_PATH: "/",
  COOKIE_HTTPONLY: true,
  COOKIE_SECURE: true,
  COOKIE_SAMESITE: "Strict",
  COOKIE_LIFETIME: 2,
  SESSION_LIFETIME: 2,
});

@route("/login")
class LoginRoute extends Methods {
  @use(session(auth))
  async post(c: ctx): Promise<Response> {
    const current = c.session as ServerSide & Record<string, unknown>;
    for (const key of Object.keys(current.data)) delete current[key];
    await current.rotate();
    current.userId = 42;
    current.role = "admin";
    return c.res.json({ ok: true });
  }
}

@route("/logout")
class LogoutRoute extends Methods {
  @use(session(auth))
  post(c: ctx): Response {
    const current = c.session as ServerSide & Record<string, unknown>;
    for (const key of Object.keys(current.data)) delete current[key];
    return c.res.json({ ok: true });
  }
}

@route("/prefs")
class PrefsRoute extends Methods {
  @use(session(auth))
  post(c: ctx): Response {
    const current = c.session as ServerSide & Record<string, unknown>;
    current.theme = "dark";
    return c.res.json({ ok: true });
  }
}

@route("/me")
class MeRoute extends Methods {
  @use(session(auth), requireSession())
  get(c: ctx): Response {
    const current = c.session as ServerSide;
    return c.res.json({ ok: true, userId: (current.data as Record<string, unknown>).userId });
  }
}

let server: TestServer;
let client: TestClient;

beforeAll(async () => {
  await auth.init();
  const app = new Rossa({ clientPath: "./client", dirPath: "./src" });
  app.register(LoginRoute, LogoutRoute, PrefsRoute, MeRoute);
  server = await startServer(app);
  client = makeClient(server.url);
});

afterAll(async () => {
  await server.close();
});

function cookiePair(raw: string): { name: string; value: string } {
  const pair = (raw.split(";")[0] ?? "").trim();
  const eq = pair.indexOf("=");
  return { name: pair.slice(0, eq), value: pair.slice(eq + 1) };
}

function expectFlags(raw: string, context: string): void {
  expect(raw.startsWith(`${COOKIE_NAME}=`), `${context}: predictable name`).toBe(true);
  expect(raw, `${context}: HttpOnly`).toContain("; HttpOnly");
  expect(raw, `${context}: Secure`).toContain("; Secure");
  expect(raw, `${context}: SameSite=Strict`).toContain("; SameSite=Strict");
  expect(raw, `${context}: Path=/`).toContain("; Path=/");
}

async function captureLogs<T>(run: () => Promise<T>): Promise<{ value: T; lines: string[] }> {
  const lines: string[] = [];
  const original = {
    log: console.log,
    info: console.info,
    warn: console.warn,
    error: console.error,
    debug: console.debug,
  };
  const record = (...args: unknown[]) => {
    lines.push(args.map((arg) => (typeof arg === "string" ? arg : String(arg))).join(" "));
  };
  console.log = record;
  console.info = record;
  console.warn = record;
  console.error = record;
  console.debug = record;
  try {
    return { value: await run(), lines };
  } finally {
    console.log = original.log;
    console.info = original.info;
    console.warn = original.warn;
    console.error = original.error;
    console.debug = original.debug;
  }
}

describe("Set-Cookie flags", () => {
  test("login emits the configured session cookie with every flag", async () => {
    const res = await client.post("/login", {});
    expect(res.status).toBe(200);
    expect(res.setCookies.length).toBe(1);

    const [raw] = res.setCookies;
    expectFlags(raw!, "login");
    expect(raw).toContain("Expires=");
    expect(raw).not.toContain("Max-Age=");

    const { name, value } = cookiePair(raw!);
    expect(name).toBe(COOKIE_NAME);
    // Signed sid: `<sid>.<hmac>`.
    expect(value).toContain(".");

    const body = await res.text();
    expect(body).not.toContain(value);
    expect(body).not.toContain(COOKIE_NAME);

    const me = await client.get("/me");
    expect(me.status).toBe(200);
    expect(await me.json()).toEqual({ ok: true, userId: 42 });
  });

  test("anonymous session writes use the same cookie contract", async () => {
    const fresh = makeClient(server.url);
    const res = await fresh.post("/prefs", {});
    expect(res.status).toBe(200);
    expect(res.setCookies.length).toBe(1);
    expectFlags(res.setCookies[0]!, "prefs");
  });

  test("logout expires the same cookie name with the same flags", async () => {
    const res = await client.post("/logout", {});
    expect(res.status).toBe(200);
    expect(res.setCookies.length).toBe(1);

    const [raw] = res.setCookies;
    expectFlags(raw!, "logout");
    expect(raw).toContain("Max-Age=0");
    expect(cookiePair(raw!).name).toBe(COOKIE_NAME);
    expect(client.cookies.has(COOKIE_NAME)).toBe(false);

    const me = await client.get("/me");
    expect(me.status).toBe(401);
  });
});

describe("value leakage", () => {
  test("no cookie value reaches response bodies or console output", async () => {
    const fresh = makeClient(server.url);
    const { value, lines } = await captureLogs(async () => {
      const login = await fresh.post("/login", {});
      const loginRaw = login.setCookies[0]!;
      const loginBody = await login.text();

      const logout = await fresh.post("/logout", {});
      const logoutRaw = logout.setCookies[0]!;
      const logoutBody = await logout.text();

      return { loginRaw, loginBody, logoutRaw, logoutBody };
    });

    const loginValue = cookiePair(value.loginRaw).value;
    const logoutValue = cookiePair(value.logoutRaw).value;
    expect(loginValue.length).toBeGreaterThan(10);

    for (const body of [value.loginBody, value.logoutBody]) {
      expect(body).not.toContain(loginValue);
      expect(body).not.toContain(logoutValue);
      expect(body).not.toContain(COOKIE_NAME);
    }
    for (const line of lines) {
      expect(line).not.toContain(loginValue);
      expect(line).not.toContain(logoutValue);
    }
  });

  test("cookie values stay under MAX_COOKIE_SIZE", async () => {
    expect(auth.config.MAX_COOKIE_SIZE).toBeGreaterThan(100);
    const fresh = makeClient(server.url);
    const res = await fresh.post("/login", {});
    const raw = res.setCookies[0]!;
    expect(Buffer.byteLength(raw, "utf8")).toBeLessThanOrEqual(auth.config.MAX_COOKIE_SIZE);
  });
});
