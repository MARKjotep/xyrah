/**
 * Feature 1 — in-process startup contract (`serve` bound endpoint).
 *
 * Acceptance criteria probed at runtime:
 * - `serve({ port: 0, fn })` calls `fn` with the OS-assigned port and the bound
 *   `Bun.Server` (not the configured `0`).
 * - The startup log (no `fn`) reflects the bound URL/host, not `localhost`.
 * - Direct options are the accepted call shape (no `{ server, wss }` wrapper).
 */

import { describe, expect, test } from "bun:test";
import { Methods, Rossa, route, type ctx } from "rossa";

@route("/ping")
class PingRoute extends Methods {
  get(context: ctx): Response {
    return context.res.json({ ok: true });
  }
}

function makeApp(): Rossa {
  const app = new Rossa();
  app.register(PingRoute);
  return app;
}

describe("serve bound endpoint", () => {
  test("fn receives the assigned port and the bound server", async () => {
    const app = makeApp();
    let seenPort: number | undefined;
    let seenServer: Bun.Server<unknown> | undefined;

    const server = app.serve({
      port: 0,
      hostname: "127.0.0.1",
      fn: (port, bound) => {
        seenPort = port;
        seenServer = bound as Bun.Server<unknown>;
      },
    });

    try {
      expect(server.port).toBeGreaterThan(0);
      // The bug this feature fixes: `fn(0)` (configured) instead of the bound port.
      expect(seenPort).toBe(server.port);
      expect(seenServer).toBe(server as unknown as Bun.Server<unknown>);
      expect(server.url.origin).toBe(`http://127.0.0.1:${server.port}`);

      const res = await fetch(`${server.url.origin}/ping`);
      expect(res.status).toBe(200);
      expect(await res.json()).toEqual({ ok: true });
    } finally {
      await server.stop(true);
    }
  });

  test("startup log reflects the bound URL instead of a hard-coded localhost", async () => {
    const app = makeApp();
    const lines: string[] = [];
    const original = console.info;
    console.info = (...args: unknown[]) => {
      lines.push(args.map((value) => String(value)).join(" "));
    };

    let server: Bun.Server<unknown> | undefined;
    try {
      server = app.serve({ port: 0, hostname: "127.0.0.1" }) as unknown as Bun.Server<unknown>;
    } finally {
      console.info = original;
    }

    try {
      expect(server).toBeDefined();
      const bound = server!;
      expect(lines.length).toBeGreaterThan(0);
      expect(lines.some((line) => line.includes(bound.url.href))).toBe(true);
      expect(lines.some((line) => line.includes(`http://localhost:${bound.port}`))).toBe(false);
    } finally {
      await server?.stop(true);
    }
  });

  test("top-level port/hostname options bind directly (no wrapper object)", async () => {
    const app = makeApp();
    // Type-level call shape: options are passed directly. At runtime this must
    // bind and answer, otherwise the documented signature is wrong.
    const server = app.serve({ port: 0, hostname: "127.0.0.1" });
    try {
      expect(Number.isInteger(server.port)).toBe(true);
      expect(server.port).toBeGreaterThan(0);
      const res = await fetch(`http://127.0.0.1:${server.port}/ping`);
      expect(res.status).toBe(200);
    } finally {
      await server.stop(true);
    }
  });
});
