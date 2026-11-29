/**
 * P3 — Writes in one request persist after the handlers complete.
 *
 * The session guard loads `ctx.session` first and saves once, after every
 * downstream guard and the handler have run. Two mutation sites (a guard and a
 * handler) in the same request therefore land in one row write.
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
  file = sqliteFile("concurrent-write");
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

describe("writes in a single request", () => {
  test("a guard mutation and a handler mutation both persist", async () => {
    const client = makeClient(server.url);
    const login = await client.post("/login", { userId: 21 });
    const { sid } = (await login.json()) as { sid: string };

    const res = await client.get("/double-write");
    expect(res.status).toBe(200);
    const body = (await res.json()) as { data: Record<string, unknown> };
    expect(body.data).toMatchObject({ fromGuard: "guard", fromHandler: "handler" });

    const row = await fixture.auth.row(sid);
    expect(row).not.toBeNull();
    expect(row!.parsed).toMatchObject({
      userId: 21,
      role: "user",
      loggedIn: true,
      fromGuard: "guard",
      fromHandler: "handler",
    });
  });

  test("the row write is not visible inside the handler", async () => {
    const client = makeClient(server.url);
    const login = await client.post("/login", { userId: 22 });
    const { sid } = (await login.json()) as { sid: string };

    // Handler writes then reads the row itself: the write is not visible yet.
    const res = await client.get("/mutate?key=phase&value=after");
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      sid: string;
      rowInsideHandler: { parsed: Record<string, unknown> } | null;
      dataInsideHandler: Record<string, unknown>;
    };
    expect(body.dataInsideHandler.phase).toBe("after");
    expect(body.rowInsideHandler).not.toBeNull();
    expect(body.rowInsideHandler!.parsed.phase).toBeUndefined();

    // After the response completes, the guard has saved the mutation.
    const row = await fixture.auth.row(sid);
    expect(row!.parsed.phase).toBe("after");
  });

  test("mutating one request twice still yields one complete row", async () => {
    const client = makeClient(server.url);
    const login = await client.post("/login", { userId: 23 });
    const { sid } = (await login.json()) as { sid: string };

    const first = await client.get("/mutate?key=one&value=1");
    expect(first.status).toBe(200);
    const second = await client.get("/mutate?key=two&value=2");
    expect(second.status).toBe(200);

    const row = await fixture.auth.row(sid);
    expect(row!.parsed).toMatchObject({ userId: 23, one: "1", two: "2" });
    // Exactly one row for this sid — saves are updates, not duplicates.
    expect((await fixture.auth.rows()).filter((r) => r.sid === sid)).toHaveLength(1);
  });
});
