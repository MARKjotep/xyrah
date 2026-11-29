/**
 * Rossa 0.1.3 runtime verification — redirect targets, header sanitization,
 * and form body caps.
 *
 * Superceded in part by rossa 0.1.4 (2026-11-23): `res.redirect` became safe by
 * default (it now rejects off-origin targets like `redirectLocal` and
 * normalizes bare relatives). Those flips are re-pinned below; the rest of the
 * file still verifies the 0.1.3 fixes that 0.1.4 carried forward.
 *
 * Verified against rossa 0.1.3 (Bun 1.4.4):
 * - `res.redirectLocal(url)` / `isLocalRedirectTarget(url)` accept only
 *   origin-relative targets that start with `/` and stay local after up to
 *   three percent-decodes. Everything else answers `400`
 *   `{"success":false,"error":"Invalid redirect target"}` with no `Location`.
 * - `res.redirect(url)` still forwards external targets by documented
 *   contract, but CR/LF/NUL and other control characters are stripped before
 *   the `Location` header is written (the old header-injection bug is gone).
 * - Responding with an invalid header value no longer poisons the response
 *   builder: values are sanitized when written and again at assembly, so
 *   `errorHandler()` never needs its drop-connection fallback.
 * - `urlencoded()` and `multipart()` default to the same 1 MiB cap as
 *   `json()` and answer `413` with the same body; an explicit `maxSize` wins.
 */

import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import {
  Methods,
  Rossa,
  ctx,
  errorHandler,
  isLocalRedirectTarget,
  multipart,
  route,
  urlencoded,
  use,
} from "rossa";
import { makeClient, type TestClient } from "../helpers/client";
import { startServer, type TestServer } from "../helpers/server";

const MIB = 1024 * 1024;
const INVALID_TARGET = { success: false, error: "Invalid redirect target" } as const;

@route("/redirect/raw")
class RawRedirectRoute extends Methods {
  get(c: ctx): Response {
    return c.res.redirect(String(c.req.query.to ?? "/"));
  }
}

@route("/redirect/local")
class LocalRedirectRoute extends Methods {
  get(c: ctx): Response {
    return c.res.redirectLocal(String(c.req.query.to ?? ""));
  }
}

@route("/header/echo")
@use(errorHandler())
class HeaderEchoRoute extends Methods {
  get(c: ctx): Response {
    c.res.header({ "X-Echo": String(c.req.query.v ?? "") });
    return c.res.json({ ok: true });
  }
}

@route("/form/urlencoded")
@use(urlencoded())
class UrlencodedDefaultRoute extends Methods {
  post(c: ctx): Response {
    return c.res.json({ ok: true, fields: Object.keys(c.form).length });
  }
}

@route("/form/urlencoded-small")
@use(urlencoded({ maxSize: 64 }))
class UrlencodedSmallRoute extends Methods {
  post(c: ctx): Response {
    return c.res.json({ ok: true, fields: Object.keys(c.form).length });
  }
}

@route("/form/multipart")
@use(multipart())
class MultipartDefaultRoute extends Methods {
  post(c: ctx): Response {
    return c.res.json({ ok: true, fields: Object.keys(c.form).length });
  }
}

@route("/form/multipart-small")
@use(multipart({ maxSize: 512 }))
class MultipartSmallRoute extends Methods {
  post(c: ctx): Response {
    return c.res.json({ ok: true, fields: Object.keys(c.form).length });
  }
}

@route("/ok")
class OkRoute extends Methods {
  get(c: ctx): Response {
    return c.res.json({ ok: true });
  }
}

let server: TestServer;
let client: TestClient;

beforeAll(async () => {
  const app = new Rossa({ clientPath: "./client", dirPath: "./src" });
  app.register(
    RawRedirectRoute,
    LocalRedirectRoute,
    HeaderEchoRoute,
    UrlencodedDefaultRoute,
    UrlencodedSmallRoute,
    MultipartDefaultRoute,
    MultipartSmallRoute,
    OkRoute,
  );
  server = await startServer(app);
  client = makeClient(server.url);
});

afterAll(async () => {
  await server.close();
});

