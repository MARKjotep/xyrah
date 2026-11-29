/**
 * P4b WebSocket + SSE fixture app.
 *
 * One Rossa app exercising the surface listed in the plan:
 *
 * | Route            | Kind | Purpose                                                      |
 * | ---------------- | ---- | ------------------------------------------------------------ |
 * | `/ws/echo`       | WSS  | echo (text/JSON/`topic`), server-initiated close, `drain`    |
 * | `/ws/chat`       | WSS  | topic chat: join/members/say/publish/admin commands          |
 * | `/ws/ticker`     | WSS  | per-socket interval broadcaster                              |
 * | `/ws/limited`    | WSS  | topic with `maxClients: 1` (capacity rejection)              |
 * | `/ws/secure`     | WSS  | upgrade guard populating `contextData` from a Bearer JWT     |
 * | `/sse/tick`      | SSE  | `Methods.event` + `res.event.eStream` ticks with id/event    |
 * | `/sse/manual`    | SSE  | `res.event.readableStream` manual framing, then close        |
 * | `/sse/state`     | HTTP | observable SSE lifecycle counters (open/cancel/ticks)        |
 *
 * Runtime facts baked in here (probed against rossa@0.1.2):
 * - A `@wss` route's class decorators are guards that run **before** the
 *   upgrade; `ctx.data` becomes `Websocket.contextData` on the instance.
 * - `Websocket.close(code, reason)` is a *lifecycle hook* the runtime calls on
 *   disconnect. Closing from application code is `this.ws.close(code, reason)`.
 * - `manager.broadcast(topics, data)` is `ws.publish` (excludes the publisher)
 *   and returns `{ topic, status }[]` with `sent | dropped | oversize` (and
 *   `backpressured` when Bun reports `-1`).
 * - `maxClients` is enforced in `manager.subscribe()` (throws
 *   "Topic capacity reached"); there is no pre-upgrade rejection, so this
 *   fixture catches it and closes with `1008`.
 * - `maxPayloadSize` gates outbound publishes (`WSSMAN.isPayloadTooLarge`),
 *   not inbound client messages.
 * - `res.event.eStream` clamps its interval to >= 1000ms, always disables the
 *   request timeout, and emits `retry`, `id`, `event`, then `data` lines.
 */

import {
  JWTAuthService,
  Rossa,
  WSSMAN,
  Websocket,
  createGuard,
  route,
  sendError,
  use,
  wss,
  type ctx,
  type wssMessage,
} from "rossa";
import type { JwtRefreshTokenStore } from "rossa";

/** Secret shared with tests through `makeToken(..., { secret: WS_JWT_SECRET })`. */
export const WS_JWT_SECRET = "p4b-ws-fixture-secret";

/** Topic used by the chat suite; tests may pass `?topic=` to isolate. */
export const DEFAULT_CHAT_TOPIC = "room1";
/** Topic with `maxClients: 1`. */
export const LIMITED_TOPIC = "limited-room";
/** Topic with a small `maxPayloadSize` for oversize publishes. */
export const TINY_TOPIC = "tiny-room";

const TINY_MAX_PAYLOAD = 32;

/** Mutable counters exposed through `GET /sse/state`. */
const sseState = {
  opened: 0,
  cancelled: 0,
  active: 0,
  ticks: 0,
  lastFrameAt: 0,
};

function resetSseState(): void {
  sseState.opened = 0;
  sseState.cancelled = 0;
  sseState.active = 0;
  sseState.ticks = 0;
  sseState.lastFrameAt = 0;
}

function memoryRefreshStore(): JwtRefreshTokenStore {
  const tokens = new Set<string>();
  return {
    async initialize(): Promise<void> {},
    async save(token: string): Promise<void> {
      tokens.add(token);
    },
    async consume(token: string): Promise<boolean> {
      return tokens.delete(token);
    },
  };
}

const wsJwt = new JWTAuthService(memoryRefreshStore(), WS_JWT_SECRET);

interface Member {
  id: string;
  nickname: string;
  userId: unknown;
}

