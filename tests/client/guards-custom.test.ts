/**
 * P5 — `createGuard` factories and `app.use(...guards)` registration.
 *
 * Runtime facts pinned here (yvee 0.1.2):
 * - `createGuard(factory)` returns a wrapper that forwards its arguments to the
 *   factory and returns a reusable `ContextGuard` closing over them (runtime
 *   identity is not preserved; the type exists to keep argument inference).
 * - `Yvee.use(...guards)` **appends** to an internal `globalGuards` array and
 *   returns the app (chainable). Server rendering evaluates global guards in
 *   registration order, then page-level guards, and returns the first
 *   non-`allow` decision.
 * - A `stop` decision during SSR re-renders the registered error page with
 *   status 403 and `reason: "guard-stop"`; a `redirect` decision is followed
 *   during SSR and the destination page is rendered.
 * - The class `use` decorator **prepends** (last-applied decorator runs first),
 *   unlike `app.use`.
 *
 * All app-level assertions use `app.server().withStatus(...)`, which is the
 * server renderer — no DOM is involved. `app.render()` in Bun never mounts
 * because `typeof document === "undefined"`; the client mount itself stays a
 * P7 browser concern.
 */

import { describe, expect, test } from "bun:test";
import {
  Page,
  Yvee as YveeApp,
  createGuard as yCreateGuard,
  toURL as yToURL,
  use as yUse,
} from "yvee";
import type { ContextGuard, GuardContext, GuardResult } from "yvee";

function makeContext(overrides: Partial<GuardContext> = {}): GuardContext {
  return {
    app: { id: "mock-app" },
    page: { id: "mock-page" },
    url: yToURL("/lab/guard"),
    params: {},
    data: {},
    signal: new AbortController().signal,
    ...overrides,
  } as GuardContext;
}

/** Page stub: plain text body is enough for server-render probes. */
class StubPage extends Page {
  override body() {
    return "STUB_MARKER";
  }
}

class TargetPage extends Page {
  override body() {
    return "TARGET_MARKER";
  }
}

describe("createGuard — reusable factories", () => {
  test("arguments are bound at factory time and reused per guard", async () => {
    const seen: Array<{ role: string; path: string }> = [];
    const roleGuard = yCreateGuard((role: string) => (ctx: GuardContext) => {
      seen.push({ role, path: ctx.url.path });
      return ctx.data.role === role ? undefined : { kind: "stop" as const };
    });

    const admin = roleGuard("admin");
    const editor = roleGuard("editor");

    expect(await admin(makeContext({ data: { role: "admin" } }))).toBeUndefined();
    expect(await editor(makeContext({ data: { role: "admin" } }))).toEqual({ kind: "stop" });
    expect(await admin(makeContext({ data: { role: "guest" } }))).toEqual({ kind: "stop" });
    expect(seen).toEqual([
      { role: "admin", path: "/lab/guard" },
      { role: "editor", path: "/lab/guard" },
      { role: "admin", path: "/lab/guard" },
    ]);
  });

  test("multiple arguments are forwarded in order", async () => {
    const redirector = yCreateGuard((prefix: string, id: number) => (ctx) => ({
      kind: "redirect" as const,
      to: `${prefix}${ctx.params.id ?? id}`,
    }));

    expect(await redirector("/p/", 7)(makeContext({ params: { id: "9" } }))).toEqual({
      kind: "redirect",
      to: "/p/9",
    });
    expect(await redirector("/p/", 7)(makeContext())).toEqual({
      kind: "redirect",
      to: "/p/7",
    });
  });

  test("factory guards may be async and return the full rejection union", async () => {
    const asyncGuard = yCreateGuard((target: string) => async (ctx: GuardContext) => {
      await Promise.resolve();
      return ctx.data.ok === true ? { kind: "allow" as const } : { kind: "redirect" as const, to: target };
    });

    expect(await asyncGuard("/login")(makeContext({ data: { ok: true } }))).toEqual({
      kind: "allow",
    });
    expect(await asyncGuard("/login")(makeContext({ data: { ok: false } }))).toEqual({
      kind: "redirect",
      to: "/login",
    });
  });

  test("a no-argument factory produces an ordinary guard", async () => {
    const guard = yCreateGuard(() => () => ({ kind: "stop" as const }));
    expect(await guard()(makeContext())).toEqual({ kind: "stop" });
  });

  test("createGuard does not evaluate the guard until it is called", () => {
    let evaluations = 0;
    const factory = yCreateGuard(() => () => {
      evaluations += 1;
      return undefined;
    });

    const guard = factory();
    expect(evaluations).toBe(0);
    expect(typeof guard).toBe("function");
  });
});

