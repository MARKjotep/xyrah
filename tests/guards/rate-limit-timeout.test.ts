/**
 * P2 inventory: `rateLimit` and `timeout`.
 *
 * Determinism: the rate-limit window is 1500 ms and the reset path waits
 * 1600 ms. There are no sub-second timing assertions.
 *
 * Observed: rate-limit keys are `rate_<ip>_<METHOD>_<path>` and are stored in a
 * module-level map (not per Rossa instance); the fixture uses a unique path.
 * `timeout` returns 408 with the standard error JSON, and the server keeps
 * serving afterwards.
 */

import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { apiApp } from "../fixtures/api-app";
import { makeClient, type TestClient } from "../helpers/client";
import { startServer, type TestServer } from "../helpers/server";

let server: TestServer;
let client: TestClient;

beforeAll(async () => {
  server = await startServer(apiApp());
  client = makeClient(server.url);
});

afterAll(async () => {
  await server.close();
});

describe("rateLimit", () => {
  test("allows the burst, rejects over the limit, then resets", async () => {
    const first = await client.get("/guard/rate-limit");
    expect(first.status).toBe(200);
    expect(first.headers.get("x-ratelimit-limit")).toBe("2");
    expect(first.headers.get("x-ratelimit-remaining")).toBe("1");

    const second = await client.get("/guard/rate-limit");
    expect(second.status).toBe(200);
    expect(second.headers.get("x-ratelimit-remaining")).toBe("0");

    const third = await client.get("/guard/rate-limit");
    expect(third.status).toBe(429);
    expect(third.headers.get("x-ratelimit-limit")).toBe("2");
    expect(third.headers.get("x-ratelimit-remaining")).toBe("0");
    expect(third.headers.get("retry-after")).not.toBeNull();
    expect(await third.json()).toEqual({
      success: false,
      error: "Too Many Requests",
    });

    await Bun.sleep(1600);

    const afterReset = await client.get("/guard/rate-limit");
    expect(afterReset.status).toBe(200);
    expect(afterReset.headers.get("x-ratelimit-remaining")).toBe("1");
  });
});

describe("timeout", () => {
  test("a slow handler is aborted with 408", async () => {
    const res = await client.get("/guard/timeout/slow");
    expect(res.status).toBe(408);
    expect(await res.json()).toEqual({ success: false, error: "Request Timeout" });
  });

  test("a fast handler passes and the server still serves after a 408", async () => {
    const fast = await client.get("/guard/timeout/ok");
    expect(fast.status).toBe(200);
    expect(await fast.json()).toEqual({ ok: true, guard: "timeout", slow: false });

    const again = await client.get("/guard/timeout/ok");
    expect(again.status).toBe(200);
  });
});
