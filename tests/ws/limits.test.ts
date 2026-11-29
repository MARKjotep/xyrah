/**
 * P4b — limits: per-topic `maxClients` / `maxPayloadSize` + per-socket
 * `WssMessageRateLimit`.
 *
 * Confirmed semantics (rossa@0.1.2):
 * - `WssMessageRateLimit` is a **serve-time** option:
 *   `ROSSA.serve(httpOptions, { messageRateLimit })`. The shared
 *   `startServer` helper only forwards HTTP options, so this file starts the
 *   fixture directly and records the exact call.
 * - A fixed window is counted per socket (`WeakMap<ServerWebSocket, …>`); the
 *   first `max` frames are delivered, the next one is rejected **before** the
 *   controller sees it and the socket is closed with `1008` and reason
 *   `"Message rate limit exceeded"`.
 * - `maxClients` is enforced inside `manager.subscribe()`, which throws
 *   `Error("Topic capacity reached")`. The upgrade already succeeded, so the
 *   rejection is app-visible only if the controller catches it (fixture closes
 *   `1008`); there is no pre-upgrade refusal.
 * - `maxPayloadSize` gates outbound publishes only; `WSSMAN.isPayloadTooLarge`
 *   uses the topic config (`default 65 536` bytes).
 */

import { afterAll, afterEach, beforeAll, describe, expect, test } from "bun:test";
import { WSSMAN, type Rossa } from "rossa";
import {
  LIMITED_TOPIC,
  TINY_TOPIC,
  WsProbe,
  wsApp,
  wsBase,
} from "../fixtures/ws-app";

interface FixtureServer {
  url: string;
  port: number;
  close(): Promise<void>;
}

/** `startServer` + the second `serve()` argument that `startServer` omits. */
function startWithRateLimit(app: Rossa, max: number, windowMs: number): FixtureServer {
  const server = app.serve(
    { port: 0, hostname: "127.0.0.1" },
    { messageRateLimit: { max, windowMs } },
  );
  const port = server.port;
  if (!port) throw new Error("fixture server did not bind a port");
  return {
    url: `http://127.0.0.1:${port}`,
    port,
    close: () => server.stop(true),
  };
}

async function waitFor(predicate: () => boolean, timeoutMs = 4000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (!predicate()) {
    if (Date.now() >= deadline) throw new Error("condition was not met before the timeout");
    await Bun.sleep(250);
  }
}

let server: FixtureServer;
let sockets: WsProbe[] = [];

beforeAll(() => {
  // max: 2 messages / 2 000 ms window (well above the 2 s floor).
  server = startWithRateLimit(wsApp(), 2, 2000);
});

afterEach(async () => {
  for (const socket of sockets) socket.close();
  sockets = [];
  await waitFor(() => WSSMAN.get(LIMITED_TOPIC).length === 0);
});

afterAll(async () => {
  await server.close();
});

async function connect(path: string): Promise<WsProbe> {
  const probe = await WsProbe.connect(`${wsBase(server.url)}${path}`);
  sockets.push(probe);
  return probe;
}

describe("topic limits", () => {
  test("maxClients rejects the second subscriber after the upgrade", async () => {
    const first = await connect("/ws/limited?nickname=holder");
    const firstJoined = await first.nextType("joined");
    expect(firstJoined.json?.topic).toBe(LIMITED_TOPIC);
    expect(firstJoined.json?.members).toEqual([expect.objectContaining({ nickname: "holder" })]);

    const second = await connect("/ws/limited");
    // The upgrade succeeded; the rejection happens in `subscribe()` during open.
    expect(second.opened).toBe(true);
    const rejected = await second.nextType("rejected");
    expect(rejected.json).toEqual({
      type: "rejected",
      reason: "Topic capacity reached",
      topic: LIMITED_TOPIC,
    });

    const closed = await second.waitClose(4000);
    expect(closed.code).toBe(1008);
    expect(closed.reason).toBe("Topic capacity reached");

    // The first subscriber is unaffected and the topic still has one member.
    expect((await first.quiet(400)).map((m) => m.json?.type ?? m.raw)).toEqual([]);
    expect(WSSMAN.get(LIMITED_TOPIC)).toHaveLength(1);
  });

  test("closing the holder frees the maxClients slot", async () => {
    const first = await connect("/ws/limited");
    await first.nextType("joined");
    const second = await connect("/ws/limited");
    await second.waitClose(4000);

    first.close();
    await waitFor(() => WSSMAN.get(LIMITED_TOPIC).length === 0);

    const third = await connect("/ws/limited");
    const joined = await third.nextType("joined");
    expect(joined.json?.members).toHaveLength(1);
    expect(WSSMAN.get(LIMITED_TOPIC)).toHaveLength(1);
  });

  test("maxPayloadSize rejects oversize publishes and agrees with isPayloadTooLarge", async () => {
    expect(WSSMAN.isPayloadTooLarge(TINY_TOPIC, 33)).toBe(true);
    expect(WSSMAN.isPayloadTooLarge(TINY_TOPIC, 32)).toBe(false);
    // Default topic budget is 65 536 bytes.
    expect(WSSMAN.isPayloadTooLarge("no-config-topic", 65_536)).toBe(false);
    expect(WSSMAN.isPayloadTooLarge("no-config-topic", 65_537)).toBe(true);

    const chat = await connect("/ws/chat?topic=tiny-sender&nickname=limiter");
    await chat.nextType("joined");

    chat.send({ type: "publish", topics: [TINY_TOPIC], payload: "y".repeat(33) });
    const oversize = await chat.nextType("publish-result");
    expect(oversize.json?.results).toEqual([{ topic: TINY_TOPIC, status: "oversize" }]);

    chat.send({ type: "publish", topics: [TINY_TOPIC], payload: "y".repeat(32) });
    const exact = await chat.nextType("publish-result");
    expect(exact.json?.results).toEqual([{ topic: TINY_TOPIC, status: "dropped" }]);
  });
});

describe("message rate limit", () => {
  test("the first max frames pass, the next closes 1008 before the handler", async () => {
    const probe = await connect("/ws/echo?nickname=limited");
    await probe.nextType("welcome");

    probe.send("one");
    expect((await probe.nextType("echo")).json?.text).toBe("one");
    probe.send("two");
    expect((await probe.nextType("echo")).json?.text).toBe("two");

    probe.send("three");
    const closed = await probe.waitClose(4000);
    expect(closed.code).toBe(1008);
    expect(closed.reason).toBe("Message rate limit exceeded");
    // "three" never reached the controller.
    expect(probe.drainQueue().some((m) => m.json?.text === "three")).toBe(false);
  });

  test("the limit is per socket, not global", async () => {
    const first = await connect("/ws/echo?nickname=rl-one");
    await first.nextType("welcome");
    first.send("a");
    first.send("b");
    first.send("c");
    await first.waitClose(4000);

    const second = await connect("/ws/echo?nickname=rl-two");
    await second.nextType("welcome");
    second.send("still-allowed");
    const echo = await second.nextType("echo");
    expect(echo.json?.text).toBe("still-allowed");
  });
});
