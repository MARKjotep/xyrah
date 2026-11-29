/**
 * P12 / rossa 0.1.4 — layer B: method semantics on the MCP mount.
 *
 * rossa mounts `{POST, GET, DELETE, EVENT: handler}` and the SDK
 * (`@modelcontextprotocol/server` 2.4.0) routes each exchange through its
 * stateless legacy handler. Pinned behavior:
 * - POST is the only method the handler serves. Any non-POST reaching it
 *   answers `405` with `allow: POST` and a JSON-RPC error — that includes
 *   plain GET, GET with `Accept: text/event-stream` (the rossa `EVENT` slot),
 *   and DELETE. The transport is stateless: **no `Mcp-Session-Id` is ever
 *   issued**, so a session delete has nothing to delete.
 * - PUT / PATCH / OPTIONS / HEAD are not mounted at all: rossa answers an
 *   empty `404` (no `Allow` header, unlike `Methods` routes).
 * - Success responses are a single SSE frame with `text/event-stream`; the
 *   client must accept both `application/json` and `text/event-stream`.
 * - Body/precondition failures are plain JSON-RPC errors with real HTTP
 *   statuses: 406 (Accept), 415 (Content-Type), 400 (parse / invalid message).
 * - Notifications are acknowledged with `202` and an empty body.
 */

import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mcpApp } from "../fixtures/mcp-app";
import { initializeParams, jsonRpc, parseRpcPayload, rpc } from "../fixtures/mcp-app";
import { startServer, type TestServer } from "../helpers/server";

describe("POST — JSON-RPC over SSE", () => {
  test("initialize answers one SSE frame with the Streamable HTTP headers", async () => {
    const app = mcpApp();
    const init = await rpc(app, jsonRpc(1, "initialize", initializeParams()));

    expect(init.status).toBe(200);
    expect(init.headers.get("content-type")).toBe("text/event-stream");
    expect(init.headers.get("cache-control")).toBe("no-cache, no-transform");
    expect(init.headers.get("connection")).toBe("keep-alive");
    expect(init.headers.get("x-accel-buffering")).toBe("no");

    // No session is created: the stateless transport issues no session id.
    expect(init.sessionId).toBeNull();
    expect(init.headers.get("mcp-session-id")).toBeNull();

    // Exactly one `event: message` frame terminated by a blank line.
    expect(init.text.startsWith("event: message\ndata: ")).toBe(true);
    expect(init.text.endsWith("\n\n")).toBe(true);
    expect(init.text.split("event: message")).toHaveLength(2);
    expect(init.payload.result.protocolVersion).toBe("2025-06-18");
  });

  test("requires the client to accept both application/json and text/event-stream", async () => {
    const app = mcpApp();
    const res = await rpc(app, jsonRpc(1, "tools/list"), { accept: "application/json" });

    expect(res.status).toBe(406);
    expect(res.headers.get("content-type")).toBe("application/json");
    expect(res.payload).toEqual({
      jsonrpc: "2.0",
      error: {
        code: -32000,
        message: "Not Acceptable: Client must accept both application/json and text/event-stream",
      },
      id: null,
    });
  });

  test("requires a JSON content type (charset parameter accepted)", async () => {
    const app = mcpApp();

    const missing = await rpc(app, jsonRpc(1, "tools/list"), { contentType: null });
    expect(missing.status).toBe(415);
    expect(missing.payload.error.message).toBe(
      "Unsupported Media Type: Content-Type must be application/json",
    );

    const charset = await rpc(app, jsonRpc(2, "tools/list"), {
      contentType: "application/json; charset=utf-8",
    });
    expect(charset.status).toBe(200);
    expect(charset.payload.result.tools).toHaveLength(2);
  });

  test("pin the malformed-body error shapes", async () => {
    const app = mcpApp();

    const badJson = await rpc(app, "{oops");
    expect(badJson.status).toBe(400);
    expect(badJson.payload).toEqual({
      jsonrpc: "2.0",
      error: { code: -32700, message: "Parse error: Invalid JSON" },
      id: null,
    });

    const notAMessage = await rpc(app, JSON.stringify("not-a-json-rpc-message"));
    expect(notAMessage.status).toBe(400);
    expect(notAMessage.payload).toEqual({
      jsonrpc: "2.0",
      error: { code: -32600, message: "Bad Request: the request body is not a valid JSON-RPC message" },
      id: null,
    });
  });

  test("acknowledges notifications with 202 and no body", async () => {
    const app = mcpApp();
    const res = await rpc(app, { jsonrpc: "2.0", method: "notifications/initialized" });

    expect(res.status).toBe(202);
    expect(res.text).toBe("");
    expect(res.headers.get("content-type")).toBeNull();
  });
});

