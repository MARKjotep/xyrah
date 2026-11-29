/**
 * P3 — Read-only sessions.
 *
 * rossa@0.1.2 supports a native read-only mount:
 * `session({ auth, readonly: true })` calls `loadHeader(req, true)` and skips
 * persistence without needing a store subclass. The resulting session reports
 * `isReadOnly: true`, discards writes with `console.warn("session: readonly")`,
 * and the guard skips `saveSession`/`deleteSession` entirely — asserted against
 * the SQLite row.
 */

import { afterAll, beforeAll, describe, expect, spyOn, test } from "bun:test";
import { makeClient, type TestClient } from "../helpers/client";
import { sqliteFile, sweepTmp, type TempSqliteFile } from "../helpers/db";
import { startServer, type TestServer } from "../helpers/server";
import { makeSessionApp, type SessionApp } from "../fixtures/session-sqlite";

let file: TempSqliteFile;
let fixture: SessionApp;
let server: TestServer;

beforeAll(async () => {
  file = sqliteFile("readonly");
  fixture = makeSessionApp(file.path, {}, { readonly: true });
  await fixture.init();
  server = await startServer(fixture.app);
});

afterAll(async () => {
  await server.close();
  await fixture.close();
  await file.dispose();
  await sweepTmp();
});

async function login(userId = 5): Promise<{ client: TestClient; sid: string }> {
  const client = makeClient(server.url);
  const res = await client.post("/login", { userId });
  expect(res.status).toBe(200);
  const { sid } = (await res.json()) as { sid: string };
  return { client, sid };
}

describe("readonly sessions", () => {
  test("mount is wired with a read-only store", () => {
    expect(fixture.readonlyAuth).toBeInstanceOf(fixture.auth.constructor);
    expect(fixture.readonlyAuth!.config.COOKIE_NAME).toBe(fixture.auth.config.COOKIE_NAME);
  });

  test("mutations on a readonly session are discarded and never persisted", async () => {
    const { client, sid } = await login(5);
    const before = await fixture.auth.row(sid);
    expect(before).not.toBeNull();

    const warn = spyOn(console, "warn").mockImplementation(() => {});
    try {
      const res = await client.get("/readonly/touch");
      expect(res.status).toBe(200);
      expect(res.setCookies).toEqual([]);

      const body = (await res.json()) as {
        isReadOnly: boolean;
        before: Record<string, unknown>;
        after: Record<string, unknown>;
        sid: string;
      };
      expect(body.isReadOnly).toBe(true);
      expect(body.sid).toBe(sid);
      expect(body.after).toEqual(body.before);
      expect(body.after.touched).toBeUndefined();
      expect(body.after.counter).toBeUndefined();
      expect(warn).toHaveBeenCalled();
      expect(String(warn.mock.calls[0]?.[0])).toContain("readonly");
    } finally {
      warn.mockRestore();
    }

    const after = await fixture.auth.row(sid);
    expect(after).not.toBeNull();
    expect(after!.parsed).toEqual({ userId: 5, role: "user", loggedIn: true });
    // No saveSession ran, so even the expiration is untouched.
    expect(after!.expiration).toBe(before!.expiration);
    expect(after!.data).toBe(before!.data);
  });

  test("the same session stays writable through the writable guard (control)", async () => {
    const { client, sid } = await login(6);
    const res = await client.get("/mutate?key=theme&value=writable");
    expect(res.status).toBe(200);
    // A writable save always re-issues the cookie.
    expect(res.setCookies.length).toBe(1);

    const row = await fixture.auth.row(sid);
    expect(row!.parsed.theme).toBe("writable");
  });

  test("readonly guard still rejects anonymous requests via requireSession", async () => {
    const anonymous = makeClient(server.url);
    const res = await anonymous.get("/readonly/touch");
    expect(res.status).toBe(401);
  });
});
