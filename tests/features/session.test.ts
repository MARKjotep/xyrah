/**
 * Features 9–12 — session mounts/rotation, millisecond lifetimes,
 * cookie-before-persist, and typed `SessionContext`.
 *
 * Every SQLite store gets a fresh `sqliteFile()` and is closed before the file
 * is disposed. No timers or sleeps: expiry is asserted through arithmetic and
 * a forged expiration field where needed.
 */

import { afterEach, describe, expect, test } from "bun:test";
import { sqliteFile, type TempSqliteFile } from "../helpers/db";
import { makeClient } from "../helpers/client";
import { startServer, type TestServer } from "../helpers/server";
import {
  makeSessionFeatureApp,
  type SessionFeatureApp,
} from "./ossa-fixture";
import { SqliteSessionAuth } from "./stores";
import type { AuthConfig } from "rossa";

interface RunningSessionApp {
  server: TestServer;
  feature: SessionFeatureApp;
  client: ReturnType<typeof makeClient>;
  file: TempSqliteFile;
}

let running: RunningSessionApp | undefined;

afterEach(async () => {
  if (!running) return;
  const { server, feature, file } = running;
  running = undefined;
  await server.close();
  await feature.close();
  await file.dispose();
});

async function startSessionApp(config: AuthConfig = {}): Promise<RunningSessionApp> {
  const file = sqliteFile("session-feature");
  const feature = makeSessionFeatureApp(file.path, { config });
  await feature.init();
  const server = await startServer(feature.app);
  const client = makeClient(server.url);
  running = { server, feature, client, file };
  return running;
}

interface SessionEnvelope {
  sid: string;
  data: Record<string, unknown>;
}

interface RotateEnvelope extends SessionEnvelope {
  previousSid: string;
}

function sessionCookie(client: ReturnType<typeof makeClient>): string {
  const value = client.cookies.get("session");
  if (!value) throw new Error("Expected the client cookie jar to hold a session cookie.");
  return `session=${value}`;
}

describe("session({ auth, readonly }) + rotate", () => {
  test("a readonly mount discards writes without a subclass", async () => {
    const { client, feature } = await startSessionApp();

    const created = await client.get("/session/create");
    expect(created.status).toBe(200);
    const createdBody = (await created.json()) as SessionEnvelope;
    expect(createdBody.data).toMatchObject({ email: "ada@example.test", userId: 7 });

    const readonly = await client.get("/session/readonly");
    expect(readonly.status).toBe(200);
    const readonlyBody = (await readonly.json()) as {
      isReadOnly: boolean;
      before: Record<string, unknown>;
      after: Record<string, unknown>;
    };
    expect(readonlyBody.isReadOnly).toBe(true);
    expect(readonlyBody.before).toMatchObject({ email: "ada@example.test" });
    // Read-only writes are discarded: the proxy still reports the original data.
    expect(readonlyBody.after).toEqual(readonlyBody.before);
    expect(readonlyBody.after.touched).toBeUndefined();
    // Readonly mounts skip persistence entirely, including the cookie.
    expect(readonly.setCookies).toEqual([]);

    const stored = await feature.auth.rawRow(createdBody.sid);
    expect(stored).not.toBeNull();
    expect(JSON.parse(stored!.data)).toMatchObject({
      email: "ada@example.test",
      userId: 7,
    });
    expect(JSON.parse(stored!.data).touched).toBeUndefined();

    const read = await client.get("/session/read");
    expect(read.status).toBe(200);
    expect(((await read.json()) as SessionEnvelope).data).toMatchObject({
      email: "ada@example.test",
      userId: 7,
    });
  });

  test("rotate() deletes the old sid and saves the new session", async () => {
    const { client, feature } = await startSessionApp();

    const created = await client.get("/session/create");
    const before = (await created.json()) as SessionEnvelope;
    const oldCookie = sessionCookie(client);

    const rotated = await client.post("/session/rotate");
    expect(rotated.status).toBe(200);
    const rotatedBody = (await rotated.json()) as RotateEnvelope;

    expect(rotatedBody.previousSid).toBe(before.sid);
    expect(rotatedBody.sid).not.toBe(before.sid);
    expect(rotatedBody.data).toMatchObject({ userId: 7, role: "admin" });
    expect(rotated.setCookies.length).toBe(1);
    expect(rotated.setCookies[0]).toContain(`session=${rotatedBody.sid}`);

    // Old sid is unusable; the new row is the only session row.
    expect(await feature.auth.rawRow(before.sid)).toBeNull();
    const newRow = await feature.auth.rawRow(rotatedBody.sid);
    expect(newRow).not.toBeNull();
    expect(JSON.parse(newRow!.data)).toMatchObject({ role: "admin" });
    expect(await feature.auth.countRows()).toBe(1);

    // Read with the replacement cookie before probing the old one: a request
    // carrying the deleted sid makes the guard clear the client cookie jar.
    const newCookieRead = await client.get("/session/read");
    expect(newCookieRead.status).toBe(200);
    expect(((await newCookieRead.json()) as SessionEnvelope).sid).toBe(rotatedBody.sid);

    const oldCookieRead = await client.get("/session/read", {
      headers: { cookie: oldCookie },
    });
    expect(oldCookieRead.status).toBe(401);
  });
});

