/**
 * rossa 0.1.5 WebSocket/request probes.
 *
 * The production app deliberately does **not** adopt automatic presence or
 * history: both would add frames to the pinned lab-chat wire contract
 * (`type: "join" | "leave" | "history"`). This fixture verifies the 0.1.5
 * surface on its own topics instead:
 *
 * - `WssConfig.presence` emits `{ type, topic, member, members }` join/leave
 *   frames (to the joining socket too), honours per-event switches, and adds
 *   nothing when the topic has no presence config.
 * - `WssConfig.history` persists accepted broadcast frames through a
 *   `TopicHistoryStore` and replays them oldest → newest on join with `limit`.
 * - `manager.members(topic)` returns typed `{ id, nickname, userId? }` rows.
 * - `Websocket<TData, TIdentity>` exposes the guard identity as `this.user`
 *   and the handshake query as `this.query`.
 * - `req.autoBody()` picks json/form/text/empty by content type and falls back
 *   to text for malformed JSON.
 *
 * Topics are namespaced (`rossa015-*`) so the shared `WSSMAN` config cannot
 * collide with the P4b fixture or the lab chat.
 */

import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import {
  DEFAULT_TOPIC_HISTORY_LIMIT,
  Methods,
  Rossa,
  WSSMAN,
  Websocket,
  createGuard,
  route,
  use,
  wss,
  type TopicHistoryStore,
  type ctx,
} from "rossa";
import { makeClient, type TestClient } from "../helpers/client";
import { startServer, type TestServer } from "../helpers/server";
import { WsProbe, wsBase } from "../fixtures/ws-app";

const PRESENCE_TOPIC = "rossa015-presence";
const PRESENCE_LEAVE_ONLY_TOPIC = "rossa015-presence-leave-only";
const PLAIN_TOPIC = "rossa015-plain";
const HISTORY_TOPIC = "rossa015-history";
const HISTORY_LIMIT = 3;

/** Per-topic in-memory `TopicHistoryStore`; cleared between tests. */
interface MemoryHistory extends TopicHistoryStore {
  frames: Map<string, unknown[]>;
  clear(): void;
}

function memoryHistory(): MemoryHistory {
  const frames = new Map<string, unknown[]>();
  return {
    frames,
    clear() {
      frames.clear();
    },
    save(topic, frame) {
      const list = frames.get(topic) ?? [];
      list.push(frame);
      frames.set(topic, list);
    },
    async recent(topic, limit) {
      return (frames.get(topic) ?? []).slice(-limit);
    },
  };
}

const historyStore = memoryHistory();

interface ChatIdentity {
  id: string;
  nickname: string;
}

/** `?nickname=` -> `contextData.chatUser`, the shape `this.user` resolves. */
const chatIdentity = createGuard(
  (c: ctx, next: () => Promise<Response> | Response) => {
    const raw = (c.url.searchParams.get("nickname") ?? "").trim().slice(0, 32);
    const nickname = raw.length > 0 ? raw : `guest-${Math.random().toString(36).slice(2, 8)}`;
    c.data.chatUser = { id: nickname, nickname };
    return next();
  },
  { id: "rossa015-identity" },
)();

/** Topic from `?topic=`, readable through the typed `this.query` getter. */
function topicOf(socket: Websocket<Record<string, never>, ChatIdentity>, fallback: string): string {
  const requested = socket.query.get("topic") ?? "";
  return requested.length > 0 ? requested : fallback;
}

@wss("/ws015/presence")
@use(chatIdentity)
class presenceSocket extends Websocket<Record<string, never>, ChatIdentity> {
  private topic = PLAIN_TOPIC;

  open(): void {
    this.topic = topicOf(this, PLAIN_TOPIC);
    this.manager.subscribe(this.topic);
  }

  message({ json }: { text: string; json: Record<string, unknown> }): void {
    if (json.type !== "members") return;
    this.ws.send(
      JSON.stringify({
        type: "members",
        nickname: this.user.nickname,
        members: this.manager.members(this.topic),
      }),
    );
  }
}

@wss("/ws015/history")
@use(chatIdentity)
class historySocket extends Websocket<Record<string, never>, ChatIdentity> {
  open(): void {
    this.manager.subscribe(HISTORY_TOPIC);
  }

