/**
 * P4b / rossa 0.1.3 — SSE via `Methods.event` and `res.event.{eStream,readableStream}`.
 *
 * Confirmed semantics (rossa@0.1.3):
 * - SSE is selected by the request's `Accept: text/event-stream` header, not by
 *   the method: `processRouter` maps that GET to the `EVENT` handler. Without
 *   the header, an SSE-only route answers `404` (lab routes get around this by
 *   also implementing `get()`).
 * - `eStream` clamps its interval to **>= 1000 ms**, writes `retry`, `id`,
 *   `event`, then `data` lines, disables Bun's request timeout, and invokes
 *   `onCancel` when the client goes away.
 * - Responses carry `content-type: text/event-stream`, `cache-control:
 *   no-cache` and `connection: keep-alive`.
 * - Frames are `field: value` lines terminated by a blank line; `data` is
 *   JSON-encoded for object payloads.
 * - Streams are identity-encoded: `Content-Encoding` is **omitted** even when
 *   the client advertises `gzip`/`br`, so Bun `fetch` and browsers decode the
 *   frames without an `Accept-Encoding: identity` override (0.1.3,
 *   `rossa-bug.md` B4 fixed).
 */

import { afterAll, afterEach, beforeAll, describe, expect, test } from "bun:test";
import { startServer, type TestServer } from "../helpers/server";
import { wsApp } from "../fixtures/ws-app";

interface SseFrame {
  id?: string;
  event?: string;
  retry?: string;
  data: string;
}

interface SseState {
  opened: number;
  cancelled: number;
  active: number;
  ticks: number;
  lastFrameAt: number;
}

let server: TestServer;
const cleanups: Array<() => Promise<void> | void> = [];

beforeAll(async () => {
  server = await startServer(wsApp());
});

afterEach(async () => {
  for (const cleanup of cleanups.splice(0)) await cleanup();
  await Bun.sleep(250);
});

afterAll(async () => {
  await server.close();
});

function withTimeout<T>(promise: Promise<T>, ms: number, label: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(label)), ms);
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (error) => {
        clearTimeout(timer);
        reject(error);
      },
    );
  });
}

function parseFrame(block: string): SseFrame {
  const frame: SseFrame = { data: "" };
  const dataLines: string[] = [];
  for (const line of block.split("\n")) {
    if (line.length === 0 || line.startsWith(":")) continue;
    const separator = line.indexOf(":");
    const field = separator === -1 ? line : line.slice(0, separator);
    const value = separator === -1 ? "" : line.slice(separator + 1).replace(/^ /, "");
    if (field === "data") dataLines.push(value);
    else if (field === "id") frame.id = value;
    else if (field === "event") frame.event = value;
    else if (field === "retry") frame.retry = value;
  }
  frame.data = dataLines.join("\n");
  return frame;
}

async function readFrames(
  reader: ReadableStreamDefaultReader<Uint8Array>,
  count: number,
  timeoutMs = 10_000,
): Promise<SseFrame[]> {
  const decoder = new TextDecoder();
  const frames: SseFrame[] = [];
  let buffer = "";
  while (frames.length < count) {
    const chunk = await withTimeout(
      reader.read(),
      timeoutMs,
      `SSE: timed out after ${timeoutMs}ms waiting for frame ${frames.length + 1}`,
    );
    if (chunk.done) break;
    buffer += decoder.decode(chunk.value, { stream: true });
    let boundary = buffer.indexOf("\n\n");
    while (boundary !== -1) {
      frames.push(parseFrame(buffer.slice(0, boundary)));
      buffer = buffer.slice(boundary + 2);
      boundary = buffer.indexOf("\n\n");
    }
  }
  return frames;
}

function openSse(path: string, signal?: AbortSignal): Promise<Response> {
  // 0.1.3: SSE responses are identity-encoded, so the client may advertise
  // gzip/br like a browser does. No `accept-encoding: identity` workaround.
  return fetch(`${server.url}${path}`, {
    headers: { accept: "text/event-stream" },
    signal,
  });
}

async function readState(): Promise<SseState> {
  const res = await fetch(`${server.url}/sse/state`);
  const body = (await res.json()) as { state: SseState };
  return body.state;
}

async function waitFor(
  predicate: () => Promise<boolean>,
  timeoutMs = 6000,
): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (!(await predicate())) {
    if (Date.now() >= deadline) throw new Error("SSE condition was not met before the timeout");
    await Bun.sleep(250);
  }
}

