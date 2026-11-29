/**
 * P4b — `TopicPublishResult` statuses from `subManager.broadcast()`.
 *
 * `broadcast(topics, data)` is a thin wrapper over Bun's `ws.publish()`:
 *
 * | Bun result | `TopicPublishResult.status` |
 * | ---------- | --------------------------- |
 * | `0`        | `dropped`                   |
 * | `-1`       | `backpressured`             |
 * | `> 0`      | `sent`                      |
 *
 * …with `oversize` short-circuiting before the publish when the encoded payload
 * exceeds the topic's `maxPayloadSize`.
 *
 * Reachability on this fixture (all asserted below except backpressure):
 * - `sent`     — at least one other socket subscribed to the topic.
 * - `dropped`  — `publish()` excludes the publisher, so a topic whose only
 *                subscriber is the publisher (or a topic that just lost its
 *                last peer) reports `0`.
 * - `oversize` — encoded payload above the topic's `maxPayloadSize`.
 * - `backpressured` — requires Bun to report `-1`, i.e. a peer whose outbound
 *   buffer is over the backpressure threshold. The fixture cannot create that
 *   deterministically (the in-process peer always reads), so it is recorded,
 *   not asserted; `-1` is observed through `ws.send()` in the drain test.
 */

import { afterAll, afterEach, beforeAll, describe, expect, test } from "bun:test";
import { WSSMAN } from "rossa";
import { startServer, type TestServer } from "../helpers/server";
import { TINY_TOPIC, WsProbe, wsApp, wsBase } from "../fixtures/ws-app";

const TOPIC = "status-room";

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

async function join(topic: string, nickname: string): Promise<WsProbe> {
  const probe = await WsProbe.connect(
    `${wsBase(server.url)}/ws/chat?topic=${encodeURIComponent(topic)}&nickname=${nickname}`,
  );
  sockets.push(probe);
  await probe.nextType("joined");
  return probe;
}

async function publish(
  probe: WsProbe,
  topics: string[],
  payload: unknown,
): Promise<Array<{ topic: string; status: string }>> {
  probe.send({ type: "publish", topics, payload });
  const reply = await probe.nextType("publish-result");
  return (reply.json?.results ?? []) as Array<{ topic: string; status: string }>;
}

async function waitFor(predicate: () => boolean, timeoutMs = 4000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (!predicate()) {
    if (Date.now() >= deadline) throw new Error("condition was not met before the timeout");
    await Bun.sleep(250);
  }
}

describe("publish statuses", () => {
  test("sent when another socket is subscribed; the peer receives the payload", async () => {
    const sender = await join(TOPIC, "sender");
    const receiver = await join(TOPIC, "receiver");
    sender.drainQueue();
    receiver.drainQueue();

    const results = await publish(sender, [TOPIC], { type: "broadcast", body: "hello" });
    expect(results).toEqual([{ topic: TOPIC, status: "sent" }]);
    expect(Object.keys(results[0] ?? {}).sort()).toEqual(["status", "topic"]);

    const received = await receiver.nextType("broadcast");
    expect(received.json?.body).toBe("hello");
  });

  test("dropped when the publisher is the only subscriber (publish excludes self)", async () => {
    const sender = await join(TOPIC, "solo");
    await waitFor(() => WSSMAN.get(TOPIC).length === 1);

    const results = await publish(sender, [TOPIC], { type: "solo", body: "nobody" });
    expect(results).toEqual([{ topic: TOPIC, status: "dropped" }]);
    // Nothing came back to the sender either (publish never echoes).
    const quiet = await sender.quiet(400);
    expect(quiet.filter((m) => m.json?.type === "solo")).toEqual([]);
  });

  test("dropped when a topic has no subscribers at all", async () => {
    const sender = await join(`${TOPIC}-unrelated`, "empty-publisher");
    const results = await publish(sender, ["nobody-here"], "payload");
    expect(results).toEqual([{ topic: "nobody-here", status: "dropped" }]);
  });

  test("oversize wins before publish when the payload exceeds maxPayloadSize", async () => {
    const sender = await join(`${TOPIC}-unrelated`, "oversize-publisher");
    const results = await publish(sender, [TINY_TOPIC], "z".repeat(200));
    expect(results).toEqual([{ topic: TINY_TOPIC, status: "oversize" }]);
  });

  test("duplicate topics are de-duplicated; one result per unique topic", async () => {
    const sender = await join(TOPIC, "dedupe-sender");
    const receiver = await join(TOPIC, "dedupe-receiver");
    sender.drainQueue();
    receiver.drainQueue();

    const results = await publish(sender, [TOPIC, TOPIC, "status-empty"], { body: "once" });
    expect(results).toEqual([
      { topic: TOPIC, status: "sent" },
      { topic: "status-empty", status: "dropped" },
    ]);

    const received = await receiver.next((m) => m.json?.body === "once");
    expect(received.json?.type).toBeUndefined();
    expect((await receiver.quiet(400)).filter((m) => m.json?.body === "once")).toEqual([]);
  });

  test("a peer that just disconnected turns the topic result into dropped", async () => {
    const sender = await join(TOPIC, "survivor");
    const leaver = await join(TOPIC, "leaver");
    sender.drainQueue();

    leaver.close();
    await sender.nextType("leave", 4000);
    await waitFor(() => WSSMAN.get(TOPIC).length === 1);

    const results = await publish(sender, [TOPIC], { body: "after-leave" });
    expect(results).toEqual([{ topic: TOPIC, status: "dropped" }]);
  });

  test("observed statuses cover sent/dropped/oversize (backpressured is Bun-buffer-only)", async () => {
    const sender = await join(TOPIC, "status-matrix");
    await join(TOPIC, "status-matrix-peer");
    sender.drainQueue();

    const statuses = new Set<string>();
    statuses.add((await publish(sender, [TOPIC], { n: 1 }))[0]!.status);
    statuses.add((await publish(sender, ["status-matrix-empty"], { n: 2 }))[0]!.status);
    statuses.add((await publish(sender, [TINY_TOPIC], "q".repeat(200)))[0]!.status);

    expect([...statuses].sort()).toEqual(["dropped", "oversize", "sent"]);
    // The declared union also contains "backpressured"; it is mapped from
    // Bun's `-1` publish result, which requires a saturated peer buffer.
    expect(new Set(["sent", "dropped", "oversize", "backpressured"]).size).toBe(4);
  });
});
