/**
 * P12 MCP (Streamable HTTP) fixture matrix.
 *
 * Mirrors the production mount (`server/mcp.ts`) without touching it: the same
 * tool / resource / prompt trio plus the pathological cases the matrix needs
 * (a throwing tool, a replacement controller at the same path, a controller
 * missing the decorator, and a raw `McpServerFactory`).
 *
 * Every fact in this file is exercised by `tests/mcp/*.test.ts`:
 * - `@mcp(path, options)` marks a controller; `app.registerMCP(Controller)`
 *   mounts it and the SDK names `serverInfo` after the controller class.
 * - `McpController.build` runs once per HTTP exchange on a fresh `McpServer`.
 * - `app.registerMCP(path, factory)` hands the factory a `McpRequestContext`
 *   (`era`, `authInfo?`, `requestInfo?`).
 * - Re-registering the same path replaces the earlier mount.
 * - A controller without the decorator throws at registration time.
 *
 * // NOTE: no `origin` is configured on the default controller, matching the
 * // demo mount; the origin-specific controllers below opt in.
 */

import { McpController, McpServer, Rossa, mcp, z } from "rossa";

/** Observable side effects of the per-request factories (reset per test). */
export const mcpProbe = {
  /** Controller class names, in `build()` call order. */
  builds: [] as string[],
  /** Raw `McpServerFactory` calls. */
  factoryCalls: [] as Array<{
    era: unknown;
    hasAuthInfo: boolean;
    method: string | undefined;
    url: string | undefined;
  }>,
};

/** Clear every probe counter before a test asserts on them. */
export function resetMcpProbe(): void {
  mcpProbe.builds.length = 0;
  mcpProbe.factoryCalls.length = 0;
}

/** Runtime facts exposed through `fixture://app/status`. */
function fixtureStatus(): Record<string, unknown> {
  return {
    name: "mcp fixture",
    framework: "rossa",
    runtime: `bun ${Bun.version}`,
    environment: "fixture",
    at: "fixed-for-tests",
  };
}

/**
 * Default controller, mounted at `/mcp` like the production demo.
 *
 * Tool `echo` mirrors `server/mcp.ts`; `boom` always throws; the resource and
 * prompt exercise `resources/read` and `prompts/get`.
 */
@mcp("/mcp")
export class FixtureMcp extends McpController {
  build(server: McpServer): void {
    mcpProbe.builds.push(this.constructor.name);

    server.registerTool(
      "echo",
      {
        title: "Echo",
        description: "Return the supplied message unchanged.",
        inputSchema: z.object({ message: z.string() }),
        outputSchema: z.object({ echo: z.string() }),
      },
      ({ message }) => ({
        content: [{ type: "text", text: JSON.stringify({ echo: message }) }],
        structuredContent: { echo: message },
      }),
    );

    server.registerTool(
      "boom",
      {
        title: "Boom",
        description: "Always throws from the handler.",
        inputSchema: z.object({ reason: z.string().optional() }),
      },
      ({ reason }) => {
        throw new Error(reason ? `boom: ${reason}` : "boom: fixture tool exploded");
      },
    );

    server.registerResource(
      "fixture-status",
      "fixture://app/status",
      {
        title: "Fixture app status",
        description: "Deterministic status payload for resources/read.",
        mimeType: "application/json",
      },
      (uri) => ({
        contents: [
          {
            uri: uri.href,
            mimeType: "application/json",
            text: JSON.stringify(fixtureStatus()),
          },
        ],
      }),
    );

    server.registerPrompt(
      "fixture-brief",
      {
        title: "Fixture brief",
        description: "Ask for a short brief about a topic.",
        argsSchema: z.object({ focus: z.string() }),
      },
      ({ focus }) => ({
        messages: [
          {
            role: "user",
            content: { type: "text", text: `Write a short brief about ${focus}.` },
          },
        ],
      }),
    );
  }
}

/** Second controller decorated at the same path, used for replacement probes. */
@mcp("/mcp")
export class ReplacementMcp extends McpController {
  build(server: McpServer): void {
    mcpProbe.builds.push(this.constructor.name);

    server.registerTool(
      "replacement",
      {
        title: "Replacement",
        description: "Proves the newer mount replaced the earlier one.",
        inputSchema: z.object({}),
      },
      () => ({ content: [{ type: "text", text: "replacement" }] }),
    );
  }
}

/** Decorated controller with an allowlist configured on the decorator. */
@mcp("/origin-mcp", {
  origin: ["https://allowed.example", "http://localhost:3000"],
})
export class OriginMcp extends McpController {
  build(server: McpServer): void {
    mcpProbe.builds.push(this.constructor.name);
    server.registerTool(
      "ping",
      {
        title: "Ping",
        description: "Returns pong.",
        inputSchema: z.object({}),
      },
      () => ({ content: [{ type: "text", text: "pong" }] }),
    );
  }
}

/** Missing `@mcp` on purpose: `registerMCP` must reject it. */
export class UndecoratedMcp extends McpController {
  build(server: McpServer): void {
    mcpProbe.builds.push(this.constructor.name);
    server.registerTool(
      "never",
      { title: "Never", description: "Never registered.", inputSchema: z.object({}) },
      () => ({ content: [{ type: "text", text: "never" }] }),
    );
  }
}