describe("SSE", () => {
  test("the tick stream has the SSE headers and id/event/data frames", async () => {
    const controller = new AbortController();
    const res = await openSse("/sse/tick", controller.signal);
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("text/event-stream");
    expect(res.headers.get("cache-control")).toBe("no-cache");
    expect(res.headers.get("connection")).toBe("keep-alive");
    // Streams are identity-encoded: no negotiated `Content-Encoding`.
    expect(res.headers.get("content-encoding")).toBeNull();

    const reader = res.body!.getReader();
    cleanups.push(async () => {
      controller.abort();
      await reader.cancel().catch(() => undefined);
    });

    const frames = await readFrames(reader, 2);
    expect(frames).toHaveLength(2);

    for (const [index, frame] of frames.entries()) {
      expect(frame.event).toBe("tick");
      expect(frame.id).toBe(String(index + 1));
      expect(frame.retry).toBe("2000");
      const data = JSON.parse(frame.data) as { tick: number; streamId: number; at: number };
      expect(data.tick).toBe(index + 1);
      expect(typeof data.streamId).toBe("number");
      expect(typeof data.at).toBe("number");
    }

    // `eStream` clamps the interval to >= 1000 ms even though the fixture asks
    // for 250 ms: consecutive heartbeat frames are about a second apart.
    const first = JSON.parse(frames[0]!.data) as { at: number };
    const second = JSON.parse(frames[1]!.data) as { at: number };
    expect(second.at - first.at).toBeGreaterThanOrEqual(900);
  });

  test("an SSE-only route is 404 without the accept header (EVENT routing)", async () => {
    const plain = await fetch(`${server.url}/sse/tick`);
    expect(plain.status).toBe(404);
    await plain.body?.cancel();
  });

  test("SSE streams omit Content-Encoding and decode with advertised gzip/br", async () => {
    // Bun's fetch sends `accept-encoding: gzip, deflate, br` by default. The
    // stream is plain text, so any advertised encoding would make the client's
    // decoder reject the body (the 0.1.2 bug). 0.1.3 omits the header.
    const res = await fetch(`${server.url}/sse/manual`, {
      headers: { accept: "text/event-stream" },
    });
    expect(res.status).toBe(200);
    expect(res.headers.get("content-encoding")).toBeNull();

    const body = await res.text();
    expect(body).toContain('id: manual-1');
    expect(body).toContain('"phase":"ready"');
    expect(body).toContain('"phase":"done"');
  });

  test("readableStream frames are delivered verbatim and the stream ends", async () => {
    const res = await openSse("/sse/manual");
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("text/event-stream");

    const body = await withTimeout(res.text(), 8000, "manual SSE body timeout");
    const blocks = body.split("\n\n").filter((block) => block.trim().length > 0);
    const frames = blocks.map(parseFrame);
    expect(frames).toHaveLength(2);
    expect(frames[0]).toMatchObject({ id: "manual-1", event: "ready", data: '{"phase":"ready"}' });
    expect(frames[1]).toMatchObject({ id: "manual-2", event: "done", data: '{"phase":"done"}' });
  });

  test("two concurrent clients each receive their own frames", async () => {
    const before = await readState();
    const first = new AbortController();
    const second = new AbortController();
    const [firstRes, secondRes] = await Promise.all([
      openSse("/sse/tick", first.signal),
      openSse("/sse/tick", second.signal),
    ]);
    const firstReader = firstRes.body!.getReader();
    const secondReader = secondRes.body!.getReader();
    cleanups.push(async () => {
      first.abort();
      second.abort();
      await Promise.all([
        firstReader.cancel().catch(() => undefined),
        secondReader.cancel().catch(() => undefined),
      ]);
    });

    const [firstFrames, secondFrames] = await Promise.all([
      readFrames(firstReader, 1),
      readFrames(secondReader, 1),
    ]);
    const firstData = JSON.parse(firstFrames[0]!.data) as { tick: number; streamId: number };
    const secondData = JSON.parse(secondFrames[0]!.data) as { tick: number; streamId: number };
    expect(firstData.tick).toBe(1);
    expect(secondData.tick).toBe(1);
    expect(firstData.streamId).not.toBe(secondData.streamId);

    const after = await readState();
    expect(after.opened).toBe(before.opened + 2);
    expect(after.active).toBe(before.active + 2);
  });

  test("aborting mid-stream runs onCancel and stops the ticker", async () => {
    const before = await readState();
    const controller = new AbortController();
    const res = await openSse("/sse/tick", controller.signal);
    const reader = res.body!.getReader();

    const frames = await readFrames(reader, 1);
    expect(frames[0]?.event).toBe("tick");
    const opened = await readState();
    expect(opened.opened).toBe(before.opened + 1);
    expect(opened.active).toBe(before.active + 1);

    controller.abort();
    await reader.cancel().catch(() => undefined);

    await waitFor(async () => (await readState()).cancelled >= before.cancelled + 1);
    const cancelled = await readState();
    expect(cancelled.active).toBe(before.active);

    // The producer's interval is cleared: ticks stop advancing after cleanup.
    const ticksAtCancel = cancelled.ticks;
    await Bun.sleep(2250);
    const later = await readState();
    expect(later.ticks).toBe(ticksAtCancel);
    expect(later.active).toBe(before.active);
  });
});
