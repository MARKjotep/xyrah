/**
 * P4 — verbatim 401 response shapes for every JWT reject path.
 *
 * Verified (rossa 0.1.2):
 * - Guard errors come from `sendError` — status 401,
 *   `content-type: application/json; charset=utf-8`, **no**
 *   `Access-Control-Allow-Origin` (B4: the wildcard is gone) and
 *   `WWW-Authenticate: Bearer`.
 * - `jwtAuth` message is "Unauthorized Access" with no `error_code`.
 * - `jwtRefresh` message is "Refresh Token Failed" plus a machine-readable
 *   `error_code` (`invalid` | `expired` | `reused`).
 */

import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import {
  leaseJwtSuiteFile,
  makeJwtApp,
  SqliteRefreshTokenStore,
  sweepTmpWhenIdle,
} from "../fixtures/jwt-store-sqlite";
import { makeClient, type TestClient } from "../helpers/client";
import { startServer, type TestServer } from "../helpers/server";

const SECRET = "response-shapes-secret";

interface Captured {
  status: number;
  statusText: string;
  contentType: string | null;
  wwwAuthenticate: string | null;
  allowOrigin: string | null;
  body: string;
}

let store: SqliteRefreshTokenStore;
let server: TestServer;
let client: TestClient;

async function capture(res: Response): Promise<Captured> {
  return {
    status: res.status,
    statusText: res.statusText,
    contentType: res.headers.get("content-type"),
    wwwAuthenticate: res.headers.get("www-authenticate"),
    allowOrigin: res.headers.get("access-control-allow-origin"),
    body: await res.text(),
  };
}

function expectUnauthorized(
  shape: Captured,
  message: string,
  errorCode?: "invalid" | "expired" | "reused",
): void {
  expect(shape.status).toBe(401);
  expect(shape.contentType).toBe("application/json; charset=utf-8");
  expect(shape.wwwAuthenticate).toBe("Bearer");
  // B4 regression: sendError no longer grants wildcard CORS on rejections.
  expect(shape.allowOrigin).toBeNull();
  expect(shape.body).toBe(
    JSON.stringify({
      success: false,
      error: message,
      ...(errorCode ? { error_code: errorCode } : {}),
    }),
  );
}

async function issuePair(): Promise<{ accessToken: string; refreshToken: string }> {
  const res = await client.post("/token", { sub: "shape-user" });
  expect(res.status).toBe(200);
  return (await res.json()) as { accessToken: string; refreshToken: string };
}

const releaseJwtFiles = leaseJwtSuiteFile();

beforeAll(async () => {
  store = new SqliteRefreshTokenStore({ label: "response-shapes" });
  await store.initialize();
  const { app, service } = makeJwtApp({ store, secret: SECRET });
  await service.init();
  server = await startServer(app);
  client = makeClient(server.url);
});

afterAll(async () => {
  await server.close();
  await store.dispose();
  releaseJwtFiles();
  await sweepTmpWhenIdle();
});

describe("401 shapes", () => {
  test("jwtAuth: missing Authorization header", async () => {
    const shape = await capture(await client.get("/secure"));
    expect(shape.statusText).toBe("Unauthorized");
    expectUnauthorized(shape, "Unauthorized Access");
  });

  test("jwtAuth: non-Bearer Authorization header", async () => {
    const shape = await capture(
      await client.get("/secure", { headers: { authorization: "Basic abc" } }),
    );
    expectUnauthorized(shape, "Unauthorized Access");
  });

  test("jwtAuth: malformed/garbage Bearer token", async () => {
    for (const token of ["garbage", "", "a.b.c"]) {
      const shape = await capture(
        await client.get("/secure", {
          headers: { authorization: `Bearer ${token}` },
        }),
      );
      expectUnauthorized(shape, "Unauthorized Access");
    }
  });

  test("jwtAuth: token signed with a different secret", async () => {
    const { JWTAuthService } = await import("rossa");
    const foreign = new JWTAuthService<Record<string, unknown>>(store, "some-other-secret");
    const token = foreign.sign({ sub: "foreign" });

    const shape = await capture(
      await client.get("/secure", { headers: { authorization: `Bearer ${token}` } }),
    );
    expectUnauthorized(shape, "Unauthorized Access");
  });

  test("jwtRefresh: missing x-refresh-token", async () => {
    const shape = await capture(await client.post("/refresh"));
    expectUnauthorized(shape, "Refresh Token Failed", "invalid");
  });

  test("jwtRefresh: garbage x-refresh-token", async () => {
    const shape = await capture(
      await client.post("/refresh", undefined, {
        headers: { "x-refresh-token": "garbage" },
      }),
    );
    expectUnauthorized(shape, "Refresh Token Failed", "invalid");
  });

  test("jwtRefresh: whitespace x-refresh-token", async () => {
    for (const token of [" ", "   ", "a b", "a\tb"]) {
      const shape = await capture(
        await client.post("/refresh", undefined, {
          headers: { "x-refresh-token": token },
        }),
      );
      expectUnauthorized(shape, "Refresh Token Failed", "invalid");
    }
  });

  test("jwtRefresh: reused token after rotation", async () => {
    const pair = await issuePair();
    const first = await client.post("/refresh", undefined, {
      headers: { "x-refresh-token": pair.refreshToken },
    });
    expect(first.status).toBe(200);

    const shape = await capture(
      await client.post("/refresh", undefined, {
        headers: { "x-refresh-token": pair.refreshToken },
      }),
    );
    expectUnauthorized(shape, "Refresh Token Failed", "reused");
  });

  test("combined: missing both credentials (auth guard first)", async () => {
    const shape = await capture(await client.post("/combined"));
    expectUnauthorized(shape, "Unauthorized Access");
  });

  test("combined: valid access but no refresh token", async () => {
    const pair = await issuePair();
    const shape = await capture(
      await client.post("/combined", undefined, {
        headers: { authorization: `Bearer ${pair.accessToken}` },
      }),
    );
    expectUnauthorized(shape, "Refresh Token Failed", "invalid");
  });

  test("combined-refresh-first: missing refresh token (refresh guard first)", async () => {
    const shape = await capture(await client.post("/combined-refresh-first"));
    expectUnauthorized(shape, "Refresh Token Failed", "invalid");
  });
});
