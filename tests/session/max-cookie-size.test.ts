/**
 * P3 — MAX_COOKIE_SIZE overflow.
 *
 * Fixed in rossa@0.1.2 (B8): the session guard serializes the outgoing cookie
 * **before** calling `saveSession`. On overflow it answers a JSON 500
 * (`Internal Server Error`) with no `Set-Cookie`, and no row is persisted, so
 * no orphan session row is left behind. `buildCookieString` itself still
 * throws with the size details.
 */

import { afterAll, beforeAll, describe, expect, spyOn, test } from "bun:test";
import { makeClient } from "../helpers/client";
import { sqliteFile, sweepTmp, type TempSqliteFile } from "../helpers/db";
import { startServer, type TestServer } from "../helpers/server";
import { makeSessionApp, type SessionApp } from "../fixtures/session-sqlite";

let file: TempSqliteFile;
let fixture: SessionApp;
let server: TestServer;

const MAX_COOKIE_SIZE = 80;

beforeAll(async () => {
  file = sqliteFile("max-cookie-size");
  fixture = makeSessionApp(file.path, { MAX_COOKIE_SIZE });
  await fixture.init();
  server = await startServer(fixture.app);
});

afterAll(async () => {
  await server.close();
  await fixture.close();
  await file.dispose();
  await sweepTmp();
});

describe("MAX_COOKIE_SIZE", () => {
  test("overflow throws in buildCookieString with size details", async () => {
    const session = fixture.auth.new({ userId: 1 });
    let thrown: unknown;
    try {
      fixture.auth.buildCookieString(session as never);
    } catch (error) {
      thrown = error;
    }
    expect(thrown).toBeInstanceOf(Error);
    const message = (thrown as Error).message;
    expect(message).toContain("Cookie exceeds maximum allowed size");
    expect(message).toContain(`Max allowed: ${MAX_COOKIE_SIZE} bytes`);
  });

  test("login whose cookie overflows answers a JSON 500 without persisting a row", async () => {
    const client = makeClient(server.url);
    const before = await fixture.auth.countRows();
    const error = spyOn(console, "error").mockImplementation(() => {});

    try {
      const res = await client.post("/login", { userId: 12 });
      expect(res.status).toBe(500);
      expect(res.headers.get("content-type")).toBe("application/json; charset=utf-8");
      expect(await res.json()).toEqual({
        success: false,
        error: "Internal Server Error",
      });
      expect(res.setCookies).toEqual([]);
      expect(client.cookies.has("session")).toBe(false);

      // B8 regression: the row is rejected before `saveSession` runs.
      expect(await fixture.auth.countRows()).toBe(before);
      // The refusal is diagnosed, not silent.
      expect(error).toHaveBeenCalled();
      expect(String(error.mock.calls[0]?.[0] ?? "")).toContain(
        "cookie cannot be serialized",
      );
    } finally {
      error.mockRestore();
    }

    // The server keeps serving after the failed save.
    const debug = await client.get("/debug");
    expect(debug.status).toBe(200);
    const state = (await debug.json()) as { isNew: boolean; length: number };
    expect(state.isNew).toBe(true);
    expect(state.length).toBe(0);
  });

  test("a size large enough for the cookie succeeds", async () => {
    const generousFile = sqliteFile("max-cookie-size-ok");
    const generous = makeSessionApp(generousFile.path, { MAX_COOKIE_SIZE: 4093 });
    await generous.init();
    const generousServer = await startServer(generous.app);
    try {
      const client = makeClient(generousServer.url);
      const res = await client.post("/login", { userId: 12 });
      expect(res.status).toBe(200);
      expect(res.setCookies.length).toBe(1);
    } finally {
      await generousServer.close();
      await generous.close();
      await generousFile.dispose();
    }
  });
});
