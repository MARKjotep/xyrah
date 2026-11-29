/**
 * P3 — Session fixation.
 *
 * The login route rotates the session id: the pre-login sid (which may carry
 * anonymous data) is deleted, a brand-new signed sid is minted, and only that
 * sid is persisted. A captured pre-login cookie can no longer authenticate.
 */

import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { makeClient } from "../helpers/client";
import { sqliteFile, sweepTmp, type TempSqliteFile } from "../helpers/db";
import { startServer, type TestServer } from "../helpers/server";
import { makeSessionApp, type SessionApp } from "../fixtures/session-sqlite";

let file: TempSqliteFile;
let fixture: SessionApp;
let server: TestServer;

beforeAll(async () => {
  file = sqliteFile("fixation");
  fixture = makeSessionApp(file.path);
  await fixture.init();
  server = await startServer(fixture.app);
});

afterAll(async () => {
  await server.close();
  await fixture.close();
  await file.dispose();
  await sweepTmp();
});

describe("session fixation", () => {
  test("sid rotates on login and the old sid row no longer resolves", async () => {
    const client = makeClient(server.url);

    // Anonymous, writable session with data → a real pre-login row.
    const prefs = await client.post("/prefs", { theme: "dark" });
    expect(prefs.status).toBe(200);
    const pre = (await prefs.json()) as { sid: string };
    expect(await fixture.auth.row(pre.sid)).not.toBeNull();

    const login = await client.post("/login", { userId: 77 });
    expect(login.status).toBe(200);
    const post = (await login.json()) as { sid: string; rotated: boolean };
    expect(post.rotated).toBe(true);
    expect(post.sid).not.toBe(pre.sid);
    expect(client.cookies.get("session")).toBe(post.sid);

    // Old row deleted; old cookie value is now anonymous. The replay uses its
    // own client because the guard's cleanup (correctly) sends `Max-Age=0` for
    // that cookie name, which would evict it from a shared jar.
    expect(await fixture.auth.row(pre.sid)).toBeNull();

    const staleClient = makeClient(server.url);
    const oldCookie = await staleClient.get("/me", {
      headers: { cookie: `session=${pre.sid}` },
    });
    expect(oldCookie.status).toBe(401);
    expect(oldCookie.setCookies.some((raw) => raw.includes("Max-Age=0"))).toBe(true);

    // The new cookie authenticates with the new identity only.
    const me = await client.get("/me");
    expect(me.status).toBe(200);
    const body = (await me.json()) as { sid: string; data: Record<string, unknown> };
    expect(body.sid).toBe(post.sid);
    expect(body.data).toEqual({ userId: 77, role: "user", loggedIn: true });
    // The anonymous pre-login data did not leak into the new session.
    expect(body.data.theme).toBeUndefined();
  });

  test("two logins never reuse an existing sid", async () => {
    const client = makeClient(server.url);
    const first = (await (await client.post("/login", { userId: 1 })).json()) as { sid: string };
    const second = (await (await client.post("/login", { userId: 2 })).json()) as { sid: string };
    expect(second.sid).not.toBe(first.sid);
    expect(await fixture.auth.row(first.sid)).toBeNull();
    expect((await fixture.auth.row(second.sid))!.parsed.userId).toBe(2);
  });
});
