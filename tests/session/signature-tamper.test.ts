/**
 * P3 — Signed-cookie tampering.
 *
 * The cookie value is `payload.signature` (HMAC-SHA256). A tampered signature,
 * a tampered payload, or a value without a signature separator must all be
 * treated as an anonymous request, never as an authenticated session.
 */

import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { makeClient, type TestClient } from "../helpers/client";
import { sqliteFile, sweepTmp, type TempSqliteFile } from "../helpers/db";
import { startServer, type TestServer } from "../helpers/server";
import { makeSessionApp, type SessionApp } from "../fixtures/session-sqlite";

let file: TempSqliteFile;
let fixture: SessionApp;
let server: TestServer;
let client: TestClient;
let sid: string;
let cookie: string;

function flipLastChar(value: string): string {
  const last = value.at(-1)!;
  return value.slice(0, -1) + (last === "A" ? "B" : "A");
}

beforeAll(async () => {
  file = sqliteFile("signature-tamper");
  fixture = makeSessionApp(file.path);
  await fixture.init();
  server = await startServer(fixture.app);

  client = makeClient(server.url);
  const login = await client.post("/login", { userId: 23 });
  const body = (await login.json()) as { sid: string };
  sid = body.sid;
  cookie = client.cookies.get("session")!;
  expect(cookie).toBe(sid);
  expect(cookie).toContain(".");
});

afterAll(async () => {
  await server.close();
  await fixture.close();
  await file.dispose();
  await sweepTmp();
});

function withCookie(value: string) {
  return { headers: { cookie: `session=${value}` } };
}

describe("signed session cookie tampering", () => {
  test("valid cookie authenticates (control)", async () => {
    const res = await client.get("/me");
    expect(res.status).toBe(200);
    const body = (await res.json()) as { sid: string; data: { userId: number } };
    expect(body.sid).toBe(sid);
    expect(body.data.userId).toBe(23);
  });

  test("tampered signature is treated as anonymous", async () => {
    const tampered = flipLastChar(cookie);
    expect(tampered).not.toBe(cookie);

    const res = await client.get("/me", withCookie(tampered));
    expect(res.status).toBe(401);
    const body = (await res.json()) as { success: boolean; error: string };
    expect(body.success).toBe(false);
    expect(body.error).toBe("Authentication required");

    // Cleanup for an invalid signature: an invalid cookie cannot be trusted as
    // a sid, so the guard's post-handler deleteSession emits `Max-Age=0` for a
    // session object that got a freshly generated sid.
    const removal = res.setCookies.find((raw) => raw.includes("Max-Age=0"));
    expect(removal).toBeDefined();
    expect(removal!.split(";")[0]).not.toBe(`session=${tampered}`);

    // Session guard surfaces the request as a fresh anonymous session.
    const debug = await client.get("/debug", withCookie(tampered));
    const state = (await debug.json()) as {
      sid: string;
      isNew: boolean;
      isFound: boolean;
      data: Record<string, unknown>;
    };
    expect(state.isNew).toBe(true);
    expect(state.isFound).toBe(false);
    expect(state.data).toEqual({});
  });

  test("tampered payload with the original signature is rejected", async () => {
    const [payload, signature] = cookie.split(".");
    const mutatedPayload = `${payload!.slice(0, -1)}${payload!.endsWith("A") ? "B" : "A"}`;
    const res = await client.get("/me", withCookie(`${mutatedPayload}.${signature}`));
    expect(res.status).toBe(401);
  });

  test("garbage value with no signature separator is rejected", async () => {
    const res = await client.get("/me", withCookie("not-a-signed-session-id"));
    expect(res.status).toBe(401);
  });

  test("garbage signed payload with an invalid signature is rejected", async () => {
    const res = await client.get("/me", withCookie("garbage.signature"));
    expect(res.status).toBe(401);
  });

  test("tampered requests never mutate the stored session", async () => {
    const row = await fixture.auth.row(sid);
    expect(row).not.toBeNull();
    expect(row!.parsed).toEqual({ userId: 23, role: "user", loggedIn: true });
    expect(await fixture.auth.countRows()).toBe(1);
  });
});