describe("non-POST methods", () => {
  test("GET (plain) is 405 with allow: POST", async () => {
    const app = mcpApp();
    const res = await app.test(new Request("http://localhost/mcp"));

    expect(res.status).toBe(405);
    expect(res.headers.get("allow")).toBe("POST");
    expect(await res.json()).toEqual({
      jsonrpc: "2.0",
      error: { code: -32000, message: "Method not allowed." },
      id: null,
    });
  });

  test("GET with Accept: text/event-stream (EVENT slot) answers the same 405", async () => {
    const app = mcpApp();
    const res = await app.test(
      new Request("http://localhost/mcp", { headers: { accept: "text/event-stream" } }),
    );

    expect(res.status).toBe(405);
    expect(res.headers.get("allow")).toBe("POST");
    expect((await res.json()).error.message).toBe("Method not allowed.");
  });

  test("DELETE is 405 because the stateless transport has no session", async () => {
    const app = mcpApp();
    const res = await app.test(new Request("http://localhost/mcp", { method: "DELETE" }));

    expect(res.status).toBe(405);
    expect(res.headers.get("allow")).toBe("POST");
    expect(res.headers.get("mcp-session-id")).toBeNull();
    expect(await res.json()).toEqual({
      jsonrpc: "2.0",
      error: { code: -32000, message: "Method not allowed." },
      id: null,
    });
  });

  test("unnounted methods fall through to an empty 404", async () => {
    const app = mcpApp();

    for (const method of ["PUT", "PATCH", "OPTIONS", "HEAD"]) {
      const res = await app.test(new Request("http://localhost/mcp", { method }));
      expect(res.status).toBe(404);
      expect(res.headers.get("allow")).toBeNull();
      expect(await res.text()).toBe("");
    }
  });
});

describe("real socket", () => {
  let server: TestServer;

  beforeAll(async () => {
    server = await startServer(mcpApp());
  });

  afterAll(async () => {
    await server.close();
  });

  test("round-trips initialize and tools/call over HTTP", async () => {
    const post = (body: unknown) =>
      fetch(`${server.url}/mcp`, {
        method: "POST",
        headers: { "content-type": "application/json", accept: "application/json, text/event-stream" },
        body: JSON.stringify(body),
      });

    const init = await post(jsonRpc(1, "initialize", initializeParams()));
    expect(init.status).toBe(200);
    expect(init.headers.get("content-type")).toBe("text/event-stream");
    expect(init.headers.get("mcp-session-id")).toBeNull();

    const initPayload = parseRpcPayload(await init.text());
    expect(initPayload.result.serverInfo.name).toBe("FixtureMcp");

    const call = await post(jsonRpc(2, "tools/call", { name: "echo", arguments: { message: "over-http" } }));
    const callPayload = parseRpcPayload(await call.text());
    expect(callPayload.result.structuredContent).toEqual({ echo: "over-http" });
  });

  test("keeps the 405/404 method semantics over HTTP", async () => {
    const get = await fetch(`${server.url}/mcp`, { headers: { accept: "text/event-stream" } });
    expect(get.status).toBe(405);
    expect(get.headers.get("allow")).toBe("POST");

    const del = await fetch(`${server.url}/mcp`, { method: "DELETE" });
    expect(del.status).toBe(405);
    expect(del.headers.get("mcp-session-id")).toBeNull();

    for (const method of ["PUT", "PATCH", "OPTIONS"]) {
      const res = await fetch(`${server.url}/mcp`, { method });
      expect(res.status).toBe(404);
    }
  });
});
