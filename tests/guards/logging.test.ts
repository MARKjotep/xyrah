/**
 * P2 inventory: `logger` and `loggerFN`.
 *
 * Both are observation-only guards (no reject path). Output is captured with a
 * `console.log` spy:
 * - `logger(label)` logs `"<METHOD> <path> @ <timestamp> | <label>"`.
 * - `loggerFN(formatter)` calls the formatter with exactly
 *   `{ ctx, res, timestamp, method, url }` and logs the return value only when
 *   truthy.
 */

import { afterAll, afterEach, beforeAll, describe, expect, spyOn, test } from "bun:test";
import { apiApp } from "../fixtures/api-app";
import { makeClient, type TestClient } from "../helpers/client";
import { startServer, type TestServer } from "../helpers/server";

let server: TestServer;
let client: TestClient;
let spies: Array<ReturnType<typeof spyOn>> = [];

beforeAll(async () => {
  server = await startServer(apiApp());
  client = makeClient(server.url);
});

afterEach(() => {
  for (const spy of spies) spy.mockRestore();
  spies = [];
});

afterAll(async () => {
  await server.close();
});

function captureConsoleLog(): ReturnType<typeof spyOn> {
  const spy = spyOn(console, "log").mockImplementation(() => {});
  spies.push(spy);
  return spy;
}

describe("logger", () => {
  test("logs method, path, timestamp, and label", async () => {
    const spy = captureConsoleLog();
    const res = await client.get("/guard/logger");
    expect(res.status).toBe(200);

    expect(spy).toHaveBeenCalledTimes(1);
    const line = spy.mock.calls[0]?.[0];
    expect(typeof line).toBe("string");
    expect(line).toContain("GET /guard/logger @ ");
    expect(line).toContain("| p2-fixture");
  });
});

describe("loggerFN", () => {
  test("receives the documented fields and logs a truthy return", async () => {
    const spy = captureConsoleLog();
    const res = await client.get("/guard/logger/fn");
    expect(res.status).toBe(200);

    expect(spy).toHaveBeenCalledTimes(1);
    const logged = spy.mock.calls[0]?.[0];
    expect(typeof logged).toBe("string");
    const parsed = JSON.parse(logged as string) as {
      keys: string[];
      method: string;
      url: string;
      status: number;
      timestamp: string;
      hasCtx: boolean;
    };
    expect(parsed.keys).toEqual(["ctx", "res", "timestamp", "method", "url"]);
    expect(parsed.method).toBe("GET");
    expect(parsed.url).toBe("/guard/logger/fn");
    expect(parsed.status).toBe(200);
    expect(parsed.timestamp).toBe("string");
    expect(parsed.hasCtx).toBe(true);
  });

  test("does not log when the formatter returns a falsy value", async () => {
    const spy = captureConsoleLog();
    const res = await client.get("/guard/logger/fn/silent");
    expect(res.status).toBe(200);
    expect(spy).toHaveBeenCalledTimes(0);
  });
});
