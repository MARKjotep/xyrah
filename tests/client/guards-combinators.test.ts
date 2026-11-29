/**
 * P5 — `allGuards` / `whenGuard` / `paramsGuard` unit contract.
 *
 * Runtime facts pinned here (yvee 0.1.2, verified by evaluation-order spies):
 * - `allGuards` evaluates guards sequentially, awaits each, and returns the
 *   **first** non-`{ kind: "allow" }` decision; later guards are not evaluated.
 *   `void` and `{ kind: "allow" }` both continue.
 * - Every guard is preceded by `context.signal.throwIfAborted()`, so an aborted
 *   signal rejects before the next guard runs.
 * - `whenGuard(false, guard)` short-circuits to `{ kind: "allow" }` without
 *   calling the guard; the predicate always runs.
 * - `paramsGuard` is `requireGuard` over the validator map: a missing param or
 *   a failing validator rejects with `{ kind: "stop" }` by default; validators
 *   receive `(value, context)` and stop at the first failure.
 *
 * No DOM: mock contexts are enough for all three combinators.
 */

import { describe, expect, test } from "bun:test";
import {
  allGuards as yAllGuards,
  paramsGuard as yParamsGuard,
  toURL,
  whenGuard as yWhenGuard,
} from "yvee";
import type { ContextGuard, GuardContext, GuardResult } from "yvee";

function makeContext(overrides: Partial<GuardContext> = {}): GuardContext {
  return {
    app: { id: "mock-app" },
    page: { id: "mock-page" },
    url: toURL("/lab/guard"),
    params: {},
    data: {},
    signal: new AbortController().signal,
    ...overrides,
  } as GuardContext;
}

/** Build a guard that records its own evaluation in a shared log. */
function spyGuard(
  name: string,
  log: string[],
  result?: GuardResult,
  options: { async?: boolean } = {},
): ContextGuard {
  if (options.async) {
    return async () => {
      log.push(`${name}:start`);
      await Promise.resolve();
      log.push(`${name}:end`);
      return result;
    };
  }
  return () => {
    log.push(name);
    return result;
  };
}

describe("allGuards — ordering and first decision", () => {
  test("all guards pass → { kind: \"allow\" }", async () => {
    const log: string[] = [];
    const guard = yAllGuards(
      spyGuard("a", log),
      spyGuard("b", log, { kind: "allow" }),
      spyGuard("c", log),
    );

    expect(await guard(makeContext())).toEqual({ kind: "allow" });
    expect(log).toEqual(["a", "b", "c"]);
  });

  test("first stop wins and later guards are not evaluated", async () => {
    const log: string[] = [];
    const guard = yAllGuards(
      spyGuard("allow", log),
      spyGuard("stop", log, { kind: "stop" }),
      spyGuard("never", log, { kind: "redirect", to: "/unreachable" }),
    );

    expect(await guard(makeContext())).toEqual({ kind: "stop" });
    expect(log).toEqual(["allow", "stop"]);
  });

  test("first redirect wins and later guards are not evaluated", async () => {
    const log: string[] = [];
    const guard = yAllGuards(
      spyGuard("redirect", log, { kind: "redirect", to: "/login" }),
      spyGuard("never", log, { kind: "stop" }),
    );

    expect(await guard(makeContext())).toEqual({ kind: "redirect", to: "/login" });
    expect(log).toEqual(["redirect"]);
  });

  test("a void decision is treated as allow and evaluation continues", async () => {
    const log: string[] = [];
    const guard = yAllGuards(
      spyGuard("void", log, undefined),
      spyGuard("after", log, { kind: "stop" }),
    );

    expect(await guard(makeContext())).toEqual({ kind: "stop" });
    expect(log).toEqual(["void", "after"]);
  });

  test("guards are awaited sequentially, not started concurrently", async () => {
    const log: string[] = [];
    const guard = yAllGuards(
      spyGuard("first", log, undefined, { async: true }),
      spyGuard("second", log, undefined, { async: true }),
    );

    expect(await guard(makeContext())).toEqual({ kind: "allow" });
    expect(log).toEqual(["first:start", "first:end", "second:start", "second:end"]);
  });

  test("an already-aborted signal rejects before the first guard runs", async () => {
    const log: string[] = [];
    const controller = new AbortController();
    controller.abort(new Error("navigation cancelled"));

    const guard = yAllGuards(spyGuard("never", log, { kind: "allow" }));
    await expect(Promise.resolve(guard(makeContext({ signal: controller.signal })))).rejects.toThrow(
      "navigation cancelled",
    );
    expect(log).toEqual([]);
  });

  test("allGuards with no guards resolves allow", async () => {
    expect(await yAllGuards()(makeContext())).toEqual({ kind: "allow" });
  });
});

