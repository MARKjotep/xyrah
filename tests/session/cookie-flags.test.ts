/**
 * P3 — AuthConfig → Set-Cookie flags.
 *
 * In-process fixtures are plain HTTP, so behavior tests run with
 * `COOKIE_SECURE: false`. The `Secure` attribute itself is asserted by reading
 * the raw `Set-Cookie` header from a Secure-configured instance: the browser
 * rule that drops Secure cookies over http cannot be expressed through
 * `fetch`, and the fixture store builds the string itself.
 *
 * Verified: `setCookie` emits `Expires` derived from `COOKIE_LIFETIME`, not
 * `Max-Age`. `Max-Age` is only emitted for numeric overrides and removals
 * (`removeCookie` → `Max-Age=0`).
 */

import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { makeClient } from "../helpers/client";
import { sqliteFile, sweepTmp, type TempSqliteFile } from "../helpers/db";
import { startServer, type TestServer } from "../helpers/server";
import { makeSessionApp, type SessionApp } from "../fixtures/session-sqlite";

interface Variant {
  file: TempSqliteFile;
  fixture: SessionApp;
  server: TestServer;
}

const variants: Record<string, Variant> = {};

async function boot(
  name: string,
  config: Parameters<typeof makeSessionApp>[1],
): Promise<void> {
  const file = sqliteFile(`cookie-${name}`);
  const fixture = makeSessionApp(file.path, config);
  await fixture.init();
  const server = await startServer(fixture.app);
  variants[name] = { file, fixture, server };
}

beforeAll(async () => {
  await boot("strict", {
    COOKIE_NAME: "sid_test",
    COOKIE_PATH: "/api",
    COOKIE_DOMAIN: "example.test",
    COOKIE_HTTPONLY: true,
    COOKIE_SECURE: false,
    COOKIE_SAMESITE: "Strict",
    COOKIE_LIFETIME: 3,
  });
  await boot("lax", { COOKIE_SAMESITE: "Lax" });
  await boot("none", { COOKIE_SAMESITE: "None" });
  await boot("secure", { COOKIE_SECURE: true, COOKIE_HTTPONLY: false });
});

afterAll(async () => {
  for (const variant of Object.values(variants)) {
    await variant.server.close();
    await variant.fixture.close();
    await variant.file.dispose();
  }
  await sweepTmp();
});

function cookieValue(raw: string): string {
  return raw.split(";")[0] ?? "";
}

describe("Set-Cookie flags from AuthConfig", () => {
  test("custom name/path/domain/HttpOnly/SameSite=Strict and Expires from COOKIE_LIFETIME", async () => {
    const { server, fixture } = variants.strict!;
    const client = makeClient(server.url);
    const before = Date.now();
    const res = await client.post("/login", { userId: 11 });
    expect(res.status).toBe(200);

    const [raw] = res.setCookies;
    expect(raw).toBeDefined();
    const { sid } = (await res.json()) as { sid: string };

    // The value is the signed sid minted by the login handler.
    expect(cookieValue(raw!)).toBe(`sid_test=${sid}`);
    expect(raw).toContain("Path=/api");
    expect(raw).toContain("Domain=example.test");
    expect(raw).toContain("HttpOnly");
    expect(raw).not.toContain("Secure");
    expect(raw).toContain("SameSite=Strict");
    expect(raw).not.toContain("Max-Age=");

    // COOKIE_LIFETIME is expressed in days via `Expires`.
    const expiresMatch = raw!.match(/Expires=([^;]+)/);
    expect(expiresMatch).not.toBeNull();
    const expires = new Date(expiresMatch![1]!).getTime();
    const threeDays = 3 * 24 * 60 * 60 * 1000;
    expect(Math.abs(expires - (before + threeDays))).toBeLessThan(60_000);

    // The store's config is what the guard uses.
    expect(fixture.auth.config.COOKIE_NAME).toBe("sid_test");
    expect(fixture.auth.config.COOKIE_LIFETIME).toBe(3);
  });

  test("SameSite=Lax is the default and asserted explicitly", async () => {
    const { server } = variants.lax!;
    const client = makeClient(server.url);
    const res = await client.post("/login", {});
    const [raw] = res.setCookies;
    expect(cookieValue(raw!)).toStartWith("session=");
    expect(raw).toContain("Path=/");
    expect(raw).toContain("HttpOnly");
    expect(raw).toContain("SameSite=Lax");
  });

  test("SameSite=None is emitted verbatim", async () => {
    const { server } = variants.none!;
    const client = makeClient(server.url);
    const res = await client.post("/login", {});
    const [raw] = res.setCookies;
    expect(raw).toContain("SameSite=None");
  });

  test("Secure is emitted in the raw header; HttpOnly can be disabled", async () => {
    const { server } = variants.secure!;
    const client = makeClient(server.url);
    const res = await client.post("/login", {});
    const [raw] = res.setCookies;
    expect(raw).toContain("Secure");
    expect(raw).not.toContain("HttpOnly");
  });

  test("numeric override produces Max-Age (login flow uses Expires instead)", async () => {
    const { server } = variants.lax!;
    const client = makeClient(server.url);
    await client.post("/login", {});

    const res = await client.get("/cookie?maxAge=90");
    expect(res.status).toBe(200);
    const body = (await res.json()) as { cookie: string; config: Record<string, unknown> };
    expect(body.cookie).toContain("Max-Age=90");
    expect(body.cookie).not.toContain("Expires=");
    expect(res.setCookies[0]).toBe(body.cookie);

    // Default (no override) is Expires-based.
    const plain = await client.get("/cookie");
    const plainBody = (await plain.json()) as { cookie: string };
    expect(plainBody.cookie).toContain("Expires=");
    expect(plainBody.cookie).not.toContain("Max-Age=");
  });
});
