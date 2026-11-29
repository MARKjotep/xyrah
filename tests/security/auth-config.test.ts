/**
 * Auth secret configuration probes, merged from two review scratch files.
 *
 * Both cases spawn a child Bun process that imports `./server/auth/config.ts`
 * directly (`cwd: process.cwd()`, repo-root relative) with a distinct
 * cache-busting query so each child evaluates the module fresh:
 *   - no `SECRET_KEY` in development falls back to the known dev secret
 *   - `NODE_ENV=production` without `SECRET_KEY` fails closed
 *   - `NODE_ENV=production` with `SECRET_KEY` uses the provided value
 *
 * Neither probe starts a server or opens a socket.
 *
 * Probe originated in testsv2/ (2026-11-23 review); moved to tests/security on completion.
 */

import { spawnSync } from "node:child_process";
import { describe, expect, test } from "bun:test";

describe("auth secret configuration without SECRET_KEY", () => {
  test("uses the known development secret instead of refusing startup", () => {
    const probe = spawnSync(
      process.execPath,
      [
        "-e",
        'delete process.env.SECRET_KEY; const config = await import("./server/auth/config.ts?probe1"); console.log(config.SECRET_KEY);',
      ],
      { cwd: process.cwd(), encoding: "utf8" },
    );

    expect(probe.status, probe.stderr).toBe(0);
    expect(probe.stdout).toContain("dev-only-insecure-secret");
    expect(probe.stderr + probe.stdout).toContain("SECRET_KEY is not set");
  });
});

/** Child environment with `NODE_ENV=production`; `SECRET_KEY` is deleted below. */
const productionEnv = { ...process.env, NODE_ENV: "production" };
delete productionEnv.SECRET_KEY;

describe("auth secret configuration in production", () => {
  test("fails closed instead of falling back when SECRET_KEY is missing", () => {
    const probe = spawnSync(
      process.execPath,
      [
        "-e",
        'delete process.env.SECRET_KEY; const config = await import("./server/auth/config.ts?probe2"); console.log(config.SECRET_KEY);',
      ],
      { cwd: process.cwd(), env: productionEnv, encoding: "utf8" },
    );

    expect(probe.status, probe.stderr).not.toBe(0);
    expect(probe.stderr).toContain("SECRET_KEY");
    expect(probe.stdout).not.toContain("dev-only-insecure-secret");
  });

  test("uses the provided secret when SECRET_KEY is set", () => {
    const probe = spawnSync(
      process.execPath,
      [
        "-e",
        'const config = await import("./server/auth/config.ts?prodok"); console.log(config.SECRET_KEY);',
      ],
      {
        cwd: process.cwd(),
        env: { ...productionEnv, SECRET_KEY: "prod-probe-secret" },
        encoding: "utf8",
      },
    );

    expect(probe.status, probe.stderr).toBe(0);
    expect(probe.stderr + probe.stdout).not.toContain("SECRET_KEY is not set");
    expect(probe.stdout.trim()).toBe("prod-probe-secret");
  });
});