  message({ json }: { text: string; json: Record<string, unknown> }): void {
    if (json.type !== "send") return;
    this.manager.broadcast([HISTORY_TOPIC], {
      type: "message",
      from: this.user.nickname,
      seq: json.seq,
      text: json.text,
    });
  }
}

/** Serialize an autoBody result without assuming a FormData/object shape. */
function bodyFacts(body: unknown): unknown {
  if (body instanceof FormData) return Object.fromEntries(body.entries());
  return body;
}

@route("/ws015/auto-body")
class autoBodyRoute extends Methods {
  async post(c: ctx): Promise<Response> {
    const { body, parsedWith } = await c.req.autoBody();
    return c.res.json({ body: bodyFacts(body), parsedWith });
  }
}

function ws015App(): Rossa {
  WSSMAN.setTopicConfig(PRESENCE_TOPIC, { presence: true });
  // Selective presence: leave frames only, no join frames.
  WSSMAN.setTopicConfig(PRESENCE_LEAVE_ONLY_TOPIC, { presence: { join: false } });
  WSSMAN.setTopicConfig(PLAIN_TOPIC, {});
  WSSMAN.setTopicConfig(HISTORY_TOPIC, {
    history: { store: historyStore, limit: HISTORY_LIMIT },
  });

  const app = new Rossa();
  app.register(autoBodyRoute);
  app.registerWSS(presenceSocket, historySocket);
  return app;
}

let app: Rossa;
let server: TestServer;
let client: TestClient;
let sockets: WsProbe[] = [];

beforeAll(async () => {
  app = ws015App();
  server = await startServer(app);
  client = makeClient(server.url);
});

beforeEach(() => {
  historyStore.clear();
});

afterEach(async () => {
  for (const socket of sockets) socket.close();
  sockets = [];
  await Bun.sleep(200);
});

afterAll(async () => {
  await server.close();
});

async function connect(path: string, nickname: string): Promise<WsProbe> {
  const separator = path.includes("?") ? "&" : "?";
  const probe = await WsProbe.connect(
    `${wsBase(server.url)}/ws015/${path}${separator}nickname=${encodeURIComponent(nickname)}`,
  );
  sockets.push(probe);
  return probe;
}

describe("presence frames", () => {
  test("join and leave frames carry topic, member, and the member list", async () => {
    const alice = await connect(`presence?topic=${PRESENCE_TOPIC}`, "alice-p");
    const aliceJoin = await alice.nextType("join");
    expect(aliceJoin.json).toMatchObject({
      type: "join",
      topic: PRESENCE_TOPIC,
      member: { nickname: "alice-p", userId: "alice-p" },
    });
    expect(typeof aliceJoin.json?.member.id).toBe("string");
    expect(aliceJoin.json?.members.map((member: any) => member.nickname)).toEqual(["alice-p"]);

    const bob = await connect(`presence?topic=${PRESENCE_TOPIC}`, "bob-p");
    const bobJoin = await bob.nextType("join");
    expect(bobJoin.json?.member.nickname).toBe("bob-p");
    expect(bobJoin.json?.members.map((member: any) => member.nickname)).toEqual([
      "alice-p",
      "bob-p",
    ]);

    const aliceSeesBob = await alice.nextType("join");
    expect(aliceSeesBob.json?.member.nickname).toBe("bob-p");
    expect(aliceSeesBob.json?.members).toHaveLength(2);

    bob.close();
    const leave = await alice.nextType("leave");
    expect(leave.json).toMatchObject({
      type: "leave",
      topic: PRESENCE_TOPIC,
      member: { nickname: "bob-p", userId: "bob-p" },
    });
    expect(leave.json?.members.map((member: any) => member.nickname)).toEqual(["alice-p"]);
  });

  test("presence switches suppress join but keep leave", async () => {
    const alice = await connect(`presence?topic=${PRESENCE_LEAVE_ONLY_TOPIC}`, "alice-l");
    expect(await alice.quiet(300)).toEqual([]);

    const bob = await connect(`presence?topic=${PRESENCE_LEAVE_ONLY_TOPIC}`, "bob-l");
    expect(await bob.quiet(300)).toEqual([]);
    expect(await alice.quiet(100)).toEqual([]);

    bob.close();
    const leave = await alice.nextType("leave");
    expect(leave.json).toMatchObject({ type: "leave", member: { nickname: "bob-l" } });
    expect(leave.json?.members.map((member: any) => member.nickname)).toEqual(["alice-l"]);
  });

  test("a topic without presence config emits no extra frames", async () => {
    const quiet = await connect(`presence?topic=${PLAIN_TOPIC}`, "quiet-p");
    expect(await quiet.quiet(300)).toEqual([]);

    quiet.send({ type: "members" });
    const members = await quiet.nextType("members");
    expect(members.json?.members).toEqual([
      { id: expect.any(String), nickname: "quiet-p", userId: "quiet-p" },
    ]);
  });

  test("manager.members(topic) returns typed { id, nickname, userId? } rows", async () => {
    const alice = await connect(`presence?topic=${PRESENCE_TOPIC}`, "alice-m");
    await alice.nextType("join");
    const bob = await connect(`presence?topic=${PRESENCE_TOPIC}`, "bob-m");
    await bob.nextType("join");
    await alice.nextType("join");

    alice.send({ type: "members" });
    const frame = await alice.nextType("members");
    const members = frame.json?.members as Array<Record<string, unknown>>;
    expect(members.map((member) => member.nickname)).toEqual(["alice-m", "bob-m"]);
    for (const member of members) {
      expect(typeof member.id).toBe("string");
      expect(typeof member.nickname).toBe("string");
      expect(typeof member.userId).toBe("string");
    }
  });
});

