/**
 * P12 / rossa 0.1.4 — layer D: MCP protocol round-trips.
 *
 * The SDK (`@modelcontextprotocol/server` 2.4.0) ships no client, so every
 * exchange is raw JSON-RPC over the mount and the replies are validated with
 * the SDK's own schemas from `@modelcontextprotocol/core`.
 *
 * Pinned negotiation (legacy era, since rossa's handler carries no modern
 * envelope support):
 * - `2025-11-25`, `2025-06-18`, `2025-03-26`, `2024-11-05`, `2024-10-07` are
 *   echoed back unchanged.
 * - Anything else — including the modern `2026-07-28` — is answered with
 *   `2025-11-25` (the newest legacy version), not an error.
 *
 * Error results are in-band JSON-RPC errors or `isError` tool results; only
 * transport-level failures use non-200 HTTP statuses.
 */

import { describe, expect, test } from "bun:test";
import {
  CallToolResultSchema,
  GetPromptResultSchema,
  InitializeResultSchema,
  JSONRPCMessageSchema,
  ListToolsResultSchema,
  ReadResourceResultSchema,
} from "@modelcontextprotocol/core";
import { MCP_PATH, jsonRpc, mcpApp, rpc } from "../fixtures/mcp-app";

/** Assert a payload parses under an SDK schema, with the issues on failure. */
function assertSchema(schema: { safeParse: (v: unknown) => any }, value: unknown): void {
  const parsed = schema.safeParse(value);
  if (!parsed.success) {
    throw new Error(`SDK schema rejected the payload: ${JSON.stringify(parsed.error.issues)}`);
  }
  expect(parsed.success).toBe(true);
}

/** POST one JSON-RPC request to a fresh fixture app and return the payload. */
async function call(body: unknown): Promise<any> {
  const res = await rpc(mcpApp(), body);
  expect(res.status).toBe(200);
  return res.payload;
}

describe("initialize negotiation", () => {
  test("echoes every supported legacy protocol version", async () => {
    const supported = ["2025-11-25", "2025-06-18", "2025-03-26", "2024-11-05", "2024-10-07"];

    for (const [index, protocolVersion] of supported.entries()) {
      const payload = await call(
        jsonRpc(index + 1, "initialize", {
          protocolVersion,
          capabilities: {},
          clientInfo: { name: "rossa-test", version: "0.0.0" },
        }),
      );

      expect(payload.result.protocolVersion).toBe(protocolVersion);
      assertSchema(InitializeResultSchema, payload.result);
    }
  });

  test("falls back to 2025-11-25 for unknown and modern versions", async () => {
    for (const protocolVersion of ["2026-07-28", "bogus-version", ""]) {
      const payload = await call(
        jsonRpc(1, "initialize", {
          protocolVersion,
          capabilities: {},
          clientInfo: { name: "rossa-test", version: "0.0.0" },
        }),
      );

      // // NOTE: `2026-07-28` is the SDK's modern era, but rossa's handler has
      // // no modern routing, so it downgrades to the newest legacy version.
      expect(payload.result.protocolVersion).toBe("2025-11-25");
    }
  });

  test("advertises the tool/resource/prompt capabilities and names the server", async () => {
    const payload = await call(
      jsonRpc(1, "initialize", {
        protocolVersion: "2025-06-18",
        capabilities: {},
        clientInfo: { name: "rossa-test", version: "0.0.0" },
      }),
    );

    expect(payload.result.capabilities).toEqual({
      tools: { listChanged: true },
      resources: { listChanged: true },
      prompts: { listChanged: true },
    });
    expect(payload.result.serverInfo).toEqual({ name: "FixtureMcp", version: "0.0.0" });
    expect(payload.jsonrpc).toBe("2.0");
    expect(payload.id).toBe(1);
  });
});

