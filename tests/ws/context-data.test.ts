/**
 * P4b — WS route guards populate `contextData` before the upgrade.
 *
 * Confirmed semantics (rossa@0.1.2):
 * - `@use(...)` on a `@wss` class runs the guard **before** `server.upgrade`;
 *   mutations to `ctx.data` reach the controller as `this.contextData`.
 * - `this.manager.id` is the per-connection UUID from `WSSMAN.register`; the
 *   `nickname` registered alongside it comes from
 *   `contextData.chatUser.nickname` (exposed in `ws.data.nickname`).
 * - A rejecting guard returns its HTTP response instead of upgrading: the Bun
 *   client fails with close `1006`, and a raw handshake sees `401` with
 *   `{ success: false, error }`.
 */

import { afterAll, afterEach, beforeAll, describe, expect, test } from "bun:test";
import { makeToken, tamperToken } from "../helpers/jwt";
import { startServer, type TestServer } from "../helpers/server";
import { WS_JWT_SECRET, WsProbe, wsApp, wsBase } from "../fixtures/ws-app";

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

function tokenFor(payload: Record<string, unknown>): string {
  return makeToken(payload, { secret: WS_JWT_SECRET });
}

interface RawHandshake {
  statusLine: string;
  headers: string;
  body: string;
}

/** Hand-written WS upgrade so the rejected handshake's status/body are visible. */
async function rawUpgrade(
  port: number,
  path: string,
  headers: Record<string, string> = {},
): Promise<RawHandshake> {
  const request = [
    `GET ${path} HTTP/1.1`,
    `Host: 127.0.0.1:${port}`,
    "Upgrade: websocket",
    "Connection: Upgrade",
    "Sec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==",
    "Sec-WebSocket-Version: 13",
    ...Object.entries(headers).map(([name, value]) => `${name}: ${value}`),
    "",
    "",
  ].join("\r\n");

  return new Promise<RawHandshake>((resolve, reject) => {
    let buffer = "";
    let socket: { end(): void; write(data: string): void } | null = null;
    const timer = setTimeout(() => {
      socket?.end();
      reject(new Error("raw WebSocket handshake timed out"));
    }, 4000);

    Bun.connect({
      hostname: "127.0.0.1",
      port,
      socket: {
        open(current: any) {
          socket = current;
          current.write(request);
        },
        data(current: any, chunk: Uint8Array) {
          buffer += new TextDecoder().decode(chunk);
          const headerEnd = buffer.indexOf("\r\n\r\n");
          if (headerEnd === -1) return;
          const head = buffer.slice(0, headerEnd);
          const match = /content-length:\s*(\d+)/i.exec(head);
          const expected = match ? Number(match[1]) : 0;
          if (buffer.length - (headerEnd + 4) < expected) return;

          clearTimeout(timer);
          current.end();
          const [statusLine = "", ...headerLines] = head.split("\r\n");
          resolve({
            statusLine,
            headers: headerLines.join("\n"),
            body: buffer.slice(headerEnd + 4),
          });
        },
        error(_current: any, error: Error) {
          clearTimeout(timer);
          reject(error);
        },
      },
    }).catch((error: unknown) => {
      clearTimeout(timer);
      reject(error instanceof Error ? error : new Error(String(error)));
    });
  });
}

describe("contextData from a pre-upgrade JWT guard", () => {
  test("a valid Bearer JWT lands on contextData and the registered nickname", async () => {
    const token = tokenFor({ sub: "user-42", name: "alice", role: "member" });
    const probe = await WsProbe.connect(`${wsBase(server.url)}/ws/secure`, {
      headers: { authorization: `Bearer ${token}` },
    });
    sockets.push(probe);

    const hello = await probe.nextType("hello");
    expect(hello.json?.type).toBe("hello");
    expect(typeof hello.json?.id).toBe("string");
    expect(hello.json?.nickname).toBe("alice");
    expect(hello.json?.contextData?.jwtClaims).toMatchObject({
      sub: "user-42",
      name: "alice",
      role: "member",
    });
    expect(hello.json?.contextData?.chatUser).toEqual({ id: "user-42", nickname: "alice" });
    expect(hello.json?.topics).toEqual([]);

    // contextData stays attached for the life of the connection.
    probe.send("after-hello");
    const echo = await probe.nextType("echo");
    expect(echo.json?.contextData?.jwtClaims?.sub).toBe("user-42");
    expect(echo.json?.nickname).toBe("alice");
  });

  test("each connection sees only its own claims", async () => {
    const alpha = await WsProbe.connect(`${wsBase(server.url)}/ws/secure`, {
      headers: { authorization: `Bearer ${tokenFor({ sub: "alpha", name: "alpha" })}` },
    });
    sockets.push(alpha);
    const beta = await WsProbe.connect(`${wsBase(server.url)}/ws/secure`, {
      headers: { authorization: `Bearer ${tokenFor({ sub: "beta", name: "beta" })}` },
    });
    sockets.push(beta);

    expect((await alpha.nextType("hello")).json?.contextData?.jwtClaims?.sub).toBe("alpha");
    expect((await beta.nextType("hello")).json?.contextData?.jwtClaims?.sub).toBe("beta");
  });

  test("missing Authorization rejects the upgrade with 401", async () => {
    const handshake = await rawUpgrade(server.port, "/ws/secure");
    expect(handshake.statusLine).toContain("401");
    expect(handshake.headers.toLowerCase()).toContain("content-type: application/json");
    expect(JSON.parse(handshake.body)).toEqual({ success: false, error: "Unauthorized" });

    // Bun's client sees the failed handshake as a close before open.
    await expect(WsProbe.connect(`${wsBase(server.url)}/ws/secure`)).rejects.toThrow(
      /closed before open|errored before open/,
    );
  });

  test("a tampered token rejects the upgrade with 401", async () => {
    const tampered = tamperToken(tokenFor({ sub: "user-42" }));
    const handshake = await rawUpgrade(server.port, "/ws/secure", {
      authorization: `Bearer ${tampered}`,
    });
    expect(handshake.statusLine).toContain("401");
    expect(JSON.parse(handshake.body)).toEqual({ success: false, error: "Unauthorized" });
  });

  test("a rejected upgrade does not break the fixture for later connections", async () => {
    await expect(WsProbe.connect(`${wsBase(server.url)}/ws/secure`)).rejects.toThrow();

    const good = await WsProbe.connect(`${wsBase(server.url)}/ws/secure`, {
      headers: { authorization: `Bearer ${tokenFor({ sub: "later", name: "later" })}` },
    });
    sockets.push(good);
    expect((await good.nextType("hello")).json?.nickname).toBe("later");
  });
});
