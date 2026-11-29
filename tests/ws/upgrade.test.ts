/**
 * P4b probe — Bun's native WebSocket client against the in-process fixture.
 *
 * Mechanism recorded here (rossa@0.1.2, bun:test):
 * - `startServer` hands port 0 to `ROSSA.serve`; the bound port is read back and
 *   the client dials `ws://127.0.0.1:<port>/ws/<route>` (scheme swapped from
 *   `http:`; Bun sends `Connection: Upgrade` + `Upgrade: websocket`).
 * - Rossa detects the handshake through `req.isWSS` and routes it to
 *   `processWSS`, which runs the controller's `@use` guards **before** the
 *   upgrade, then calls `server.upgrade(req, { data: { instance, contextData }})`.
 *   `contextData` is the upgrade context's `ctx.data`.
 * - The controller instance is constructed per connection; `open()` fires with
 *   `this.ws`, `this.manager` and `this.contextData` populated.
 * - Unknown WS paths answer HTTP 404 and the client surfaces close code 1006.
 */

import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { startServer, type TestServer } from "../helpers/server";
import { WsProbe, wsApp, wsBase } from "../fixtures/ws-app";

let server: TestServer;
let sockets: WsProbe[] = [];

beforeAll(async () => {
  server = await startServer(wsApp());
});

afterAll(async () => {
  for (const socket of sockets) socket.close();
  sockets = [];
  await Bun.sleep(250);
  await server.close();
});

function track(probe: WsProbe): WsProbe {
  sockets.push(probe);
  return probe;
}

describe("Bun WebSocket client <-> in-process Rossa fixture", () => {
  test("upgrades, fires open, and round-trips a message", async () => {
    const probe = track(await WsProbe.connect(`${wsBase(server.url)}/ws/echo?nickname=probe`));

    expect(probe.opened).toBe(true);
    expect(probe.ws.readyState).toBe(WebSocket.OPEN);

    const welcome = await probe.nextType("welcome");
    expect(welcome.json?.type).toBe("welcome");
    expect(typeof welcome.json?.id).toBe("string");
    // `contextData` is the upgrade-time `ctx.data` populated by the guard.
    expect(welcome.json?.contextData?.chatUser).toEqual({ id: "probe", nickname: "probe" });
    expect(welcome.json?.topics).toEqual([]);

    probe.send("ping");
    const echo = await probe.nextType("echo");
    expect(echo.json).toMatchObject({ type: "echo", text: "ping", topic: null });
    expect(echo.json?.id).toBe(welcome.json?.id);
  });

  test("the server sees the same bound port as the HTTP helper", async () => {
    expect(server.port).toBeGreaterThan(0);
    expect(server.url).toBe(`http://127.0.0.1:${server.port}`);
  });

  test("an unknown WS path answers HTTP 404 -> client close 1006", async () => {
    await expect(WsProbe.connect(`${wsBase(server.url)}/ws/missing`)).rejects.toThrow(
      /closed before open|errored before open/,
    );
  });

  test("a plain HTTP GET on a WS-only path is 404 (no HTTP route registered)", async () => {
    const res = await fetch(`${server.url}/ws/echo`);
    expect(res.status).toBe(404);
  });
});