function membersOf(topic: string): Member[] {
  return WSSMAN.getMemberDetails(topic).map((member) => ({
    id: member.id,
    nickname: String(member.nickname ?? "anon"),
    userId: member.userId ?? null,
  }));
}

/** `?nickname=` (or a generated guest name) captured at upgrade time. */
const chatIdentity = createGuard(
  (c: ctx, next: () => Promise<Response> | Response) => {
    const raw = (c.url.searchParams.get("nickname") ?? "").trim().slice(0, 32);
    const nickname = raw.length > 0 ? raw : `guest-${Math.random().toString(36).slice(2, 8)}`;
    c.data.chatUser = { id: nickname, nickname };
    // `ctx.query` is a request getter; the WebSocket handler only sees
    // `contextData`, so the upgrade guard copies the parsed query onto it.
    c.data.query = Object.fromEntries(c.url.searchParams.entries());
    return next();
  },
  { id: "p4b-chat-identity" },
)();

/** Bearer JWT -> `contextData.jwtClaims` + `contextData.chatUser`. */
const requireJwt = createGuard(
  (c: ctx, next: () => Promise<Response> | Response) => {
    const header = c.req.headers.get("authorization") ?? "";
    const token = header.startsWith("Bearer ") ? header.slice(7).trim() : "";
    const claims = token ? wsJwt.verify(token) : null;
    if (!claims) return sendError({ code: 401, message: "Unauthorized" });
    c.data.jwtClaims = claims;
    const sub = typeof claims.sub === "string" ? claims.sub : "unknown";
    const name = typeof (claims as Record<string, unknown>).name === "string"
      ? String((claims as Record<string, unknown>).name)
      : sub;
    c.data.chatUser = { id: sub, nickname: name };
    return next();
  },
  { id: "p4b-ws-jwt" },
)();

function socketNickname(socket: Websocket): string {
  const data = socket.ws.data as { nickname?: unknown } | undefined;
  return String(data?.nickname ?? "anon");
}

/** Buffered outbound bytes tracked so `drain()` can prove it fired. */
interface BurstState {
  active: boolean;
  bytes: number;
  chunks: number;
  backpressured: boolean;
}

@wss("/ws/echo")
@use(chatIdentity)
class echoSocket extends Websocket {
  private burst: BurstState = { active: false, bytes: 0, chunks: 0, backpressured: false };

  open(): void {
    this.push({
      type: "welcome",
      id: this.manager.id,
      nickname: socketNickname(this),
      contextData: this.contextData,
      topics: WSSMAN.getUserTopics(this.manager.id),
    });
  }

  message({ text, json, topic }: wssMessage): void {
    const command = (json ?? {}) as Record<string, unknown>;

    if (command.type === "close") {
      const code = Number(command.code ?? 4000);
      const reason = typeof command.reason === "string" ? command.reason : "bye";
      // `close()` on the controller is the disconnect hook; closing the socket
      // itself is `this.ws.close(...)`.
      this.ws.close(code, reason);
      return;
    }

    if (command.type === "burst") {
      this.startBurst(Number(command.chunks ?? 512), Number(command.size ?? 65_536));
      return;
    }

    this.push({
      type: "echo",
      text,
      json: json ?? null,
      topic: topic ?? null,
      id: this.manager.id,
    });
  }

  drain(): void {
    if (!this.burst.active) return;
    this.burst.active = false;
    this.push({
      type: "drained",
      bytes: this.burst.bytes,
      chunks: this.burst.chunks,
      backpressured: this.burst.backpressured,
    });
  }

  /** Sends until Bun reports backpressure (-1) or the cap is hit. */
  private startBurst(chunks: number, size: number): void {
    const chunk = "x".repeat(Math.max(1, size));
    this.burst = { active: true, bytes: 0, chunks: 0, backpressured: false };
    for (let index = 0; index < chunks; index += 1) {
      const result = this.ws.send(chunk);
      this.burst.chunks += 1;
      this.burst.bytes += chunk.length;
      if (result === -1) {
        this.burst.backpressured = true;
        break;
      }
    }
    this.push({
      type: "burst-complete",
      bytes: this.burst.bytes,
      chunks: this.burst.chunks,
      backpressured: this.burst.backpressured,
    });
    if (!this.burst.backpressured) this.burst.active = false;
  }

