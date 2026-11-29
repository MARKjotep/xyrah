/**
 * P4b — echo lifecycle: message parsing, server-initiated close, `drain()`.
 *
 * Confirmed semantics (rossa@0.1.2):
 * - The runtime pre-parses each frame (`{ text, json, topic }`): a JSON object
 *   frame yields `text: ""` plus the object (minus `topic`); a non-JSON frame
 *   yields the raw text plus `json: {}`.
 * - `WsProbe` close events report the server's `this.ws.close(code, reason)`
 *   verbatim (codes 1000–4999 are allowed).
 * - `drain()` fires once the server's outbound buffer falls back under
 *   Bun's backpressure threshold; `ws.send()` returns `-1` while saturated.
 */

import { afterAll, afterEach, beforeAll, describe, expect, test } from "bun:test";
import { startServer, type TestServer } from "../helpers/server";
import { WsProbe, wsApp, wsBase } from "../fixtures/ws-app";

let server: TestServer;
let sockets: WsProbe[] = [];

beforeAll(async () => {
  server = await startServer(wsApp());
});

afterEach(async () => {
  for (const socket of sockets) socket.close();
  sockets = [];
  await Bun.sleep(250);
});

afterAll(async () => {
  await server.close();
});

async function connect(nickname = "echo"): Promise<WsProbe> {
  const probe = await WsProbe.connect(`${wsBase(server.url)}/ws/echo?nickname=${nickname}`);
  sockets.push(probe);
  await probe.nextType("welcome");
  return probe;
}

describe("echo socket", () => {
  test("plain text frames round-trip as text with an empty json object", async () => {
    const probe = await connect();
    probe.send("raw text");
    const echo = await probe.nextType("echo");
    expect(echo.json?.text).toBe("raw text");
    expect(echo.json?.json).toEqual({});
    expect(echo.json?.topic).toBe(null);
    expect(typeof echo.json?.id).toBe("string");
  });

  test("JSON frames round-trip the parsed object and clear text", async () => {
    const probe = await connect();
    probe.send({ type: "ping", value: 42, nested: { ok: true } });
    const echo = await probe.nextType("echo");
    expect(echo.json?.text).toBe("");
    expect(echo.json?.json).toEqual({ type: "ping", value: 42, nested: { ok: true } });
    expect(echo.json?.topic).toBe(null);
  });

  test("a top-level `topic` is stripped from json and surfaced separately", async () => {
    const probe = await connect();
    probe.send({ topic: "chat-x", message: "routed" });
    const echo = await probe.nextType("echo");
    expect(echo.json?.topic).toBe("chat-x");
    expect(echo.json?.json).toEqual({ message: "routed" });
    expect(echo.json?.json?.topic).toBeUndefined();
  });

  test("server-initiated close propagates code and reason to the client", async () => {
    const probe = await connect();
    probe.send({ type: "close", code: 4001, reason: "done-for-now" });
    const closed = await probe.waitClose(4000);
    expect(closed.code).toBe(4001);
    expect(closed.reason).toBe("done-for-now");
  });

  test("drain() fires after an outbound burst saturates the socket", async () => {
    const probe = await connect("burst");

    // The fixture sends 64 KiB chunks until `ws.send()` returns -1, then
    // reports how much it buffered. `drain()` is the only signal that Bun has
    // flushed the backlog.
    probe.send({ type: "burst", chunks: 512, size: 65_536 });

    const complete = await probe.nextType("burst-complete", 15_000);
    expect(complete.json?.backpressured).toBe(true);
    expect(complete.json?.bytes).toBeGreaterThan(0);

    const drained = await probe.nextType("drained", 15_000);
    expect(drained.json?.type).toBe("drained");
    expect(drained.json?.bytes).toBe(complete.json?.bytes);
    expect(drained.json?.chunks).toBe(complete.json?.chunks);
    expect(drained.json?.backpressured).toBe(true);

    // The connection is still usable after draining.
    probe.send("after-drain");
    const echo = await probe.nextType("echo");
    expect(echo.json?.text).toBe("after-drain");
  });
});