describe("app.use — registration order and decisions", () => {
  test("app.use appends guards in call order and is chainable", async () => {
    const app = new YveeApp({ id: "order-app" });
    app.route("/order")(StubPage);

    const log: string[] = [];
    const record = (name: string, result?: GuardResult): ContextGuard => () => {
      log.push(name);
      return result;
    };

    const first = record("first");
    const second = record("second");
    const returned = app.use(first).use(second);

    expect(returned).toBe(app);

    const { status } = await app.server().withStatus({ url: "/order" });
    expect(status).toBe(200);
    expect(log).toEqual(["first", "second"]);
  });

  test("global guards run before page-level use() guards", async () => {
    const app = new YveeApp({ id: "global-first-app" });
    const log: string[] = [];

    const pageGuard: ContextGuard = () => {
      log.push("page");
      return undefined;
    };
    const globalGuard: ContextGuard = () => {
      log.push("global");
      return undefined;
    };

    class GuardedPage extends Page {
      override body() {
        return "GUARDED_PAGE";
      }
    }
    // `use(...)` is the class decorator; applying it manually avoids decorator
    // syntax and keeps the test runtime path identical.
    const Guarded = yUse(pageGuard)(GuardedPage);
    app.route("/guarded")(Guarded);
    app.use(globalGuard);

    const { status, html } = await app.server().withStatus({ url: "/guarded" });
    expect(status).toBe(200);
    expect(html).toContain("GUARDED_PAGE");
    expect(log).toEqual(["global", "page"]);
  });

  test("the class use() decorator prepends, so the last-applied guard runs first", async () => {
    const app = new YveeApp({ id: "decorator-order-app" });
    const log: string[] = [];

    const mark = (name: string): ContextGuard => () => {
      log.push(name);
      return undefined;
    };

    const first = mark("first");
    const second = mark("second");

    class DecoratedPage extends Page {
      override body() {
        return "DECORATED_PAGE";
      }
    }
    // Equivalent to:
    //   @use(second)
    //   @use(first)
    //   class ...
    // which applies bottom-up; `use` prepends, so `first` ends up first.
    yUse(second)(DecoratedPage);
    yUse(first)(DecoratedPage);
    app.route("/decorated")(DecoratedPage);

    await app.server().withStatus({ url: "/decorated" });
    expect(log).toEqual(["first", "second"]);
  });

  test("a global stop returns status 403 with reason guard-stop and skips later guards", async () => {
    const app = new YveeApp({ id: "stop-app" });
    app.route("/stop")(StubPage);

    const log: string[] = [];
    app.use(
      () => {
        log.push("stop");
        return { kind: "stop" };
      },
      () => {
        log.push("never");
        return undefined;
      },
    );

    const result = await app.server().withStatus({ url: "/stop" });
    expect(result.status).toBe(403);
    expect(result.reason).toBe("guard-stop");
    expect(result.html).toContain('data-error="403"');
    expect(result.html).not.toContain("STUB_MARKER");
    expect(log).toEqual(["stop"]);
  });

  test("a global redirect is followed during SSR and renders the target page", async () => {
    const app = new YveeApp({ id: "redirect-app" });
    app.route("/from")(StubPage);
    app.route("/to")(TargetPage);

    const log: string[] = [];
    app.use(
      (ctx) => {
        log.push("router");
        return ctx.url.path === "/from" ? { kind: "redirect", to: "/to" } : undefined;
      },
      () => {
        log.push("after");
        return undefined;
      },
    );

    const result = await app.server().withStatus({ url: "/from" });
    expect(result.status).toBe(200);
    expect(result.html).toContain("TARGET_MARKER");
    expect(result.html).not.toContain("STUB_MARKER");
    // First pass: router redirects (after not reached). Second pass renders
    // /to: both guards run again, router allows, after runs.
    expect(log).toEqual(["router", "router", "after"]);
  });

  test("page-level guards are only evaluated for that page", async () => {
    const app = new YveeApp({ id: "scoped-app" });
    const log: string[] = [];

    class OpenPage extends Page {
      override body() {
        return "OPEN_PAGE";
      }
    }
    const scoped: ContextGuard = () => {
      log.push("scoped");
      return undefined;
    };
    const GuardedOnly = yUse(scoped)(StubPage);

    app.route("/open")(OpenPage);
    app.route("/scoped")(GuardedOnly);

    await app.server().withStatus({ url: "/open" });
    expect(log).toEqual([]);

    await app.server().withStatus({ url: "/scoped" });
    expect(log).toEqual(["scoped"]);
  });
});

describe("server/browser boundary", () => {
  test("bun:test has no DOM, so hydration/mount behavior stays out of scope", () => {
    expect(typeof document).toBe("undefined");
    expect(typeof window).toBe("undefined");
  });
});
