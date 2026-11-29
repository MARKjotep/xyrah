/**
 * P3 — `requireSession` (+ `SessionValidator`).
 *
 * A session counts as authenticated only when the cookie signature is valid,
 * the row still exists, it has not expired, and it is not a freshly created
 * anonymous session. `requireSession` composes after `session(auth)` and reads
 * `ctx.session`; it never loads the cookie itself.
 *
 * Async validators are awaited by the guard.
 */

import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { makeClient, type TestClient } from "../helpers/client";
import { sqliteFile, sweepTmp, type TempSqliteFile } from "../helpers/db";
import { startServer, type TestServer } from "../helpers/server";
import { makeSessionApp, type SessionApp } from "../fixtures/session-sqlite";

interface Booted {
  file: TempSqliteFile;
  fixture: SessionApp;
  server: TestServer;
}

const booted: Booted[] = [];

async function boot(
  label: string,
  guardOptions: Parameters<typeof makeSessionApp>[2],
): Promise<Booted> {
  const file = sqliteFile(label);
  const fixture = makeSessionApp(file.path, {}, guardOptions);
  await fixture.init();
  const server = await startServer(fixture.app);
  const entry = { file, fixture, server };
  booted.push(entry);
  return entry;
}

let main: Booted;
let validated: Booted;
let asyncValidated: Booted;

beforeAll(async () => {
  main = await boot("require-session", {});
  validated = await boot("require-session-validator", {
    validator: (session) => session.data.userId === 42,
  });
  asyncValidated = await boot("require-session-async-validator", {
    validator: async (session) => {
      await Bun.sleep(1);
      return session.data.loggedIn === true;
    },
  });
});

afterAll(async () => {
  for (const entry of booted) {
    await entry.server.close();
    await entry.fixture.close();
    await entry.file.dispose();
  }
  await sweepTmp();
});

async function login(server: TestServer, userId: number): Promise<{ client: TestClient; sid: string }> {
  const client = makeClient(server.url);
  const res = await client.post("/login", { userId });
  expect(res.status).toBe(200);
  const { sid } = (await res.json()) as { sid: string };
  return { client, sid };
}

describe("requireSession", () => {
  test("anonymous request is rejected with the 401 shape", async () => {
    const client = makeClient(main.server.url);
    const res = await client.get("/me");
    expect(res.status).toBe(401);
    const body = (await res.json()) as { success: boolean; error: string };
    expect(body).toEqual({ success: false, error: "Authentication required" });
    expect(res.setCookies).toEqual([]);
  });

  test("signature-valid cookie whose row was deleted is rejected", async () => {
    const { client, sid } = await login(main.server, 17);
    expect(await main.fixture.auth.row(sid)).not.toBeNull();

    // Row deleted out-of-band; the cookie signature is still perfectly valid.
    await main.fixture.auth.deleteRow(sid);

    const res = await client.get("/me");
    expect(res.status).toBe(401);

    const debug = await client.get("/debug");
    const state = (await debug.json()) as { isNew: boolean; isFound: boolean; data: Record<string, unknown> };
    expect(state.isNew).toBe(true);
    expect(state.isFound).toBe(false);
    expect(state.data).toEqual({});
  });

  test("valid session reaches the handler with ctx.session data", async () => {
    const { client, sid } = await login(main.server, 17);
    const res = await client.get("/me");
    expect(res.status).toBe(200);
    const body = (await res.json()) as { sid: string; data: Record<string, unknown> };
    expect(body.sid).toBe(sid);
    expect(body.data).toEqual({ userId: 17, role: "user", loggedIn: true });
  });

  test("a validator returning false rejects an authenticated session", async () => {
    const { client } = await login(validated.server, 7);
    const res = await client.get("/me");
    expect(res.status).toBe(401);
    expect(await res.json()).toEqual({ success: false, error: "Authentication required" });
  });

  test("a validator returning true accepts the session", async () => {
    const { client, sid } = await login(validated.server, 42);
    const res = await client.get("/me");
    expect(res.status).toBe(200);
    const body = (await res.json()) as { sid: string };
    expect(body.sid).toBe(sid);
  });

  test("async validators are awaited", async () => {
    const { client } = await login(asyncValidated.server, 1);
    const ok = await client.get("/me");
    expect(ok.status).toBe(200);

    // Remove the identity data while keeping a valid, non-expired session row.
    const session = (await asyncValidated.fixture.auth.rows())[0]!;
    await asyncValidated.fixture.auth.repo.update(
      { sid: session.sid },
      { data: JSON.stringify({ userId: 1, loggedIn: false }) },
    );
    const rejected = await client.get("/me");
    expect(rejected.status).toBe(401);
  });

  test("the always-false validator route rejects even a valid session", async () => {
    const { client } = await login(main.server, 3);
    const res = await client.get("/me-validator");
    expect(res.status).toBe(401);
  });
});
