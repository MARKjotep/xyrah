/**
 * In-process Rossa fixture server for the test harness.
 *
 * Probed against rossa@0.1.1: `ROSSA.serve(options)` forwards `options` to
 * `Bun.serve`, so `port` / `hostname` are top-level keys, and the returned
 * `Bun.Server` exposes the *bound* port after the OS assigns one for port 0.
 *
 * Note: `serve`'s `fn` callback is invoked with the configured port, not the
 * bound port (`serve()` destructures `port`, then calls `fn(port)`), so port 0
 * would call `fn(0)`. Read `server.port` instead, as this helper does.
 *
 * SSR prerequisite: `server/index.ts` imports the built `../client` bundle.
 * If `client/index.js` is missing or stale, build first:
 *   bun run builder/html_builder.ts
 * (it runs `xessa build` for the `.cssx` style sources before Oven bundles `client/`).
 */

import type { Rossa } from "rossa";

export interface TestServer {
  /** Plain-HTTP origin, e.g. `http://127.0.0.1:54321` (no trailing slash). */
  url: string;
  /** OS-assigned port actually bound by Bun. */
  port: number;
  /** Stop the server. Safe to call once per server. */
  close(): Promise<void>;
}

/**
 * Start an in-process Rossa app on an ephemeral port (port 0).
 *
 * The app is not imported here: helpers stay free of fixture/server apps.
 */
export async function startServer(app: Rossa): Promise<TestServer> {
  const server = app.serve({ port: 0, hostname: "127.0.0.1" });
  const port = server.port;

  if (!Number.isInteger(port) || port <= 0) {
    await server.stop(true);
    throw new Error(
      `ROSSA.serve did not bind a usable port (got ${String(port)}). ` +
        "Expected Bun.serve({ port: 0 }) to report the assigned port on the returned server.",
    );
  }

  return {
    url: `http://127.0.0.1:${port}`,
    port,
    async close(): Promise<void> {
      await server.stop(true);
    },
  };
}