async function assertStillServing(): Promise<void> {
  const res = await client.get("/ok");
  expect(res.status).toBe(200);
  expect(await res.json()).toEqual({ ok: true });
}

/**
 * Redirect targets and their expected 0.1.4 outcome: a non-null `location` is
 * the normalized `Location` to expect with `302`, or `null` when the target is
 * rejected with `400` and no `Location`.
 */
const TARGETS: ReadonlyArray<readonly [target: string, location: string | null]> = [
  ["https://evil.test", null],
  ["http://evil.test/path", null],
  ["//evil.test", null],
  ["///evil.test", null],
  ["\\\\evil.test", null],
  ["javascript:alert(1)", null],
  ["data:text/html,<script>alert(1)</script>", null],
  ["/%2f%2fevil.test", null],
  ["/%252f%252fevil.test", null],
  ["/%25252f%25252fevil.test", null],
  ["%0d%0aLocation:%20https://evil.test", null],
  // rossa 0.1.4: bare relatives are normalized instead of rejected; empty
  // and whitespace-only targets stay invalid.
  ["dashboard", "/dashboard"],
  ["?q=1", "/?q=1"],
  ["", null],
];

describe("isLocalRedirectTarget", () => {
  test("accepts origin-relative targets", () => {
    for (const target of [
      "/",
      "/dashboard",
      "/account?id=1&tab=prefs",
      "/deep/path#fragment",
      "/a%20b",
    ]) {
      expect(isLocalRedirectTarget(target), target).toBe(true);
    }
  });

  test("rejects external, protocol-relative, scheme and encoded targets", () => {
    for (const [target, location] of TARGETS) {
      // rossa 0.1.4: bare relatives (`dashboard`, `?q=1`) are accepted after
      // normalization, unlike 0.1.3.
      expect(isLocalRedirectTarget(target), target).toBe(location !== null);
    }
  });
});

describe("res.redirectLocal", () => {
  test("keeps legitimate origin-relative targets at 302", async () => {
    for (const target of ["/dashboard", "/account?id=1&tab=prefs", "/"]) {
      const res = await client.get(`/redirect/local?to=${encodeURIComponent(target)}`);
      expect(res.status, target).toBe(302);
      expect(res.headers.get("location")).toBe(target);
    }
  });

  for (const [target, location] of TARGETS) {
    test(
      location === null
        ? `rejects ${JSON.stringify(target)} with 400 and no Location`
        : `normalizes ${JSON.stringify(target)} to ${location} with 302`,
      async () => {
        const res = await client.get(`/redirect/local?to=${encodeURIComponent(target)}`);
        if (location === null) {
          expect(res.status).toBe(400);
          expect(res.headers.get("location")).toBeNull();
          expect(await res.json()).toEqual(INVALID_TARGET);
          return;
        }
        // rossa 0.1.4: bare relatives are normalized instead of rejected.
        expect(res.status).toBe(302);
        expect(res.headers.get("location")).toBe(location);
      },
    );
  }

  test("a missing target is rejected", async () => {
    const res = await client.get("/redirect/local");
    expect(res.status).toBe(400);
    expect(res.headers.get("location")).toBeNull();
    expect(await res.json()).toEqual(INVALID_TARGET);
  });
});

describe("res.redirect is safe by default (rossa 0.1.4)", () => {
  test("origin-relative targets stay 302", async () => {
    const res = await client.get("/redirect/raw?to=%2Fdashboard");
    expect(res.status).toBe(302);
    expect(res.headers.get("location")).toBe("/dashboard");
  });

  test("external targets are rejected (use redirectExternal for off-origin)", async () => {
    const res = await client.get("/redirect/raw?to=https%3A%2F%2Fevil.test");
    // rossa 0.1.4: raw `redirect` no longer forwards off-origin targets verbatim.
    expect(res.status).toBe(400);
    expect(res.headers.get("location")).toBeNull();
    expect(await res.json()).toEqual(INVALID_TARGET);
  });

  test("CR/LF and NUL targets are rejected, not forwarded", async () => {
    const probes = [
      "a%0D%0AX-Injected%3A%201",
      "%0D%0ALocation%3A%20https%3A%2F%2Fevil.test",
      "%0A%0AHTTP%2F1.1%20200%20OK",
      "%00trailing",
    ];
    for (const payload of probes) {
      const res = await client.get(`/redirect/raw?to=${payload}`);
      // rossa 0.1.4: control characters invalidate the target (0.1.3 forwarded
      // the sanitized value with 302).
      expect(res.status, payload).toBe(400);
      expect(res.headers.get("location"), payload).toBeNull();
      expect(res.headers.get("x-injected"), payload).toBeNull();
      expect(await res.json(), payload).toEqual(INVALID_TARGET);
    }
    await assertStillServing();
  });
});

