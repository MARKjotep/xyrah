/**
 * B1 regression probe (`.ai/frameworks/archive/rossa/bugs-0.1.4.md`): `res.redirect` is safe
 * by default as of rossa 0.1.4.
 *
 * Before 0.1.4 an untrusted `redirect` target could send a user to another
 * origin. In 0.1.4 `res.redirect` accepts only origin-relative targets and
 * answers `400 {"success":false,"error":"Invalid redirect target"}` with no
 * `Location` for absolute, protocol-relative, backslash, scheme, or
 * encoded-authority targets. Bare relatives are normalized, `redirectLocal`
 * stays an alias, `redirectExternal` is the only off-origin escape hatch
 * (absolute `http:`/`https:` only), and `isLocalRedirectTarget` shares the
 * validation logic.
 *
 * All probes go through the registered app with `app.test(new Request(...))`;
 * no listener or socket is opened.
 *
 * Probe originated in testsv2/ (2026-11-23 review); moved to tests/security on completion.
 */

import { describe, expect, test } from "bun:test";
import { Methods, Rossa, ctx, isLocalRedirectTarget, route } from "rossa";

@route("/probe/raw")
class RawRedirect extends Methods {
  get(c: ctx): Response {
    return c.res.redirect(String(c.req.query.to ?? "/"));
  }
}

@route("/probe/safe")
class SafeRedirect extends Methods {
  get(c: ctx): Response {
    return c.res.redirectLocal(String(c.req.query.to ?? ""));
  }
}

@route("/probe/ext")
class ExternalRedirect extends Methods {
  get(c: ctx): Response {
    return c.res.redirectExternal(String(c.req.query.to ?? ""));
  }
}

const app = new Rossa();
app.register(RawRedirect, SafeRedirect, ExternalRedirect);

function get(routePath: string, target: string): Promise<Response> {
  return app.test(
    new Request(`http://localhost${routePath}?to=${encodeURIComponent(target)}`),
  );
}

/** Targets that must never produce an off-origin `Location` in 0.1.4. */
const INVALID_TARGETS = [
  "https://evil.test",
  "//evil.test",
  "///evil.test",
  "\\evil.test",
  "javascript:alert(1)",
  "data:text/html,x",
  "/%2f%2fevil.test",
] as const;

async function expectRejected(res: Response): Promise<void> {
  expect(res.status).toBe(400);
  expect(res.headers.get("location")).toBeNull();
  expect(await res.json()).toEqual({
    success: false,
    error: "Invalid redirect target",
  });
}

describe("Rossa redirect contract probe (safe by default in 0.1.4)", () => {
  test("raw redirect keeps origin-relative targets and normalizes bare relatives", async () => {
    const accepted: Array<[target: string, location: string]> = [
      ["/dashboard", "/dashboard"],
      ["/account?id=1&tab=prefs", "/account?id=1&tab=prefs"],
      ["/", "/"],
      ["dashboard", "/dashboard"],
      ["?q=1", "/?q=1"],
    ];

    for (const [target, location] of accepted) {
      const res = await get("/probe/raw", target);
      expect(res.status).toBe(302);
      expect(res.headers.get("location")).toBe(location);
    }
  });

  test("raw redirect rejects every off-origin target shape", async () => {
    for (const target of INVALID_TARGETS) {
      const res = await get("/probe/raw", target);
      await expectRejected(res);
    }
  });

  test("redirectLocal stays an alias with the same accept/reject behavior", async () => {
    const accepted: Array<[target: string, location: string]> = [
      ["/dashboard", "/dashboard"],
      ["/account?id=1&tab=prefs", "/account?id=1&tab=prefs"],
      ["/", "/"],
      ["dashboard", "/dashboard"],
      ["?q=1", "/?q=1"],
    ];

    for (const [target, location] of accepted) {
      const res = await get("/probe/safe", target);
      expect(res.status).toBe(302);
      expect(res.headers.get("location")).toBe(location);
    }

    for (const target of INVALID_TARGETS) {
      const res = await get("/probe/safe", target);
      await expectRejected(res);
    }
  });

  test("redirectExternal allows only absolute http(s) URLs", async () => {
    const accepted: Array<[target: string, location: string]> = [
      ["https://good.test/x", "https://good.test/x"],
      ["http://good.test/y?z=1", "http://good.test/y?z=1"],
    ];

    for (const [target, location] of accepted) {
      const res = await get("/probe/ext", target);
      expect(res.status).toBe(302);
      expect(res.headers.get("location")).toBe(location);
    }

    const rejected: string[] = [
      "/x",
      "dashboard",
      "javascript:alert(1)",
      "data:text/html,x",
      "ftp://good.test/x",
      "//evil.test",
    ];

    for (const target of rejected) {
      const res = await get("/probe/ext", target);
      await expectRejected(res);
    }
  });

  test("isLocalRedirectTarget shares the same validation rules", () => {
    expect(isLocalRedirectTarget("/dashboard")).toBe(true);
    expect(isLocalRedirectTarget("dashboard")).toBe(true);
    expect(isLocalRedirectTarget("/account?id=1&tab=prefs")).toBe(true);
    expect(isLocalRedirectTarget("?q=1")).toBe(true);
    expect(isLocalRedirectTarget("/")).toBe(true);

    expect(isLocalRedirectTarget("https://evil.test")).toBe(false);
    expect(isLocalRedirectTarget("//evil.test")).toBe(false);
    expect(isLocalRedirectTarget("\\evil.test")).toBe(false);
    expect(isLocalRedirectTarget("javascript:alert(1)")).toBe(false);
    expect(isLocalRedirectTarget("data:text/html,x")).toBe(false);
    expect(isLocalRedirectTarget("/%2f%2fevil.test")).toBe(false);
  });
});