  private push(payload: unknown): void {
    this.ws.send(JSON.stringify(payload));
  }
}

@wss("/ws/ticker")
class tickerSocket extends Websocket {
  private timer: ReturnType<typeof setInterval> | null = null;
  private seq = 0;

  open(): void {
    this.push({ type: "ready", id: this.manager.id, intervalMs: 250 });
    this.timer = setInterval(() => {
      this.seq += 1;
      this.push({ type: "tick", seq: this.seq, at: Date.now() });
    }, 250);
  }

  close(): void {
    if (this.timer !== null) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  message({ json }: wssMessage): void {
    if ((json as Record<string, unknown>).type === "stop") this.ws.close(1000, "stopped");
  }

  private push(payload: unknown): void {
    this.ws.send(JSON.stringify(payload));
  }
}

@wss("/ws/chat")
@use(chatIdentity)
class chatSocket extends Websocket {
  private topic = DEFAULT_CHAT_TOPIC;
  private nickname = "anon";
  private adminRequested = false;

  open(): void {
    this.nickname = socketNickname(this);
    const requested = querySource(this);
    this.topic = requested.topic;
    this.adminRequested = requested.admin;

    this.manager.subscribe(this.topic);
    if (this.adminRequested) this.manager.setAdmin(this.topic);

    // A newcomer must receive its own member list: Bun's `publish()` excludes
    // the publishing socket, so the join echo is sent directly.
    this.push({
      type: "joined",
      id: this.manager.id,
      nickname: this.nickname,
      topic: this.topic,
      admin: this.manager.isAdmin(this.topic),
      members: membersOf(this.topic),
      userId: (this.contextData.jwtClaims as { sub?: unknown } | undefined)?.sub ?? null,
    });

    this.manager.broadcast([this.topic], {
      type: "join",
      id: this.manager.id,
      nickname: this.nickname,
      members: membersOf(this.topic),
    });
  }

  message({ text, json }: wssMessage): void {
    const command = (json ?? {}) as Record<string, unknown>;
    const type = typeof command.type === "string" ? command.type : "say";

    switch (type) {
      case "say": {
        const message = typeof command.message === "string" ? command.message : text;
        const payload = {
          type: "message",
          from: this.nickname,
          id: this.manager.id,
          message: message.slice(0, 500),
          at: Date.now(),
        };
        const results = this.manager.broadcast([this.topic], payload);
        this.push({ type: "own", payload, results });
        return;
      }
      case "members": {
        this.push({
          type: "members",
          topic: this.topic,
          members: membersOf(this.topic),
          admin: this.manager.isAdmin(this.topic),
          subscribed: this.manager.isSubscribed(this.topic),
          topics: WSSMAN.getUserTopics(this.manager.id),
        });
        return;
      }
      case "publish": {
        // `topic` is consumed by the runtime parser (see `wssMessage`), so the
        // fixture takes an explicit topic list (or `channel`).
        const topics = Array.isArray(command.topics)
          ? command.topics.map(String)
          : [String(command.channel ?? this.topic)];
        const results = this.manager.broadcast(topics, command.payload ?? command);
        this.push({ type: "publish-result", results, topics });
        return;
      }
      case "admin-broadcast": {
        if (!this.manager.isAdmin(this.topic)) {
          this.push({ type: "error", reason: "not-admin", topic: this.topic });
          return;
        }
        const payload = {
          type: "admin",
          from: this.nickname,
          message: String(command.message ?? ""),
          at: Date.now(),
        };
        const results = this.manager.broadcast([this.topic], payload);
        this.push({ type: "own", payload, results });
        return;
      }
      case "whoami": {
        this.push({
          type: "whoami",
          id: this.manager.id,
          nickname: this.nickname,
          topic: this.topic,
          admin: this.manager.isAdmin(this.topic),
          subscribed: this.manager.isSubscribed(this.topic),
          topics: WSSMAN.getUserTopics(this.manager.id),
          contextData: this.contextData,
        });
        return;
      }
      case "leave": {
        this.ws.close(1000, "left");
        return;
      }
      default: {
        this.push({ type: "error", reason: "unknown-command", command: type });
      }
    }
  }