describe("whenGuard — conditional evaluation", () => {
  test("false predicate returns allow without calling the guard", async () => {
    let guardCalls = 0;
    let predicateCalls = 0;
    const guard = yWhenGuard(
      () => {
        predicateCalls += 1;
        return false;
      },
      () => {
        guardCalls += 1;
        return { kind: "stop" };
      },
    );

    expect(await guard(makeContext())).toEqual({ kind: "allow" });
    expect(predicateCalls).toBe(1);
    expect(guardCalls).toBe(0);
  });

  test("true predicate applies the guard's decision", async () => {
    const guard = yWhenGuard(
      () => true,
      () => ({ kind: "redirect", to: "/gated" }),
    );

    expect(await guard(makeContext())).toEqual({ kind: "redirect", to: "/gated" });
  });

  test("async predicate is awaited and receives the context", async () => {
    const context = makeContext({ params: { mode: "locked" } });
    let seen: GuardContext | undefined;
    const guard = yWhenGuard(
      async (ctx) => {
        seen = ctx;
        return ctx.params.mode === "locked";
      },
      () => ({ kind: "stop" }),
    );

    expect(await guard(context)).toEqual({ kind: "stop" });
    expect(seen).toBe(context);
  });

  test("an async guard result is returned as-is", async () => {
    const guard = yWhenGuard(
      async () => true,
      async () => ({ kind: "redirect", to: "/async-target" }),
    );

    expect(await guard(makeContext())).toEqual({ kind: "redirect", to: "/async-target" });
  });
});

describe("paramsGuard — route parameter validation", () => {
  test("all present and valid params allow", async () => {
    const seen: Array<[string, string]> = [];
    const guard = yParamsGuard({
      lang: (value, ctx) => {
        seen.push([value, (ctx.app as { id: string }).id]);
        return value === "en";
      },
      page: (value) => value === "2",
    });

    expect(await guard(makeContext({ params: { lang: "en", page: "2" } }))).toEqual({
      kind: "allow",
    });
    expect(seen).toEqual([["en", "mock-app"]]);
  });

  test("a failing validator rejects with the default { kind: \"stop\" }", async () => {
    const guard = yParamsGuard({ param: (value) => /^[a-z0-9-]+$/.test(value) });

    expect(await guard(makeContext({ params: { param: "hello" } }))).toEqual({ kind: "allow" });
    expect(await guard(makeContext({ params: { param: "NOT_A_SLUG" } }))).toEqual({ kind: "stop" });
  });

  test("a missing param rejects without calling its validator", async () => {
    let calls = 0;
    const guard = yParamsGuard({
      id: () => {
        calls += 1;
        return true;
      },
    });

    expect(await guard(makeContext({ params: {} }))).toEqual({ kind: "stop" });
    expect(calls).toBe(0);
  });

  test("validation stops at the first failing validator", async () => {
    const log: string[] = [];
    const guard = yParamsGuard({
      first: () => {
        log.push("first");
        return false;
      },
      second: () => {
        log.push("second");
        return true;
      },
    });

    expect(await guard(makeContext({ params: { first: "x", second: "y" } }))).toEqual({
      kind: "stop",
    });
    expect(log).toEqual(["first"]);
  });

  test("a redirect fallback object is returned on failure", async () => {
    const guard = yParamsGuard({ id: (value) => value === "42" }, {
      kind: "redirect",
      to: "/invalid-param",
    });

    expect(await guard(makeContext({ params: { id: "nope" } }))).toEqual({
      kind: "redirect",
      to: "/invalid-param",
    });
  });

  test("an async fallback factory receives the context", async () => {
    const context = makeContext({ params: { id: "bad" } });
    const guard = yParamsGuard({ id: (value) => value === "42" }, async (ctx) => ({
      kind: "redirect",
      to: `/p/${ctx.params.id}/invalid`,
    }));

    expect(await guard(context)).toEqual({ kind: "redirect", to: "/p/bad/invalid" });
  });

  test("async validators are awaited", async () => {
    const guard = yParamsGuard({
      id: async (value) => {
        await Promise.resolve();
        return value === "ok";
      },
    });

    expect(await guard(makeContext({ params: { id: "ok" } }))).toEqual({ kind: "allow" });
    expect(await guard(makeContext({ params: { id: "bad" } }))).toEqual({ kind: "stop" });
  });

  test("a valid empty validator map allows", async () => {
    expect(await yParamsGuard({})(makeContext({ params: { ignored: "x" } }))).toEqual({
      kind: "allow",
    });
  });
});