/**
 * Raw per-request factory for `registerMCP(path, factory)`.
 *
 * Records the context the SDK hands over, then serves a `raw-ping` tool from a
 * server whose `serverInfo` differs from any controller class name.
 */
export function fixtureMcpFactory(context: {
  era: unknown;
  authInfo?: unknown;
  requestInfo?: Request;
}): McpServer {
  mcpProbe.factoryCalls.push({
    era: context.era,
    hasAuthInfo: context.authInfo !== undefined,
    method: context.requestInfo?.method,
    url: context.requestInfo?.url,
  });

  const server = new McpServer({ name: "raw-fixture", version: "9.9.9" });
  server.registerTool(
    "raw-ping",
    { title: "Raw ping", description: "Returns raw-pong.", inputSchema: z.object({}) },
    () => ({ content: [{ type: "text", text: "raw-pong" }] }),
  );
  return server;
}

/** Default fixture app: one decorated controller at `/mcp`. */
export function mcpApp(): Rossa {
  const app = new Rossa();
  app.registerMCP(FixtureMcp);
  return app;
}

/** Controller + decorator options, optionally overridden per call. */
export function originMcpApp(
  options: { origin?: string | string[]; replaceWith?: "origin" } = {},
): Rossa {
  const app = new Rossa();
  app.registerMCP(OriginMcp, options.origin === undefined ? {} : { origin: options.origin });
  return app;
}

/** Raw-factory mount with its own origin options. */
export function factoryMcpApp(
  path = "/raw-mcp",
  options: Record<string, unknown> = {},
): Rossa {
  const app = new Rossa();
  app.registerMCP(path, fixtureMcpFactory, options);
  return app;
}

/** Mount under a non-empty `basePath`. */
export function basePathMcpApp(basePath = "/api"): Rossa {
  const app = new Rossa({ basePath });
  app.registerMCP(FixtureMcp);
  return app;
}

// ---------------------------------------------------------------------------
// Request / response helpers shared by `tests/mcp/*.test.ts`
// ---------------------------------------------------------------------------

/** Decorator path used by {@link FixtureMcp}. */
export const MCP_PATH = "/mcp";

/** Options for {@link mcpPost} / {@link rpc}. */
export interface RpcOptions {
  /** Request path; defaults to {@link MCP_PATH}. */
  path?: string;
  /** `Origin` request header; omitted when undefined. */
  origin?: string;
  /** `Accept` header; `null` omits it entirely. */
  accept?: string | null;
  /** `Content-Type` header; `null` omits it entirely. */
  contentType?: string | null;
  /** Extra headers (override the defaults). */
  headers?: Record<string, string>;
}

/**
 * Build the canonical Streamable HTTP POST for a JSON-RPC message.
 *
 * Defaults mirror a real MCP client: `Accept: application/json,
 * text/event-stream` plus `Content-Type: application/json`.
 */
export function mcpPost(path: string, body: unknown, options: RpcOptions = {}): Request {
  const headers: Record<string, string> = {
    accept: options.accept === null ? "" : options.accept ?? "application/json, text/event-stream",
    ...options.headers,
  };
  if (options.accept === null) delete headers.accept;
  if (options.contentType !== null) headers["content-type"] = options.contentType ?? "application/json";
  if (options.origin !== undefined) headers.origin = options.origin;

  return new Request(`http://localhost${path}`, {
    method: "POST",
    headers,
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
}

/** A JSON-RPC 2.0 request envelope. */
export function jsonRpc(id: number | string, method: string, params: unknown = {}): Record<string, unknown> {
  return { jsonrpc: "2.0", id, method, params };
}

/** Initialize params for a 2025-era handshake. */
export function initializeParams(protocolVersion = "2025-06-18"): Record<string, unknown> {
  return {
    protocolVersion,
    capabilities: {},
    clientInfo: { name: "rossa-test", version: "0.0.0" },
  };
}

/**
 * Extract the JSON-RPC payload from a streamable HTTP response body.
 *
 * Successful legacy exchanges are answered as one SSE frame (`event: message`
 * + `data: <json>`); failures are plain JSON. Returns `undefined` for empty
 * bodies (e.g. the 202 notification acknowledgement).
 */
export function parseRpcPayload(text: string): any {
  if (text.length === 0) return undefined;
  for (const line of text.split("\n")) {
    if (line.startsWith("data: ")) return JSON.parse(line.slice("data: ".length));
  }
  return JSON.parse(text);
}

/** Result of one in-process JSON-RPC exchange. */
export interface RpcResult {
  response: Response;
  status: number;
  headers: Headers;
  text: string;
  /** Parsed SSE `data:` payload, or the JSON body, or `undefined` when empty. */
  payload: any;
  /** `Mcp-Session-Id` response header, when the server issued one. */
  sessionId: string | null;
}

/** POST a JSON-RPC message to an in-process Rossa app and parse the reply. */
export async function rpc(app: Rossa, body: unknown, options: RpcOptions = {}): Promise<RpcResult> {
  const response = await app.test(mcpPost(options.path ?? MCP_PATH, body, options));
  const text = await response.text();
  return {
    response,
    status: response.status,
    headers: response.headers,
    text,
    payload: parseRpcPayload(text),
    sessionId: response.headers.get("mcp-session-id"),
  };
}
