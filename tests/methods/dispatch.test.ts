/**
 * `Methods` handler-slot matrix: dispatch, body round-trips, OPTIONS/Allow,
 * EVENT routing, and unimplemented-method fallbacks.
 *
 * Every assertion is a runtime pin against rossa@0.1.4 (see
 * `tests/fixtures/methods-app.ts` for the probed facts). The HEAD-over-the-wire
 * and SSE streaming pins live in `transport.test.ts` because they need a real
 * Bun socket; `app.test(Request)` is used here for fast in-process dispatch.
 */

import { describe, expect, test } from "bun:test";
import { methodsApp } from "../fixtures/methods-app";

const ORIGIN = "http://methods.test";
const app = methodsApp();

/** Registration order in `Methods`, with `EVENT` excluded from ctx.methods. */
const FULL_METHODS = ["GET", "POST", "PUT", "HEAD", "DELETE", "PATCH", "OPTIONS"];

interface Echo {
  handler: string;
  method: string;
  methods: string[];
  body: unknown;
  contentType: string | null;
  parsedWith: string | null;
}

function call(method: string, path: string, init: RequestInit = {}): Promise<Response> {
  return app.test(new Request(new URL(path, ORIGIN), { method, ...init }));
}

function jsonRequest(value: unknown): RequestInit {
  return {
    body: JSON.stringify(value),
    headers: { "content-type": "application/json" },
  };
}

describe("Methods handler-slot dispatch", () => {
  test("GET reaches get() and reports the method list", async () => {
    const res = await call("GET", "/methods/all");
    expect(res.status).toBe(200);
    expect(res.headers.get("x-handler")).toBe("GET");

    const body = (await res.json()) as Echo;
    expect(body).toMatchObject({
      handler: "GET",
      method: "GET",
      body: null,
      contentType: null,
      parsedWith: "req.text()",
    });
    expect(body.methods).toEqual(FULL_METHODS);
  });

  test("POST reaches post() and round-trips a JSON body through req.text()", async () => {
    const res = await call("POST", "/methods/all", jsonRequest({ action: "create", n: 1 }));
    expect(res.status).toBe(200);
    expect(res.headers.get("x-handler")).toBe("POST");

    const body = (await res.json()) as Echo;
    expect(body.handler).toBe("POST");
    expect(body.method).toBe("POST");
    expect(body.body).toEqual({ action: "create", n: 1 });
    expect(body.contentType).toBe("application/json");
    expect(body.parsedWith).toBe("req.text()");
  });

  test("PUT reaches put() and round-trips a JSON body through req.json()", async () => {
    const res = await call("PUT", "/methods/all", jsonRequest({ mode: "replace", n: 2 }));
    expect(res.status).toBe(200);
    expect(res.headers.get("x-handler")).toBe("PUT");

    const body = (await res.json()) as Echo;
    expect(body.handler).toBe("PUT");
    expect(body.method).toBe("PUT");
    expect(body.body).toEqual({ mode: "replace", n: 2 });
    expect(body.contentType).toBe("application/json");
    expect(body.parsedWith).toBe("req.json()");
  });

  test("PATCH reaches patch() and round-trips a text/plain body through req.text()", async () => {
    const res = await call("PATCH", "/methods/all", {
      body: "patch-body",
      headers: { "content-type": "text/plain" },
    });
    expect(res.status).toBe(200);
    expect(res.headers.get("x-handler")).toBe("PATCH");

    const body = (await res.json()) as Echo;
    expect(body.handler).toBe("PATCH");
    expect(body.method).toBe("PATCH");
    expect(body.body).toBe("patch-body");
    expect(body.contentType).toBe("text/plain");
    expect(body.parsedWith).toBe("req.text()");
  });

  test("DELETE reaches delete() and echoes an empty body", async () => {
    const res = await call("DELETE", "/methods/all");
    expect(res.status).toBe(200);
    expect(res.headers.get("x-handler")).toBe("DELETE");

    const body = (await res.json()) as Echo;
    expect(body.handler).toBe("DELETE");
    expect(body.method).toBe("DELETE");
    expect(body.body).toBeNull();
  });

  test("HEAD reaches the explicit head() handler, not get()", async () => {
    const res = await call("HEAD", "/methods/all");
    expect(res.status).toBe(200);
    expect(res.headers.get("x-handler")).toBe("HEAD");

    // app.test has no Bun transport layer, so it surfaces the handler's body;
    // the wire test pins that a real server strips it.
    const body = (await res.json()) as Echo;
    expect(body.handler).toBe("HEAD");
    expect(body.method).toBe("HEAD");
  });

  test("the built-in options() answers 204 with Allow built from ctx.methods", async () => {
    const single = await call("OPTIONS", "/methods/get-only");
    expect(single.status).toBe(204);
    expect(single.headers.get("allow")).toBe("GET, OPTIONS");
    expect(await single.text()).toBe("");

    const multi = await call("OPTIONS", "/methods/multi");
    expect(multi.status).toBe(204);
    expect(multi.headers.get("allow")).toBe("GET, POST, OPTIONS");
    expect(await multi.text()).toBe("");
  });

  test("a subclass options() overrides the built-in and EVENT stays out of Allow", async () => {
    const no = await call("OPTIONS", "/methods/get-only");
    expect(no.headers.get("allow")).toBe("GET, OPTIONS");

    const res = await call("OPTIONS", "/methods/all");
    expect(res.status).toBe(200);
    expect(res.headers.get("allow")).toBeNull();
    expect(res.headers.get("x-handler")).toBe("OPTIONS");

    const body = (await res.json()) as Echo;
    expect(body.handler).toBe("OPTIONS");
    expect(body.method).toBe("OPTIONS");
    expect(body.methods).toEqual(FULL_METHODS);
    expect(body.methods).not.toContain("EVENT");
  });

  test("Accept: text/event-stream routes GET to event(), with or without q values", async () => {
    const direct = await call("GET", "/methods/all", {
      headers: { accept: "text/event-stream" },
    });
    expect(direct.status).toBe(200);
    expect(direct.headers.get("x-handler")).toBe("EVENT");

    const body = (await direct.json()) as Echo;
    expect(body.handler).toBe("EVENT");
    expect(body.method).toBe("EVENT");
    expect(body.methods).toEqual(FULL_METHODS);

    const listed = await call("GET", "/methods/all", {
      headers: { accept: "text/html, text/event-stream" },
    });
    expect(listed.headers.get("x-handler")).toBe("EVENT");
    expect(((await listed.json()) as Echo).handler).toBe("EVENT");

    const excluded = await call("GET", "/methods/all", {
      headers: { accept: "text/event-stream;q=0" },
    });
    expect(excluded.headers.get("x-handler")).toBe("GET");
    expect(((await excluded.json()) as Echo).handler).toBe("GET");
  });

  test("an event request does not fall back to get() when no event slot exists", async () => {
    const res = await call("GET", "/methods/get-only", {
      headers: { accept: "text/event-stream" },
    });
    expect(res.status).toBe(404);
    expect(res.headers.get("allow")).toBeNull();
    expect(await res.text()).toBe("");
  });

  test("unimplemented methods on a GET-only route are bare 404s, not 405s", async () => {
    for (const method of ["POST", "PUT", "PATCH", "DELETE", "HEAD"]) {
      const res = await call(method, "/methods/get-only");
      expect(res.status, `${method} status`).toBe(404);
      expect(res.headers.get("allow"), `${method} Allow`).toBeNull();
      expect(res.headers.get("content-type"), `${method} content-type`).toBeNull();
      expect(await res.text(), `${method} body`).toBe("");
    }
  });
});
