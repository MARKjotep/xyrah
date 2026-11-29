/**
 * P6 — Login rate-limit shape and credential-oracle check.
 *
 * Verified against rossa@0.1.2:
 * - `rateLimit({ max, windowMs })` keys on `rate_<ip>_<METHOD>_<pathname>` in a
 *   module-level map, so each login path below has an independent window.
 * - Rejections are 429 with `{ success: false, error: "Too Many Requests" }`,
 *   `X-RateLimit-*` headers, and `Retry-After`.
 * - Every request counts, including successful logins.
 * - The fixture deliberately returns one generic 401 for unknown users and
 *   wrong passwords; Rossa adds nothing that would distinguish them.
 */

import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { Methods, Rossa, ctx, rateLimit, route, use } from "rossa";
import { makeClient, type TestClient } from "../helpers/client";
import { startServer, type TestServer } from "../helpers/server";

const MAX = 3;
const WINDOW_MS = 2_000;
const RESET_WAIT_MS = 2_100;

@route("/login/:mode")
@use(rateLimit({ max: MAX, windowMs: WINDOW_MS }))
class LoginRoute extends Methods {
  async post(c: ctx): Promise<Response> {
    let body: { username?: unknown; password?: unknown } = {};
    try {
      body = (await c.req.json()) as typeof body;
    } catch {
      // Malformed bodies are treated as failed logins like any other.
    }

    const username = typeof body.username === "string" ? body.username : "";
    const password = typeof body.password === "string" ? body.password : "";

    if (username === "admin" && password === "correct-horse") {
      return c.res.json({ success: true, role: "admin" });
    }
    // Single generic failure: no user-existence signal.
    return c.res.status(401).json({ success: false, error: "Invalid credentials" });
  }
}

@route("/normal")
class NormalRoute extends Methods {
  get(c: ctx): Response {
    return c.res.json({ ok: true });
  }
}

let server: TestServer;
let client: TestClient;

beforeAll(async () => {
  const app = new Rossa({ clientPath: "./client", dirPath: "./src" });
  app.register(LoginRoute, NormalRoute);
  server = await startServer(app);
  client = makeClient(server.url);
});

afterAll(async () => {
  await server.close();
});

function login(mode: string, username: string, password: string) {
  return client.post(`/login/${mode}`, { username, password });
}

describe("credential oracle", () => {
  test("unknown user and wrong password produce byte-identical 401 responses", async () => {
    const unknown = await login("oracle", "ghost", "whatever");
    const wrong = await login("oracle", "admin", "wrong-password");

    expect(unknown.status).toBe(401);
    expect(wrong.status).toBe(401);

    const unknownBody = await unknown.text();
    const wrongBody = await wrong.text();
    expect(unknownBody).toBe(wrongBody);

    const lower = unknownBody.toLowerCase();
    for (const marker of ["not found", "does not exist", "unknown user", "no such", "incorrect password"]) {
      expect(lower).not.toContain(marker);
    }
  });
});

describe("burst limiting", () => {
  test("repeated failures exhaust the window and reset restores service", async () => {
    for (let attempt = 0; attempt < MAX; attempt += 1) {
      const res = await login("burst", "admin", "bad");
      expect(res.status).toBe(401);
      expect(res.headers.get("x-ratelimit-limit")).toBe(String(MAX));
    }

    const limited = await login("burst", "admin", "bad");
    expect(limited.status).toBe(429);
    expect(limited.headers.get("retry-after")).not.toBeNull();
    expect(await limited.json()).toEqual({
      success: false,
      error: "Too Many Requests",
    });

    // Still time-limited even with correct credentials.
    const stillLimited = await login("burst", "admin", "correct-horse");
    expect(stillLimited.status).toBe(429);

    await Bun.sleep(RESET_WAIT_MS);

    const reset = await login("burst", "admin", "correct-horse");
    expect(reset.status).toBe(200);
    expect(await reset.json()).toEqual({ success: true, role: "admin" });
  });
});

describe("successful logins count", () => {
  test("two failures plus one success fill the window; the next login is 429", async () => {
    expect((await login("success", "admin", "bad")).status).toBe(401);
    expect((await login("success", "admin", "bad")).status).toBe(401);

    const success = await login("success", "admin", "correct-horse");
    expect(success.status).toBe(200);

    const limited = await login("success", "admin", "correct-horse");
    expect(limited.status).toBe(429);

    await Bun.sleep(RESET_WAIT_MS);

    const afterReset = await login("success", "admin", "correct-horse");
    expect(afterReset.status).toBe(200);
  });
});

describe("resilience", () => {
  test("unrelated routes are unaffected by the login limiter", async () => {
    const res = await client.get("/normal");
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true });
  });
});
