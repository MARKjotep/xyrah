/**
 * P4b — chat over Rossa topics (`subManager.subscribe/broadcast`, `setAdmin`).
 *
 * Confirmed semantics (rossa@0.1.2):
 * - `subscribe()` joins the Bun topic; `broadcast()` calls `ws.publish`, which
 *   **excludes the publisher**, so the fixture sends the sender's own echo
 *   directly and fans out to everyone else.
 * - `join` carries the full member list from `WSSMAN.getMemberDetails(topic)`,
 *   which reads `ws.data.nickname` (set from `contextData.chatUser.nickname`).
 * - `isAdmin()` is advisory state only: publishing is never admin-gated by
 *   Rossa. Authorization must be implemented by the app (asserted here on the
 *   fixture's `admin-broadcast` command).
 * - Topic isolation is real Bun pub/sub: a socket in another topic receives
 *   nothing.
 */

import { afterAll, afterEach, beforeAll, describe, expect, test } from "bun:test";
import { WSSMAN } from "rossa";
import { startServer, type TestServer } from "../helpers/server";
import { WsProbe, wsApp, wsBase } from "../fixtures/ws-app";

const TOPIC = "room1";
const OTHER_TOPIC = "room2";

let server: TestServer;
let sockets: WsProbe[] = [];

beforeAll(async () => {
  server = await startServer(wsApp());
});

afterEach(async () => {
  for (const socket of sockets) socket.close();
  sockets = [];
  // Let the server run its close hooks + topic cleanup between tests.
  await Bun.sleep(250);
});

afterAll(async () => {
  await server.close();
});

async function join(topic: string, nickname: string, extra = ""): Promise<WsProbe> {
  const probe = await WsProbe.connect(
    `${wsBase(server.url)}/ws/chat?topic=${encodeURIComponent(topic)}&nickname=${nickname}${extra}`,
  );
  sockets.push(probe);
  const joined = await probe.nextType("joined");
  expect(joined.json?.nickname).toBe(nickname);
  expect(joined.json?.topic).toBe(topic);
  return probe;
}

describe("chat topics", () => {
  test("two clients exchange messages through the topic broadcast", async () => {
    const alice = await join(TOPIC, "alice");
    const bob = await join(TOPIC, "bob");

    // Alice sees Bob's join broadcast with both members.
    const joinEvent = await alice.nextType("join");
    expect(joinEvent.json?.nickname).toBe("bob");
    expect((joinEvent.json?.members ?? []).map((m: any) => m.nickname)).toEqual(["alice", "bob"]);

    // Alice -> topic: Alice gets her own echo + publish results, Bob the message.
    alice.send({ type: "say", message: "hello from alice" });
    const own = await alice.nextType("own");
    expect(own.json?.payload).toMatchObject({
      type: "message",
      from: "alice",
      message: "hello from alice",
    });
    expect(own.json?.results).toEqual([{ topic: TOPIC, status: "sent" }]);

    const bobInbox = await bob.nextType("message");
    expect(bobInbox.json).toMatchObject({ from: "alice", message: "hello from alice" });
    expect(typeof bobInbox.json?.id).toBe("string");

    // Bob -> topic: Alice receives it.
    bob.send({ type: "say", message: "hi alice" });
    const aliceInbox = await alice.nextType("message");
    expect(aliceInbox.json).toMatchObject({ from: "bob", message: "hi alice" });

    // Member list is identical for both clients.
    alice.send({ type: "members" });
    const members = await alice.nextType("members");
    expect(members.json?.topic).toBe(TOPIC);
    expect(members.json?.subscribed).toBe(true);
    expect(members.json?.admin).toBe(false);
    expect(members.json?.topics).toEqual([TOPIC]);
    expect((members.json?.members ?? []).map((m: any) => m.nickname).sort()).toEqual([
      "alice",
      "bob",
    ]);

    bob.send({ type: "members" });
    const bobMembers = await bob.nextType("members");
    expect(bobMembers.json?.members).toEqual(members.json?.members);

    // Close: Bob disconnects, Alice sees the leave with the reduced list.
    bob.close();
    const leave = await alice.nextType("leave", 4000);
    expect(leave.json?.nickname).toBe("bob");
    expect((leave.json?.members ?? []).map((m: any) => m.nickname)).toEqual(["alice"]);
  });

  test("a client in another topic receives nothing (topic isolation)", async () => {
    const carol = await join(OTHER_TOPIC, "carol");
    const alice = await join(TOPIC, "alice-2");

    // Drain join noise on both sides.
    carol.drainQueue();
    alice.drainQueue();

    alice.send({ type: "say", message: "room1 only" });
    await alice.nextType("own");
    expect((await carol.quiet(600)).map((m) => m.raw)).toEqual([]);

    // The non-subscriber is still connected and answers its own commands.
    carol.send({ type: "whoami" });
    const whoami = await carol.nextType("whoami");
    expect(whoami.json?.topic).toBe(OTHER_TOPIC);
    expect(whoami.json?.topics).toEqual([OTHER_TOPIC]);
    expect(WSSMAN.getUserTopics(String(whoami.json?.id))).toEqual([OTHER_TOPIC]);
  });

  test("admin controls are app-enforced: setAdmin/isAdmin gate the command", async () => {
    const member = await join(TOPIC, "member");
    const admin = await join(TOPIC, "admin-user", "&admin=1");
    admin.drainQueue();
    member.drainQueue();

    // Non-admin is rejected by the fixture (Rossa itself does not gate publish).
    member.send({ type: "admin-broadcast", message: "not allowed" });
    const rejected = await member.nextType("error");
    expect(rejected.json).toMatchObject({ reason: "not-admin" });

    // Admin broadcast reaches every other member of the topic.
    admin.send({ type: "admin-broadcast", message: "maintenance at noon" });
    const adminEcho = await admin.nextType("own");
    expect(adminEcho.json?.payload).toMatchObject({ type: "admin", from: "admin-user" });
    expect(adminEcho.json?.results).toEqual([{ topic: TOPIC, status: "sent" }]);

    const received = await member.nextType("admin");
    expect(received.json).toMatchObject({ from: "admin-user", message: "maintenance at noon" });

    // isAdmin is per (socket, topic) and survives message round-trips.
    admin.send({ type: "whoami" });
    const whoami = await admin.nextType("whoami");
    expect(whoami.json?.admin).toBe(true);
    expect(whoami.json?.subscribed).toBe(true);
  });
});