  close(): void {
    const members = membersOf(this.topic).filter((member) => member.id !== this.manager.id);
    this.manager.broadcast([this.topic], {
      type: "leave",
      id: this.manager.id,
      nickname: this.nickname,
      members,
    });
  }

  private push(payload: unknown): void {
    this.ws.send(JSON.stringify(payload));
  }
}

/** Reads `?topic=` / `?admin=1` from the upgrade URL. */
function querySource(socket: Websocket): { topic: string; admin: boolean } {
  const data = socket.ws.data as { contextData?: Record<string, unknown> } | undefined;
  const raw = data?.contextData?.query as Record<string, unknown> | undefined;
  const topic = typeof raw?.topic === "string" && raw.topic.length > 0
    ? raw.topic
    : DEFAULT_CHAT_TOPIC;
  return { topic, admin: raw?.admin === "1" || raw?.admin === "true" };
}

@wss("/ws/limited")
@use(chatIdentity)
class limitedSocket extends Websocket {
  open(): void {
    try {
      this.manager.subscribe(LIMITED_TOPIC);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      // `maxClients` is enforced at subscribe time, after the upgrade.
      this.ws.send(JSON.stringify({ type: "rejected", reason: message, topic: LIMITED_TOPIC }));
      this.ws.close(1008, message);
      return;
    }
    this.ws.send(
      JSON.stringify({
        type: "joined",
        id: this.manager.id,
        nickname: socketNickname(this),
        topic: LIMITED_TOPIC,
        members: membersOf(LIMITED_TOPIC),
      }),
    );
  }
}

@wss("/ws/secure")
@use(requireJwt)
class secureSocket extends Websocket {
  open(): void {
    this.ws.send(
      JSON.stringify({
        type: "hello",
        id: this.manager.id,
        nickname: socketNickname(this),
        contextData: this.contextData,
        topics: WSSMAN.getUserTopics(this.manager.id),
      }),
    );
  }

