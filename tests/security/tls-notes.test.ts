/**
 * P6 — TLS contract notes (no live TLS server here).
 *
 * The in-process fixtures in this suite are deliberately plain HTTP: `fetch`
 * against `http://127.0.0.1:<ephemeral>` avoids certificate handling and keeps
 * every security test deterministic.
 *
 * The *dev* server is HTTPS-only:
 *   server/serve.ts  → ROSSA.serve({ tls: { key: Bun.file(process.env.TLS_KEY),
 *                                           cert: Bun.file(process.env.TLS_CERT) } })
 * so the Playwright layer must use `https://localhost:<port>` and
 * `use: { ignoreHTTPSErrors: true }`. These assertions pin the precondition:
 * the TLS env keys exist and the server still references them. If `.env` is
 * absent (CI without secrets), the test skips instead of failing.
 */

import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, test } from "bun:test";

const ROOT = resolve(import.meta.dir, "../..");
const ENV_PATH = resolve(ROOT, ".env");
const SERVE_PATH = resolve(ROOT, "server/serve.ts");

function parseEnv(text: string): Record<string, string> {
  const result: Record<string, string> = {};
  for (const line of text.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eq = trimmed.indexOf("=");
    if (eq < 0) continue;
    const key = trimmed.slice(0, eq).trim();
    let value = trimmed.slice(eq + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    result[key] = value;
  }
  return result;
}

const env = existsSync(ENV_PATH) ? parseEnv(readFileSync(ENV_PATH, "utf8")) : {};
const tlsConfigured = Boolean(env.TLS_KEY && env.TLS_CERT);

describe("TLS dev-server contract", () => {
  test.skipIf(!tlsConfigured)("TLS_KEY and TLS_CERT are configured for the HTTPS dev server", () => {
    expect(typeof env.TLS_KEY).toBe("string");
    expect(typeof env.TLS_CERT).toBe("string");
    expect(env.TLS_KEY!.length).toBeGreaterThan(0);
    expect(env.TLS_CERT!.length).toBeGreaterThan(0);
  });

  test("server/serve.ts wires both keys into ROSSA's TLS options and E2E must ignore cert errors", () => {
    const source = readFileSync(SERVE_PATH, "utf8");
    expect(source).toContain("tls:");
    expect(source).toContain("TLS_KEY");
    expect(source).toContain("TLS_CERT");
    // No plain-HTTP fallback in the dev entry point.
    expect(source).not.toContain("port: 0");
  });

  test.skipIf(!tlsConfigured)("the key/cert files referenced by .env exist", () => {
    // TLS_KEY/TLS_CERT are repo-relative paths (./.private/...).
    expect(existsSync(resolve(ROOT, env.TLS_KEY!))).toBe(true);
    expect(existsSync(resolve(ROOT, env.TLS_CERT!))).toBe(true);
  });
});
