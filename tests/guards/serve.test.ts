/**
 * P0 regressions — `ROSSA.serve()` startup contract.
 *
 * B1 fixed (rossa@0.1.2): the ready callback receives the port Bun actually
 * bound, so `port: 0` reports the OS-assigned port instead of 0. It also gets
 * the bound `Bun.Server`.
 *
 * B2 fixed: without a ready callback the startup log prints the bound URL
 * (honouring `hostname`/TLS) instead of a hard-coded `localhost`.
 */

import { afterEach, describe, expect, spyOn, test } from "bun:test";
import { Rossa } from "rossa";

const servers: Bun.Server<undefined>[] = [];

afterEach(async () => {
  for (const server of servers.splice(0)) await server.stop(true);
});

describe("ROSSA.serve startup", () => {
  test("ready callback receives the bound port and server (B1)", () => {
    let seenPort: number | undefined;
    let seenServer: Bun.Server<undefined> | undefined;

    const server = new Rossa().serve({
      port: 0,
      hostname: "127.0.0.1",
      fn: (port, bound) => {
        seenPort = port;
        seenServer = bound;
      },
    });
    servers.push(server);

    expect(server.port).toBeGreaterThan(0);
    expect(seenPort).toBe(server.port);
    expect(seenServer).toBe(server);
  });

  test("startup log reports the bound URL, not a hard-coded localhost (B2)", () => {
    const info = spyOn(console, "info").mockImplementation(() => {});
    try {
      const server = new Rossa().serve({ port: 0, hostname: "127.0.0.1" });
      servers.push(server);

      // Other test files may start servers concurrently and log too; select
      // this server's line by its unique bound port.
      const logged = info.mock.calls
        .map((call) => String(call[0] ?? ""))
        .find((line) => line.includes(`:${server.port}`));
      expect(logged).toBeDefined();
      expect(logged).toContain("127.0.0.1");
      expect(logged).not.toContain("localhost");
    } finally {
      info.mockRestore();
    }
  });
});
