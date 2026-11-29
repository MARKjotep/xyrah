/**
 * `Methods` handler-slot matrix fixture.
 *
 * One route implements every handler slot (`get`, `post`, `put`, `patch`,
 * `delete`, `head`, `options`, `event`); each handler returns the same echo
 * shape so dispatch is observable:
 *
 * ```json
 * { "handler": "PUT", "method": "PUT", "methods": [...],
 *   "body": {...}, "contentType": "application/json",
 *   "parsedWith": "req.json()" }
 * ```
 *
 * Runtime facts baked in here (all probed against rossa@0.1.4):
 * - Registration scans `["GET","POST","PUT","HEAD","DELETE","PATCH","EVENT",
 *   "OPTIONS"]` in that order and registers a slot only when
 *   `instance[slot.toLowerCase()]` is a function. The base `Methods.options`
 *   is always a function, so OPTIONS is always registered and is always in
 *   `ctx.methods` (the `Allow` list).
 * - `EVENT` is deliberately excluded from `ctx.methods`, so `event` never
 *   appears in `Allow`.
 * - A missing method is a bare `res.null(404)`: empty body, no `Allow`, not a
 *   405. This includes HEAD on a GET-only route — HEAD does **not** fall back
 *   to `get`.
 * - `req.isEventStream` is true only for GET with an `Accept` media range of
 *   `text/event-stream` whose `q` is not 0. That request is dispatched to the
 *   `EVENT` pseudo-method before normal method dispatch.
 * - `app.test(Request)` builds a response without a Bun server, so
 *   `res.event.*` returns the documented 500; streaming is exercised over a
 *   real `startServer(...)` socket instead.
 * - `res.json` is sent with `content-length`; a real Bun server strips the body
 *   for HEAD but keeps `content-type`, `content-length`, and custom headers.
 */

import { Methods, Rossa, ctx, route } from "rossa";

/** Attach the shared echo shape to a response. */
function respond(c: ctx, handler: string, body: unknown, parsedWith: string | null): Response {
  return c.res.header({ "x-handler": handler }).json({
    handler,
    method: c.method,
    methods: c.methods,
    body,
    contentType: c.req.headers.get("content-type"),
    parsedWith,
  });
}

/** Read through `req.text()`, then JSON-decode when the body looks like JSON. */
async function textEcho(c: ctx, handler: string): Promise<Response> {
  const raw = await c.req.text();
  let body: unknown = raw.length === 0 ? null : raw;
  if (raw.length > 0) {
    try {
      body = JSON.parse(raw);
    } catch {
      // Plain text stays a string.
    }
  }
  return respond(c, handler, body, "req.text()");
}

/** Read through `req.json()` to pin the JSON ctx helper on non-POST methods. */
async function jsonEcho(c: ctx, handler: string): Promise<Response> {
  const body = await c.req.json();
  return respond(c, handler, body, "req.json()");
}

@route("/methods/all")
class AllMethodsRoute extends Methods {
  get(c: ctx): Promise<Response> {
    return textEcho(c, "GET");
  }

  post(c: ctx): Promise<Response> {
    return textEcho(c, "POST");
  }

  put(c: ctx): Promise<Response> {
    return jsonEcho(c, "PUT");
  }

  patch(c: ctx): Promise<Response> {
    return textEcho(c, "PATCH");
  }

  delete(c: ctx): Promise<Response> {
    return textEcho(c, "DELETE");
  }

  head(c: ctx): Promise<Response> {
    return textEcho(c, "HEAD");
  }

  /** Explicit override of the base class's built-in 204 + `Allow` handler. */
  options(c: ctx): Promise<Response> {
    return textEcho(c, "OPTIONS");
  }

  /** JSON mirror of the dispatch (SSE streaming is covered on `StreamRoute`). */
  event(c: ctx): Promise<Response> {
    return textEcho(c, "EVENT");
  }
}

/** GET-only route: fallback and HEAD probes. */
@route("/methods/get-only")
class GetOnlyRoute extends Methods {
  get(c: ctx): Promise<Response> {
    return textEcho(c, "GET");
  }
}

/** Default OPTIONS probes: no override, so the base handler answers. */
@route("/methods/multi")
class MultiRoute extends Methods {
  get(c: ctx): Promise<Response> {
    return textEcho(c, "GET");
  }

  post(c: ctx): Promise<Response> {
    return textEcho(c, "POST");
  }
}

/** GET + real SSE `event`; plain GET must still reach `get`. */
@route("/methods/stream")
class StreamRoute extends Methods {
  get(c: ctx): Response {
    return respond(c, "GET", null, null);
  }

  event({ res }: ctx): Response {
    return res.event.asyncStream(async function* () {
      yield { frame: 1, stream: "methods" };
      // Hold the stream open until the client cancels; no timer keeps the
      // process alive and `asyncStream`'s cancel hook calls `return()`.
      await new Promise<void>(() => {});
    });
  }
}

/** Build a fresh methods-matrix app. */
export function methodsApp(): Rossa {
  const app = new Rossa();
  app.register(AllMethodsRoute, GetOnlyRoute, MultiRoute, StreamRoute);
  return app;
}