  message({ text, json }: wssMessage): void {
    this.ws.send(
      JSON.stringify({
        type: "echo",
        text,
        json: json ?? null,
        contextData: this.contextData,
        nickname: socketNickname(this),
      }),
    );
  }
}

@route("/sse/tick")
class sseTick {
  event({ res }: ctx): Response {
    const streamId = sseState.opened + 1;
    sseState.opened += 1;
    sseState.active += 1;
    let seq = 0;
    return res.event.eStream(
      () => {
        seq += 1;
        sseState.ticks += 1;
        sseState.lastFrameAt = Date.now();
        return {
          id: seq,
          event: "tick",
          retry: 2000,
          data: { streamId, tick: seq, at: Date.now() },
        };
      },
      {
        interval: 250,
        onCancel: () => {
          sseState.cancelled += 1;
          sseState.active = Math.max(0, sseState.active - 1);
        },
      },
    );
  }
}

@route("/sse/manual")
class sseManual {
  event({ res }: ctx): Response {
    sseState.opened += 1;
    sseState.active += 1;
    return res.event.readableStream(
      (controller: ReadableStreamDefaultController<unknown>) => {
        const encoder = new TextEncoder();
        controller.enqueue(encoder.encode("id: manual-1\nevent: ready\ndata: {\"phase\":\"ready\"}\n\n"));
        controller.enqueue(encoder.encode("id: manual-2\nevent: done\ndata: {\"phase\":\"done\"}\n\n"));
        controller.close();
      },
      () => {
        sseState.cancelled += 1;
        sseState.active = Math.max(0, sseState.active - 1);
      },
    );
  }
}

@route("/sse/state")
class sseStateRoute {
  get({ res }: ctx): Response {
    return res.json({ ok: true, state: { ...sseState } });
  }
}

/** Build a fresh P4b fixture app; tests start it with `startServer(wsApp())`. */
export function wsApp(): Rossa {
  const app = new Rossa();

  resetSseState();
  WSSMAN.setTopicConfig(LIMITED_TOPIC, { maxClients: 1 });
  WSSMAN.setTopicConfig(TINY_TOPIC, { maxPayloadSize: TINY_MAX_PAYLOAD });

  app.register(sseTick, sseManual, sseStateRoute);
  app.registerWSS(echoSocket, tickerSocket, chatSocket, limitedSocket, secureSocket);

  return app;
}

// ---------------------------------------------------------------------------
// Test client (Bun-native WebSocket) used by tests/ws/*.test.ts.
//
// Kept next to the app because `tests/ws/` is test-file-only and this needs to
// be imported by six suites. It holds no shared state: one probe per socket.
// ---------------------------------------------------------------------------

/** One received frame. Large payloads keep only their size (burst tests). */
export interface ProbedMessage {
  raw: string;
  json: Record<string, any> | null;
  size: number;
}

export interface ProbeClose {
  code: number;
  reason: string;
  wasClean: boolean;
}

interface Waiter {
  predicate: (message: ProbedMessage) => boolean;
  resolve: (message: ProbedMessage) => void;
}

const MAX_STORED_RAW = 4096;

/** Minimal promise-based wrapper around Bun's native `WebSocket` client. */
export class WsProbe {
  readonly ws: WebSocket;
  opened = false;
  closeInfo: ProbeClose | null = null;
  lastError: string | null = null;
  private queue: ProbedMessage[] = [];
  private waiters = new Set<Waiter>();
  private closeWaiters = new Set<(info: ProbeClose) => void>();

  private constructor(ws: WebSocket) {
    this.ws = ws;
    ws.onmessage = (event: MessageEvent) => {
      const raw = typeof event.data === "string" ? event.data : String(event.data ?? "");
      let json: Record<string, any> | null = null;
      // Burst frames are deliberately oversized filler: don't retain or parse.
      if (raw.length <= MAX_STORED_RAW) {
        try {
          const parsed = JSON.parse(raw);
          if (parsed && typeof parsed === "object") json = parsed as Record<string, any>;
        } catch {
          json = null;
        }
      }
      this.deliver({
        raw: raw.length <= MAX_STORED_RAW ? raw : "",
        json,
        size: raw.length,
      });
    };
    ws.onclose = (event: CloseEvent) => {
      this.closeInfo = {
        code: event.code,
        reason: event.reason ?? "",
        wasClean: event.wasClean ?? event.code !== 1006,
      };
      for (const resolve of this.closeWaiters) resolve(this.closeInfo);
      this.closeWaiters.clear();
    };
    ws.onerror = () => {
      this.lastError = "websocket error";
    };
  }

  /** Connect and resolve once `open` fires; rejects on error/close first. */
  static connect(
    url: string,
    options: { headers?: Record<string, string>; timeoutMs?: number } = {},
  ): Promise<WsProbe> {
    return new Promise<WsProbe>((resolve, reject) => {
      let ws: WebSocket;
      try {
        ws = options.headers
          ? new WebSocket(url, { headers: options.headers } as unknown as string[])
          : new WebSocket(url);
      } catch (error) {
        reject(error instanceof Error ? error : new Error(String(error)));
        return;
      }
      const probe = new WsProbe(ws);
      const timer = setTimeout(() => {
        try {
          ws.close();
        } catch {
          /* already closed */
        }
        reject(new Error(`WebSocket did not open within ${options.timeoutMs ?? 4000}ms (${url})`));
      }, options.timeoutMs ?? 4000);

      ws.onopen = () => {
        clearTimeout(timer);
        probe.opened = true;
        resolve(probe);
      };
      ws.onerror = () => {
        probe.lastError = "websocket error";
        clearTimeout(timer);
        reject(
          new Error(
            `WebSocket errored before open (${url}); close=${JSON.stringify(probe.closeInfo)}`,
          ),
        );
      };
      ws.onclose = (event: CloseEvent) => {
        probe.closeInfo = {
          code: event.code,
          reason: event.reason ?? "",
          wasClean: event.wasClean ?? event.code !== 1006,
        };
        for (const resolveClose of probe.closeWaiters) resolveClose(probe.closeInfo);
        probe.closeWaiters.clear();
        clearTimeout(timer);
        reject(
          new Error(
            `WebSocket closed before open (${url}): code=${event.code} reason=${event.reason ?? ""}`,
          ),
        );
      };
    });
  }