describe("invalid response header values no longer poison the builder", () => {
  const payloads = [
    ["a%0d%0aX-Injected:%201", "aX-Injected: 1"],
    ["a%0dX-Injected:%201", "aX-Injected: 1"],
    ["a%0aX-Injected:%201", "aX-Injected: 1"],
    ["%00null", "null"],
  ] as const;

  for (const [payload, echoed] of payloads) {
    test(`reflects ${JSON.stringify(payload)} as a sanitized value`, async () => {
      const res = await client.get(`/header/echo?v=${payload}`);
      expect(res.status).toBe(200);
      expect(await res.json()).toEqual({ ok: true });
      expect(res.headers.get("x-echo")).toBe(echoed);
      expect(res.headers.get("x-injected")).toBeNull();
      expect(res.setCookies).toEqual([]);
      for (const [name, value] of res.headers) {
        expect(name).not.toContain("x-injected");
        expect(value).not.toMatch(/[\r\n\u0000]/);
      }
      await assertStillServing();
    });
  }
});

describe("form body caps mirror json()", () => {
  function overLimitBody(): URLSearchParams {
    const form = new URLSearchParams();
    form.set("note", "y".repeat(2 * MIB));
    return form;
  }

  async function postForm(path: string, body: BodyInit, contentType: string): Promise<Response> {
    return client.post(path, body, { headers: { "content-type": contentType } });
  }

  test("urlencoded() defaults to 1 MiB and answers 413 with the json() shape", async () => {
    const res = await postForm(
      "/form/urlencoded",
      overLimitBody(),
      "application/x-www-form-urlencoded",
    );
    expect(res.status).toBe(413);
    expect(await res.json()).toEqual({
      success: false,
      error: "Payload exceeded maximum allowed size of 1024 KB",
    });
    await assertStillServing();
  });

  test("an explicit urlencoded({ maxSize }) wins, in both directions", async () => {
    const allowed = new URLSearchParams();
    allowed.set("a", "1");
    const ok = await postForm("/form/urlencoded-small", allowed, "application/x-www-form-urlencoded");
    expect(ok.status).toBe(200);
    expect(await ok.json()).toEqual({ ok: true, fields: 1 });

    const form = new URLSearchParams();
    form.set("note", "y".repeat(1024));
    const rejected = await postForm(
      "/form/urlencoded-small",
      form,
      "application/x-www-form-urlencoded",
    );
    expect(rejected.status).toBe(413);
    expect(await rejected.json()).toEqual({
      success: false,
      error: "Payload exceeded maximum allowed size of 0.0625 KB",
    });
    await assertStillServing();
  });

  test("multipart() defaults to 1 MiB and answers 413", async () => {
    const form = new FormData();
    form.set("note", "z".repeat(2 * MIB));
    const res = await client.post("/form/multipart", form);
    expect(res.status).toBe(413);
    expect(await res.json()).toEqual({
      success: false,
      error: "Payload exceeded maximum allowed size of 1024 KB",
    });
    await assertStillServing();
  });

  test("an explicit multipart({ maxSize }) wins, in both directions", async () => {
    const small = new FormData();
    small.set("a", "1");
    const ok = await client.post("/form/multipart-small", small);
    expect(ok.status).toBe(200);
    expect(await ok.json()).toEqual({ ok: true, fields: 1 });

    const form = new FormData();
    form.set("note", "z".repeat(2000));
    const rejected = await client.post("/form/multipart-small", form);
    expect(rejected.status).toBe(413);
    expect(await rejected.json()).toEqual({
      success: false,
      error: "Payload exceeded maximum allowed size of 0.5 KB",
    });
    await assertStillServing();
  });
});
