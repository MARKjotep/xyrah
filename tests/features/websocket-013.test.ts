/**
 * Rossa 0.1.3 runtime verification — WebSocket lifecycle and capacity.
 *
 * Verified against rossa 0.1.3 (Bun 1.4.4):
 * - `Websocket.capacityTopics(ctx)` is consulted **before** the HTTP upgrade.
 *   A full topic answers the handshake with `503` and the body
 *   `WebSocket topic capacity reached: <topic>`; no socket reaches `open`,
 *   the existing member is untouched, and the slot frees on disconnect.
 * - `Websocket.onClose(code, reason)` is the disconnect hook; it runs before
 *   `manager.cleanup()`, so the closing socket's subscriptions are still
 *   visible inside the hook.
 * - Subclasses that only override the deprecated `close(code, reason)` alias
 *   are still invoked (Rossa logs one deprecation line).
 * - `Websocket.terminate(code, reason)` is the application-side close path;
 *   the client observes the requested code/reason and `onClose` follows.
 * - `backpressured` remains a Bun `-1`-only publish status that app code
 *   cannot force; `tests/ws/publish-status.test.ts` already probes the
 *   reachable `sent`/`dropped`/`oversize` results on every run.
 */

import { afterAll, afterEach, beforeAll, describe, expect, test } from "bun:test";
import {
  Methods,
  Rossa,
  WSSMAN,
  Websocket,
  ctx,
  route,
  wss,
  type wssMessage,
} from "rossa";
import { startServer, type TestServer } from "../helpers/server";

const CAP_TOPIC = "verify-013-cap";
const LIFE_TOPIC = "verify-013-life";
const ALIAS_TOPIC = "verify-013-alias";

interface LifecycleRecord {
  hook: "onClose" | "close-alias";
  code: number;
  reason: string;
  topics: string[];
  members: number;
}

const lifecycle: LifecycleRecord[] = [];

@route("/ws/verify-state")
class VerifyStateRoute extends Methods {
  get(c: ctx): Response {
    return c.res.json({
      lifecycle: [...lifecycle],
      capMembers: WSSMAN.get(CAP_TOPIC).length,
      capFull: WSSMAN.isTopicFull(CAP_TOPIC),
      fullTopic: WSSMAN.findFullTopic([CAP_TOPIC]),
    });
  }
}

@wss("/ws/verify/capacity")
class CapacitySocket extends Websocket {
  capacityTopics(): string[] {
    return [CAP_TOPIC];
  }

  open(): void {
    this.manager.subscribe(CAP_TOPIC);
    this.ws.send(JSON.stringify({ type: "joined", id: this.manager.id }));
  }
}

@wss("/ws/verify/lifecycle")
class LifecycleSocket extends Websocket {
  open(): void {
    this.manager.subscribe(LIFE_TOPIC);
    this.ws.send(JSON.stringify({ type: "welcome", id: this.manager.id }));
  }

  message({ json }: wssMessage): void {
    if (json.type === "terminate") this.terminate(4002, "term");
    if (json.type === "terminate-default") this.terminate();
  }

  onClose(code: number, reason: string): void {
    lifecycle.push({
      hook: "onClose",
      code,
      reason,
      topics: WSSMAN.getUserTopics(this.manager.id),
      members: WSSMAN.get(LIFE_TOPIC).length,
    });
  }
}

@wss("/ws/verify/alias")
class AliasSocket extends Websocket {
  open(): void {
    this.manager.subscribe(ALIAS_TOPIC);
    this.ws.send(JSON.stringify({ type: "welcome", id: this.manager.id }));
  }

  close(code: number, reason: string): void {
    lifecycle.push({
      hook: "close-alias",
      code,
      reason,
      topics: WSSMAN.getUserTopics(this.manager.id),
      members: WSSMAN.get(ALIAS_TOPIC).length,
    });
  }
}

let server: TestServer;
const sockets: WebSocket[] = [];

beforeAll(async () => {
  WSSMAN.setTopicConfig(CAP_TOPIC, { maxClients: 1 });
  const app = new Rossa();
  app.register(VerifyStateRoute);
  app.registerWSS(CapacitySocket, LifecycleSocket, AliasSocket);
  server = await startServer(app);
});

afterEach(async () => {
  for (const socket of sockets) {
    try {
      socket.close();
    } catch {
      /* already closed */
    }
  }
  sockets.length = 0;
  await waitFor(
    () =>
      WSSMAN.get(CAP_TOPIC).length === 0 &&
      WSSMAN.get(LIFE_TOPIC).length === 0 &&
      WSSMAN.get(ALIAS_TOPIC).length === 0,
  );
});

afterAll(async () => {
  await server.close();
});

function wsUrl(path: string): string {
  return `${server.url.replace(/^http/, "ws")}${path}`;
}

/** Opens a socket and resolves once it is open. */
function openSocket(path: string): Promise<WebSocket> {
  return new Promise<WebSocket>((resolve, reject) => {
    const ws = new WebSocket(wsUrl(path));
    const timer = setTimeout(() => reject(new Error(`socket did not open: ${path}`)), 3000);
    ws.onopen = () => {
      clearTimeout(timer);
      sockets.push(ws);
      resolve(ws);
    };
    ws.onerror = () => {
      clearTimeout(timer);
      reject(new Error(`socket failed to open: ${path}`));
    };
  });
}

interface WsAttempt {
  opened: boolean;
  closeCode?: number;
  closeReason?: string;
}