describe("millisecond-precision session lifetimes", () => {
  test("fractional-day lifetimes produce future dates and agree across helpers", async () => {
    const file = sqliteFile("session-lifetime");
    const auth = new SqliteSessionAuth(file.path, {
      SESSION_LIFETIME: 1.5 / 86_400,
      COOKIE_LIFETIME: 1.5 / 86_400,
    });

    try {
      const session = auth.new({});
      const before = Date.now();
      const sessionExpiration = auth.getSessionExpirationDate;
      const cookieExpiration = auth.getCookieExpirationDate;
      const after = Date.now();

      // 1.5 seconds, not "now" and not a whole-day truncation.
      expect(sessionExpiration.getTime() - before).toBeGreaterThanOrEqual(1_500);
      expect(sessionExpiration.getTime() - after).toBeLessThanOrEqual(1_500);
      expect(cookieExpiration.getTime() - before).toBeGreaterThanOrEqual(1_500);
      expect(cookieExpiration.getTime() - after).toBeLessThanOrEqual(1_500);

      expect(auth.isNotExpired(sessionExpiration)).toBe(true);
      expect(auth.isNotExpired(new Date(Date.now() - 1))).toBe(false);

      const cookie = auth.buildCookieString(session);
      const match = /Expires=([^;]+)/.exec(cookie);
      expect(match).not.toBeNull();
      const expiresAt = Date.parse(match![1]!);
      expect(Number.isFinite(expiresAt)).toBe(true);
      // HTTP dates have second granularity; 1.5 s is still in the future.
      expect(expiresAt - Date.now()).toBeGreaterThan(0);
      expect(expiresAt - Date.now()).toBeLessThanOrEqual(2_000);
    } finally {
      await auth.close();
      await file.dispose();
    }
  });

  test("whole-day lifetimes keep their current values", async () => {
    const file = sqliteFile("session-lifetime-days");
    const auth = new SqliteSessionAuth(file.path, {
      SESSION_LIFETIME: 2,
      COOKIE_LIFETIME: 3,
    });

    try {
      const before = Date.now();
      const sessionExpiration = auth.getSessionExpirationDate.getTime();
      const cookieExpiration = auth.getCookieExpirationDate.getTime();
      const after = Date.now();

      expect(sessionExpiration - before).toBeGreaterThanOrEqual(2 * 86_400_000);
      expect(sessionExpiration - after).toBeLessThanOrEqual(2 * 86_400_000);
      expect(cookieExpiration - before).toBeGreaterThanOrEqual(3 * 86_400_000);
      expect(cookieExpiration - after).toBeLessThanOrEqual(3 * 86_400_000);
    } finally {
      await auth.close();
      await file.dispose();
    }
  });
});

describe("serialize the session cookie before persisting", () => {
  test("a MAX_COOKIE_SIZE overflow leaves no row and returns a normal 500", async () => {
    const { client, feature } = await startSessionApp({ MAX_COOKIE_SIZE: 40 });

    const res = await client.get("/session/create");

    expect(res.status).toBe(500);
    expect(res.headers.get("content-type")).toContain("application/json");
    const text = await res.text();
    expect(text.length).toBeGreaterThan(0);
    expect(JSON.parse(text)).toEqual({
      success: false,
      error: "Internal Server Error",
    });
    expect(res.setCookies).toEqual([]);
    expect(await feature.auth.countRows()).toBe(0);
  });
});

describe("typed ctx.session generics", () => {
  test("session<AccountSession>() exposes typed data and still persists it", async () => {
    const { client } = await startSessionApp();

    const typed = await client.get("/session/typed");
    expect(typed.status).toBe(200);
    expect(await typed.json()).toEqual({
      email: "typed@example.test",
      role: "operator",
    });

    const untyped = await client.get("/session/untyped");
    expect(untyped.status).toBe(200);
    expect(((await untyped.json()) as { data: Record<string, unknown> }).data).toMatchObject({
      email: "typed@example.test",
      role: "operator",
    });
  });
});
