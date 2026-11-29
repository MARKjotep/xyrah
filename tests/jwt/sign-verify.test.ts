/**
 * P4 — `JWTAuthService.sign` / `verify` deep.
 *
 * Runtime facts locked here (rossa 0.1.1):
 * - `sign(payload)` adds `iat`, `exp`, `jti`; lifetime comes from the
 *   service-level `JWTConfig.tokenValidity` (minutes), not from the call.
 * - `tokenValidity` accepts positive fractions; `0.01` → `exp - iat = 0.6`.
 *   Expiry is still evaluated with a one-second floor (`exp <= floor(now)`),
 *   so the smallest deterministic expiry test uses 0.6s + a 1.2s wait.
 * - `verify` returns `null` for wrong secret, tampering, garbage, truncation.
 */

import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { JWTAuthService } from "rossa";
import {
  leaseJwtSuiteFile,
  SqliteRefreshTokenStore,
  sweepTmpWhenIdle,
} from "../fixtures/jwt-store-sqlite";
import { tamperToken } from "../helpers/jwt";

const SECRET = "sign-verify-secret";
const OTHER_SECRET = "sign-verify-other-secret";
const sleep = (ms: number): Promise<void> =>
  new Promise((resolve) => setTimeout(resolve, ms));

let store: SqliteRefreshTokenStore;
let service: JWTAuthService<Record<string, unknown>>;

const releaseJwtFiles = leaseJwtSuiteFile();

beforeAll(async () => {
  store = new SqliteRefreshTokenStore({ label: "sign-verify" });
  await store.initialize();
  service = new JWTAuthService<Record<string, unknown>>(store, SECRET);
  await service.init();
});

afterAll(async () => {
  await store.dispose();
  releaseJwtFiles();
  await sweepTmpWhenIdle();
});

describe("sign/verify", () => {
  test("roundtrip preserves claims and adds iat/exp/jti", () => {
    const payload = { sub: "user-1", role: "admin", nested: { ok: true } };
    const token = service.sign(payload);
    expect(token.split(".")).toHaveLength(3);

    const claims = service.verify(token);
    expect(claims).not.toBeNull();
    if (!claims) throw new Error("expected claims");
    expect(claims.sub).toBe("user-1");
    expect(claims.role).toBe("admin");
    expect(claims.nested).toEqual({ ok: true });
    expect(typeof claims.iat).toBe("number");
    expect(typeof claims.exp).toBe("number");
    expect(typeof claims.jti).toBe("string");
    expect(claims.exp - claims.iat).toBe(15 * 60); // default 15 minutes
  });

  test("expired token verifies to null (minutes-only validity, fractional accepted)", async () => {
    const shortLived = new JWTAuthService<Record<string, unknown>>(store, SECRET, { tokenValidity: 0.01 });

    const token = shortLived.sign({ sub: "expiring" });
    const immediate = shortLived.verify(token);
    expect(immediate).not.toBeNull();
    expect(immediate!.exp - immediate!.iat).toBeCloseTo(0.6, 5);

    await sleep(1200);
    expect(shortLived.verify(token)).toBeNull();
  });

  test("token signed with another secret verifies to null", () => {
    const foreign = new JWTAuthService<Record<string, unknown>>(store, OTHER_SECRET);
    const token = foreign.sign({ sub: "foreign" });

    expect(service.verify(token)).toBeNull();
  });

  test("tampered signature verifies to null", () => {
    const token = service.sign({ sub: "tamper" });
    expect(service.verify(tamperToken(token))).toBeNull();
  });

  test("garbage and truncated input verify to null", () => {
    const token = service.sign({ sub: "garbage" });
    const [header, payload] = token.split(".");

    const inputs = [
      "not-a-jwt",
      "",
      "a.b",
      "a.b.c.d",
      `${header}.${payload}`, // missing signature segment
      token.slice(0, token.length - 3), // truncated
      `${header}.${payload}.`, // empty signature
      `${Buffer.from("{}").toString("base64url")}.${payload}.sig`, // non-JWT header
    ];

    for (const input of inputs) {
      expect(service.verify(input)).toBeNull();
    }
  });
});