  send(payload: string | Record<string, unknown>): void {
    this.ws.send(typeof payload === "string" ? payload : JSON.stringify(payload));
  }

  /** Next queued/new message matching `predicate`, with a hard timeout. */
  next(
    predicate: (message: ProbedMessage) => boolean = () => true,
    timeoutMs = 4000,
  ): Promise<ProbedMessage> {
    const queuedIndex = this.queue.findIndex(predicate);
    if (queuedIndex !== -1) {
      const [message] = this.queue.splice(queuedIndex, 1);
      return Promise.resolve(message);
    }
    return new Promise<ProbedMessage>((resolve, reject) => {
      const waiter: Waiter = {
        predicate,
        resolve: (message) => {
          clearTimeout(timer);
          this.waiters.delete(waiter);
          resolve(message);
        },
      };
      const timer = setTimeout(() => {
        this.waiters.delete(waiter);
        reject(
          new Error(
            `Timed out after ${timeoutMs}ms waiting for a WebSocket message; ` +
              `queued=${JSON.stringify(this.queue.map((m) => m.raw.slice(0, 120)))} ` +
              `close=${JSON.stringify(this.closeInfo)}`,
          ),
        );
      }, timeoutMs);
      this.waiters.add(waiter);
    });
  }

  /** Convenience: wait for a JSON message whose `type` matches. */
  nextType(type: string, timeoutMs = 4000): Promise<ProbedMessage> {
    return this.next((message) => message.json?.type === type, timeoutMs);
  }

  /** Collect every message received during `windowMs` (bounded, never hangs). */
  quiet(windowMs = 500): Promise<ProbedMessage[]> {
    const collected: ProbedMessage[] = [];
    const waiter: Waiter = {
      predicate: () => true,
      resolve: (message) => collected.push(message),
    };
    this.waiters.add(waiter);
    return new Promise<ProbedMessage[]>((resolve) => {
      setTimeout(() => {
        this.waiters.delete(waiter);
        resolve(collected);
      }, windowMs);
    });
  }

  /** Drop everything currently queued. */
  drainQueue(): ProbedMessage[] {
    return this.queue.splice(0, this.queue.length);
  }

  waitClose(timeoutMs = 4000): Promise<ProbeClose> {
    if (this.closeInfo) return Promise.resolve(this.closeInfo);
    return new Promise<ProbeClose>((resolve, reject) => {
      const timer = setTimeout(() => {
        this.closeWaiters.delete(resolver);
        reject(new Error(`Timed out after ${timeoutMs}ms waiting for socket close`));
      }, timeoutMs);
      const resolver = (info: ProbeClose) => {
        clearTimeout(timer);
        resolve(info);
      };
      this.closeWaiters.add(resolver);
    });
  }

  close(): void {
    try {
      this.ws.close();
    } catch {
      /* already closing */
    }
  }

  private deliver(message: ProbedMessage): void {
    for (const waiter of [...this.waiters]) {
      if (waiter.predicate(message)) {
        waiter.resolve(message);
        return;
      }
    }
    this.queue.push(message);
  }
}

/** `http://127.0.0.1:port` -> `ws://127.0.0.1:port`. */
export function wsBase(serverUrl: string): string {
  return serverUrl.replace(/^http/, "ws");
}