describe("tools", () => {
  test("tools/list returns the fixture tools with JSON schemas", async () => {
    const payload = await call(jsonRpc(2, "tools/list", {}));
    assertSchema(ListToolsResultSchema, payload.result);

    const tools = payload.result.tools;
    expect(tools.map((tool: { name: string }) => tool.name)).toEqual(["echo", "boom"]);

    const echo = tools.find((tool: { name: string }) => tool.name === "echo");
    expect(echo).toEqual({
      name: "echo",
      title: "Echo",
      description: "Return the supplied message unchanged.",
      inputSchema: {
        type: "object",
        properties: { message: { type: "string" } },
        required: ["message"],
        additionalProperties: false,
      },
      outputSchema: {
        type: "object",
        properties: { echo: { type: "string" } },
        required: ["echo"],
        additionalProperties: false,
      },
    });
  });

  test("tools/call round-trips content and structuredContent", async () => {
    const payload = await call(
      jsonRpc(3, "tools/call", { name: "echo", arguments: { message: "hello" } }),
    );

    expect(payload.result).toEqual({
      content: [{ type: "text", text: '{"echo":"hello"}' }],
      structuredContent: { echo: "hello" },
    });
    expect(payload.result.isError).toBeUndefined();
    assertSchema(CallToolResultSchema, payload.result);
  });

  test("missing arguments become an isError tool result, not a JSON-RPC error", async () => {
    const payload = await call(
      jsonRpc(4, "tools/call", { name: "echo", arguments: {} }),
    );

    expect(payload.error).toBeUndefined();
    expect(payload.result).toEqual({
      content: [
        {
          type: "text",
          text: "Input validation error: Invalid arguments for tool echo: message: 'message' is required",
        },
      ],
      isError: true,
    });
    assertSchema(CallToolResultSchema, payload.result);
  });

  test("a throwing handler becomes an isError tool result with the message", async () => {
    const payload = await call(
      jsonRpc(5, "tools/call", { name: "boom", arguments: { reason: "probe" } }),
    );

    expect(payload.result).toEqual({
      content: [{ type: "text", text: "boom: probe" }],
      isError: true,
    });
    assertSchema(CallToolResultSchema, payload.result);
  });

  test("unknown tool is a -32602 JSON-RPC error", async () => {
    const payload = await call(
      jsonRpc(6, "tools/call", { name: "nope", arguments: {} }),
    );

    expect(payload).toEqual({
      jsonrpc: "2.0",
      id: 6,
      error: { code: -32602, message: "Tool nope not found" },
    });
    assertSchema(JSONRPCMessageSchema, payload);
  });
});

describe("resources", () => {
  test("resources/read returns the registered contents", async () => {
    const payload = await call(
      jsonRpc(7, "resources/read", { uri: "fixture://app/status" }),
    );
    assertSchema(ReadResourceResultSchema, payload.result);

    const [content] = payload.result.contents;
    expect(content.uri).toBe("fixture://app/status");
    expect(content.mimeType).toBe("application/json");
    expect(JSON.parse(content.text)).toEqual({
      name: "mcp fixture",
      framework: "rossa",
      runtime: `bun ${Bun.version}`,
      environment: "fixture",
      at: "fixed-for-tests",
    });
  });

  test("an unknown resource is a -32602 error carrying the URI", async () => {
    const payload = await call(
      jsonRpc(8, "resources/read", { uri: "fixture://nope" }),
    );

    expect(payload.error).toEqual({
      code: -32602,
      message: "Resource not found: fixture://nope",
      data: { uri: "fixture://nope" },
    });
  });

  test("resources/list lists the fixture resource", async () => {
    const payload = await call(jsonRpc(9, "resources/list", {}));

    expect(payload.result.resources).toEqual([
      {
        uri: "fixture://app/status",
        name: "fixture-status",
        title: "Fixture app status",
        description: "Deterministic status payload for resources/read.",
        mimeType: "application/json",
      },
    ]);
  });
});

describe("prompts", () => {
  test("prompts/get renders the registered prompt", async () => {
    const payload = await call(
      jsonRpc(10, "prompts/get", { name: "fixture-brief", arguments: { focus: "MCP" } }),
    );
    assertSchema(GetPromptResultSchema, payload.result);

    expect(payload.result.messages).toEqual([
      {
        role: "user",
        content: { type: "text", text: "Write a short brief about MCP." },
      },
    ]);
  });

  test("an unknown prompt is a -32602 error", async () => {
    const payload = await call(jsonRpc(11, "prompts/get", { name: "nope" }));

    expect(payload.error).toEqual({ code: -32602, message: "Prompt nope not found" });
  });

  test("prompts/list lists the fixture prompt with its required argument", async () => {
    const payload = await call(jsonRpc(12, "prompts/list", {}));

    expect(payload.result.prompts).toEqual([
      {
        name: "fixture-brief",
        title: "Fixture brief",
        description: "Ask for a short brief about a topic.",
        arguments: [{ name: "focus", required: true }],
      },
    ]);
  });
});

describe("misc protocol", () => {
  test("ping answers an empty result", async () => {
    const payload = await call(jsonRpc(13, "ping"));
    expect(payload).toEqual({ jsonrpc: "2.0", id: 13, result: {} });
    assertSchema(JSONRPCMessageSchema, payload);
  });

  test("an unknown method is a -32601 JSON-RPC error", async () => {
    const payload = await call(jsonRpc(14, "does/not-exist", {}));

    expect(payload).toEqual({
      jsonrpc: "2.0",
      id: 14,
      error: { code: -32601, message: "Method not found" },
    });
    assertSchema(JSONRPCMessageSchema, payload);
  });

  test("the mount answers on its decorator path only", async () => {
    const app = mcpApp();
    const res = await rpc(app, jsonRpc(15, "ping"), { path: "/mcp-other" });
    expect(res.status).toBe(404);
    expect(res.text).toBe("");
    expect(MCP_PATH).toBe("/mcp");
  });
});