/** Attempts an upgrade and resolves once it is open or has failed. */
function attemptOpen(path: string, timeoutMs = 3000): Promise<WsAttempt> {
  return new Promise<WsAttempt>((resolve) => {
    const ws = new WebSocket(wsUrl(path));
    let settled = false;
    const finish = (result: WsAttempt) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      try {
        ws.close();
      } catch {
        /* already closed */
      }
      resolve(result);
    };
    const timer = setTimeout(() => finish({ opened: false }), timeoutMs);
    ws.onopen = () => finish({ opened: true });
    ws.onerror = () => finish({ opened: false });
    ws.onclose = (event) =>
      finish({ opened: false, closeCode: event.code, closeReason: event.reason });
  });
}

async function waitFor(predicate: () => boolean, timeoutMs = 4000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (!predicate()) {
    if (Date.now() >= deadline) throw new Error("condition was not met before the timeout");
    await Bun.sleep(100);
  }
}

interface VerifyState {
  lifecycle: LifecycleRecord[];
  capMembers: number;
  capFull: boolean;
  fullTopic: string | null;
}

async function state(): Promise<VerifyState> {
  const res = await fetch(`${server.url}/ws/verify-state`);
  return (await res.json()) as VerifyState;
}

function closeEvent(ws: WebSocket): Promise<CloseEvent> {
  return new Promise<CloseEvent>((resolve) => {
    ws.onclose = (event) => resolve(event);
  });
}

describe("pre-upgrade maxClients rejection", () => {
  test("a full topic answers the handshake with 503 and keeps the member", async () => {
    const holder = await openSocket("/ws/verify/capacity");
    await waitFor(() => WSSMAN.get(CAP_TOPIC).length === 1);

    const before = await state();
    expect(before.capMembers).toBe(1);
    expect(before.capFull).toBe(true);
    expect(before.fullTopic).toBe(CAP_TOPIC);

    // The raw HTTP upgrade is refused before the handshake completes.
    const key = Buffer.from(crypto.getRandomValues(new Uint8Array(16))).toString("base64");
    const res = await fetch(`${server.url}/ws/verify/capacity`, {
      headers: {
        connection: "Upgrade",
        upgrade: "websocket",
        "sec-websocket-key": key,
        "sec-websocket-version": "13",
      },
    });
    expect(res.status).toBe(503);
    expect(await res.text()).toBe(`WebSocket topic capacity reached: ${CAP_TOPIC}`);

    // A client-level attempt also never opens: the rejection precedes `open`.
    const second = await attemptOpen("/ws/verify/capacity");
    expect(second).toMatchObject({ opened: false });

    // The holder is unaffected; the rejected upgrades never joined the topic.
    expect((await state()).capMembers).toBe(1);
    expect(holder.readyState).toBe(WebSocket.OPEN);
  });

  test("the slot frees after the member disconnects", async () => {
    await waitFor(() => WSSMAN.get(CAP_TOPIC).length === 0);

    const third = await openSocket("/ws/verify/capacity");
    await waitFor(() => WSSMAN.get(CAP_TOPIC).length === 1);
    expect((await state()).capFull).toBe(true);

    third.close();
    await waitFor(() => WSSMAN.get(CAP_TOPIC).length === 0);
    expect((await state()).capFull).toBe(false);
  });
});

describe("Websocket lifecycle hooks", () => {
  test("terminate(code, reason) closes the client and runs onClose before cleanup", async () => {
    const before = (await state()).lifecycle.length;
    const socket = await openSocket("/ws/verify/lifecycle");
    await waitFor(() => WSSMAN.get(LIFE_TOPIC).length === 1);

    const closed = closeEvent(socket);
    socket.send(JSON.stringify({ type: "terminate" }));
    const event = await closed;
    expect(event.code).toBe(4002);
    expect(event.reason).toBe("term");

    await waitFor(() => lifecycle.length > before);
    const record = lifecycle.at(-1)!;
    expect(record).toMatchObject({
      hook: "onClose",
      code: 4002,
      reason: "term",
      members: 1,
    });
    // The hook still sees the subscription: cleanup runs afterwards.
    expect(record.topics).toContain(LIFE_TOPIC);

    await waitFor(() => WSSMAN.get(LIFE_TOPIC).length === 0);
  });

  test("terminate() defaults to a normal 1000 close", async () => {
    const socket = await openSocket("/ws/verify/lifecycle");
    await waitFor(() => WSSMAN.get(LIFE_TOPIC).length === 1);

    const closed = closeEvent(socket);
    socket.send(JSON.stringify({ type: "terminate-default" }));
    const event = await closed;
    expect(event.code).toBe(1000);
    await waitFor(() => WSSMAN.get(LIFE_TOPIC).length === 0);
  });

  test("the deprecated close() alias still runs when it is the only override", async () => {
    const before = lifecycle.length;
    const socket = await openSocket("/ws/verify/alias");
    await waitFor(() => WSSMAN.get(ALIAS_TOPIC).length === 1);

    const closed = closeEvent(socket);
    socket.close(4001, "alias-out");
    const event = await closed;
    expect(event.code).toBe(4001);

    await waitFor(() => lifecycle.length > before);
    const record = lifecycle.at(-1)!;
    expect(record).toMatchObject({ hook: "close-alias", code: 4001, reason: "alias-out" });
    expect(record.topics).toContain(ALIAS_TOPIC);
  });

  test("backpressured stays a Bun-only publish status (documented, not app-reachable)", () => {
    // `broadcastToTopics` maps `0`/`-1`/`>0`; only `ws.send()` can force `-1`
    // (see the drain probe in tests/ws/echo-lifecycle.test.ts). App code can
    // observe `sent`/`dropped`/`oversize`, so the union's fourth member is
    // documented rather than exercised here.
    expect(WSSMAN.isPayloadTooLarge("verify-013-unknown", 65_536)).toBe(false);
    expect(WSSMAN.isPayloadTooLarge("verify-013-unknown", 65_537)).toBe(true);
  });
});
