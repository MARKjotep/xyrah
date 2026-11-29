/**
 * P12 / rossa 0.1.4 — layer A: MCP registration & mount.
 *
 * Runtime facts pinned here (probed via `app.test`, no socket):
 * - `@mcp("/path")` + `app.registerMCP(Controller)` mounts the controller at its
 *   decorator path; a controller *instance* works too.
 * - `app.registerMCP(path, factory)` mounts a raw `McpServerFactory` and hands
 *   it an `McpRequestContext` (`era`, `requestInfo`, no `authInfo` when the
 *   mount is unauthenticated).
 * - The factory runs once per HTTP exchange on a **fresh** `McpServer`, so
 *   `McpController.build` runs per request and per-request state cannot leak.
 * - The SDK names `serverInfo` after the controller class with version
 *   `"0.0.0"`; a raw factory keeps its own `serverInfo`.
 * - Decorator paths resolve under the app `basePath`.
 * - Re-registering the same path replaces the earlier mount (single route, new
 *   tool list).
 * - Error paths are exact: a controller missing the decorator and a
 *   non-function factory.
 */

import { describe, expect, test } from "bun:test";
import { Rossa } from "rossa";
import {
  FixtureMcp,
  MCP_PATH,
  ReplacementMcp,
  UndecoratedMcp,
  basePathMcpApp,
  factoryMcpApp,
  initializeParams,
  jsonRpc,
  mcpApp,
  mcpProbe,
  resetMcpProbe,
  rpc,
} from "../fixtures/mcp-app";

/** Run `fn` and return the thrown error, failing the test when it does not throw. */
function captureError(fn: () => unknown): Error {
  try {
    fn();
  } catch (error) {
    return error as Error;
  }
  throw new Error("Expected the call to throw, but it returned normally.");
}

function toolNames(payload: any): string[] {
  return (payload?.result?.tools ?? []).map((tool: { name: string }) => tool.name);
}

describe("decorator registration", () => {
  test("serves the decorated controller on its decorator path", async () => {
    const app = mcpApp();

    expect(app.getPaths()).toContain(MCP_PATH);

    const list = await rpc(app, jsonRpc(1, "tools/list"));
    expect(list.status).toBe(200);
    expect(toolNames(list.payload)).toEqual(["echo", "boom"]);
  });

  test("serves a controller instance at the same decorator path", async () => {
    const app = new Rossa();
    app.registerMCP(new FixtureMcp());

    const list = await rpc(app, jsonRpc(1, "tools/list"));
    expect(list.status).toBe(200);
    expect(toolNames(list.payload)).toEqual(["echo", "boom"]);
  });

  test("does not expose the mount for unrelated paths", async () => {
    const app = mcpApp();
    const res = await app.test(new Request("http://localhost/not-mcp"));
    expect(res.status).toBe(404);
    expect(await res.text()).toBe("");
  });
});

describe("programmatic factory registration", () => {
  test("mounts a raw factory on the explicit path", async () => {
    resetMcpProbe();
    const app = factoryMcpApp("/raw-mcp");

    expect(app.getPaths()).toContain("/raw-mcp");

    const list = await rpc(app, jsonRpc(1, "tools/list"), { path: "/raw-mcp" });
    expect(list.status).toBe(200);
    expect(toolNames(list.payload)).toEqual(["raw-ping"]);
  });

  test("hands the factory an McpRequestContext with the request visible", async () => {
    resetMcpProbe();
    const app = factoryMcpApp("/raw-mcp");

    const init = await rpc(app, jsonRpc(1, "initialize", initializeParams()), { path: "/raw-mcp" });
    expect(init.status).toBe(200);

    // A factory-mount server keeps its own identity; rossa does not rename it.
    expect(init.payload.result.serverInfo).toEqual({ name: "raw-fixture", version: "9.9.9" });

    expect(mcpProbe.factoryCalls).toHaveLength(1);
    expect(mcpProbe.factoryCalls[0]).toEqual({
      era: "legacy",
      hasAuthInfo: false,
      method: "POST",
      url: "http://localhost/raw-mcp",
    });
  });
});

describe("per-request server lifecycle", () => {
  test("builds a fresh server for every request", async () => {
    resetMcpProbe();
    const app = mcpApp();

    const first = await rpc(app, jsonRpc(1, "tools/list"));
    expect(first.status).toBe(200);
    expect(mcpProbe.builds).toEqual(["FixtureMcp"]);

    const second = await rpc(app, jsonRpc(2, "tools/list"));
    expect(second.status).toBe(200);
    // Two builds for two requests: no shared/duplicated McpServer instance.
    expect(mcpProbe.builds).toEqual(["FixtureMcp", "FixtureMcp"]);
    expect(toolNames(second.payload)).toEqual(["echo", "boom"]);
  });

  test("names serverInfo after the controller class with version 0.0.0", async () => {
    const app = mcpApp();
    const init = await rpc(app, jsonRpc(1, "initialize", initializeParams()));

    expect(init.payload.result.serverInfo).toEqual({ name: "FixtureMcp", version: "0.0.0" });
  });
});

describe("basePath", () => {
  test("resolves the decorator path under the app basePath", async () => {
    const app = basePathMcpApp("/api");

    const prefixed = await rpc(app, jsonRpc(1, "initialize", initializeParams()), { path: "/api/mcp" });
    expect(prefixed.status).toBe(200);
    expect(prefixed.payload.result.serverInfo.name).toBe("FixtureMcp");

    const bare = await rpc(app, jsonRpc(2, "initialize", initializeParams()), { path: "/mcp" });
    expect(bare.status).toBe(404);
  });
});

describe("re-registration", () => {
  test("replaces the previous mount at the same path", async () => {
    const app = new Rossa();
    app.registerMCP(FixtureMcp);
    app.registerMCP(ReplacementMcp);

    // One mount, not two.
    expect(app.getPaths().filter((path) => path === MCP_PATH)).toEqual([MCP_PATH]);

    const list = await rpc(app, jsonRpc(1, "tools/list"));
    expect(toolNames(list.payload)).toEqual(["replacement"]);

    const oldTool = await rpc(app, jsonRpc(2, "tools/call", { name: "echo", arguments: { message: "x" } }));
    expect(oldTool.payload.error).toEqual({ code: -32602, message: "Tool echo not found" });

    const newTool = await rpc(app, jsonRpc(3, "tools/call", { name: "replacement", arguments: {} }));
    expect(newTool.payload.result.content).toEqual([{ type: "text", text: "replacement" }]);
  });
});

describe("registration errors", () => {
  test("rejects a controller that is missing the @mcp decorator", () => {
    const error = captureError(() => new Rossa().registerMCP(UndecoratedMcp));

    expect(error).toBeInstanceOf(Error);
    expect(error.name).toBe("Error");
    expect(error.message).toBe(
      '[MCP Error] UndecoratedMcp is missing the @mcp decorator. ' +
        'Decorate it with @mcp("/path") or register it with an explicit path and factory.',
    );
  });

  test("rejects a non-function factory with a TypeError", () => {
    const error = captureError(() => new Rossa().registerMCP("/raw-mcp", "nope" as never));

    expect(error).toBeInstanceOf(TypeError);
    expect(error.message).toBe(
      "[MCP Error] registerMCP(path, factory) requires an McpServerFactory function.",
    );
  });
});
