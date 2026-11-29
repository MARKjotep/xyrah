/**
 * `Methods` transport pins that need a real Bun socket:
 * - HEAD keeps the handler's headers (including content-length) and strips the
 *   body; a GET-only route answers HEAD with a bare 404, so HEAD does not fall
 *   back to `get`.
 * - `event` + `res.event.asyncStream` streams `data:` frames and survives a
 *   client cancel.
 *
 * `app.test(Request)` cannot stream SSE: `res.event.*` returns the documented
 * 500 when the response builder has no Bun server, which is pinned here to
 * explain why the streaming case uses `startServer(...)`.
 */

import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { startServer, type TestServer } from "../helpers/server";
import { methodsApp } from "../fixtures/methods-app";

const app = methodsApp();
let server: TestServer;

beforeAll(async () => {
  server = await startServer(app);
});

afterAll(async () => {
  await server.close();
});

const IDENTITY = { "accept-encoding": "identity" } as const;

describe("Methods transport", () => {
  test("a real server strips the HEAD body but keeps handler headers", async () => {
    // In-process HEAD surfaces the handler body; the wire response should not.
    const inProcess = await app.test(
      new Request("http://methods.test/methods/all", { method: "HEAD" }),
    );
    const expectedBody = await inProcess.text();
    expect(expectedBody.length).toBeGreaterThan(0);
    expect(JSON.parse(expectedBody)).toMatchObject({ handler: "HEAD", method: "HEAD" });

    const wire = await fetch(`${server.url}/methods/all`, {
      method: "HEAD",
      headers: IDENTITY,
    });
    expect(wire.status).toBe(200);
    expect(wire.headers.get("x-handler")).toBe("HEAD");
    expect(wire.headers.get("content-type")).toBe("application/json; charset=utf-8");
    // `identity` prevents the default brotli negotiation, so content-length is
    // the handler body's byte length even though the body itself is omitted.
    expect(wire.headers.get("content-encoding")).toBeNull();
    expect(Number(wire.headers.get("content-length"))).toBe(
      new TextEncoder().encode(expectedBody).byteLength,
    );
    expect((await wire.arrayBuffer()).byteLength).toBe(0);
  });

  test("wire HEAD on a GET-only route is 404 with no GET fallback", async () => {
    const wire = await fetch(`${server.url}/methods/get-only`, {
      method: "HEAD",
      headers: IDENTITY,
    });
    expect(wire.status).toBe(404);
    expect(wire.headers.get("x-handler")).toBeNull();
    expect(wire.headers.get("allow")).toBeNull();
    expect(wire.headers.get("content-type")).toBeNull();
    expect((await wire.arrayBuffer()).byteLength).toBe(0);
  });

  test("app.test cannot stream SSE (res.event returns the documented 500)", async () => {
    const res = await app.test(
      new Request("http://methods.test/methods/stream", {
        headers: { accept: "text/event-stream" },
      }),
    );
    expect(res.status).toBe(500);
    expect(await res.text()).toBe("");
  });

  test("asyncStream emits a data frame and the server survives client cancel", async () => {
    const res = await fetch(`${server.url}/methods/stream`, {
      headers: { accept: "text/event-stream", ...IDENTITY },
    });
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("text/event-stream");
    expect(res.headers.get("cache-control")).toBe("no-cache");
    expect(res.headers.get("content-encoding")).toBeNull();

    const reader = res.body!.getReader();
    try {
      const chunk = await reader.read();
      expect(chunk.done).toBe(false);
      expect(new TextDecoder().decode(chunk.value)).toBe(
        'data: {"frame":1,"stream":"methods"}\n\n',
      );
    } finally {
      await reader.cancel().catch(() => undefined);
    }

    // Cancellation only closes this stream; the fixture server stays healthy.
    const after = await fetch(`${server.url}/methods/stream`);
    expect(after.status).toBe(200);
    expect(((await after.json()) as { handler: string }).handler).toBe("GET");
  });
});