describe("topic history", () => {
  test("persists accepted frames and replays the newest limit oldest → newest", async () => {
    expect(DEFAULT_TOPIC_HISTORY_LIMIT).toBe(50);

    const alice = await connect("history", "alice-h");
    for (let seq = 1; seq <= 4; seq += 1) {
      alice.send({ type: "send", seq, text: `m${seq}` });
    }
    // Let the runtime process the broadcasts before the next join replays.
    await Bun.sleep(150);
    expect(historyStore.frames.get(HISTORY_TOPIC)).toHaveLength(4);

    const bob = await connect("history", "bob-h");
    const replayed = [
      await bob.nextType("message"),
      await bob.nextType("message"),
      await bob.nextType("message"),
    ];
    expect(replayed.map((message) => message.json?.seq)).toEqual([2, 3, 4]);
    expect(replayed.map((message) => message.json?.text)).toEqual(["m2", "m3", "m4"]);
    // Replayed frames are the stored payloads, without an injected marker.
    expect(replayed[0]?.json?.replay).toBeUndefined();
    expect(replayed[0]?.json?.from).toBe("alice-h");
  });

  test("a later joiner replays the whole retained backlog in order", async () => {
    const alice = await connect("history", "alice-h2");
    for (let seq = 1; seq <= 2; seq += 1) {
      alice.send({ type: "send", seq, text: `n${seq}` });
    }
    await Bun.sleep(150);

    const bob = await connect("history", "bob-h2");
    expect((await bob.nextType("message")).json?.seq).toBe(1);
    expect((await bob.nextType("message")).json?.seq).toBe(2);
  });
});

describe("req.autoBody()", () => {
  test("application/json is parsed into object facts", async () => {
    const res = await client.post("/ws015/auto-body", { hello: "world" });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      body: { hello: "world" },
      parsedWith: "json",
    });
  });

  test("`+json` suffixes use the JSON branch", async () => {
    const res = await client.post("/ws015/auto-body", '{"a":1}', {
      headers: { "content-type": "application/ld+json" },
    });
    expect(await res.json()).toEqual({ body: { a: 1 }, parsedWith: "json" });
  });

  test("malformed JSON falls back to raw text instead of throwing", async () => {
    const res = await client.post("/ws015/auto-body", "{not json", {
      headers: { "content-type": "application/json" },
    });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ body: "{not json", parsedWith: "text" });
  });

  test("plain text, form, and empty bodies report their own discriminators", async () => {
    const text = await client.post("/ws015/auto-body", "hello", {
      headers: { "content-type": "text/plain" },
    });
    expect(await text.json()).toEqual({ body: "hello", parsedWith: "text" });

    const form = await client.post("/ws015/auto-body", new URLSearchParams({ a: "1" }), {
      headers: { "content-type": "application/x-www-form-urlencoded" },
    });
    expect(await form.json()).toEqual({ body: { a: "1" }, parsedWith: "form" });

    const empty = await client.post("/ws015/auto-body");
    expect(await empty.json()).toEqual({ body: null, parsedWith: "empty" });
  });
});
