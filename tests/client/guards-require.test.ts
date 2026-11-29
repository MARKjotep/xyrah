/**
 * P5 — `requireGuard` unit contract (pure TS, mock `GuardContext`, no DOM).
 *
 * Runtime facts pinned here (yvee 0.1.2):
 * - `GuardResult` is `void | { kind: "allow" } | { kind: "stop" } |
 *   { kind: "redirect"; to: string; replace?: boolean }`.
 * - `GuardContext` is `{ app, page, url, params, data, signal }` — there is no
 *   `navigate()` helper (the plan's brief was wrong about this).
 * - `requireGuard` resolves `{ kind: "allow" }` on truthy and the fallback
 *   rejection on falsy; the fallback defaults to `{ kind: "stop" }`.
 * - Fallback factories are invoked only on rejection and receive the context.
 *
 * Guards are plain functions over a context object; nothing here touches
 * `window`/`document` (Bun's test runner has neither).
 */

import { describe, expect, test } from "bun:test";
import { requireGuard as yRequireGuard, toURL } from "yvee";
import type { ContextGuard, GuardContext, GuardResult } from "yvee";

/** Minimal stand-in for the runtime `GuardContext`; no DOM involved. */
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

function isRejection(result: GuardResult): result is Exclude<GuardResult, void | { kind: "allow" }> {
  return result !== undefined && result.kind !== "allow";
}

describe("requireGuard — predicate truth", () => {
  test("sync true resolves { kind: \"allow\" } so navigation proceeds", async () => {
    const guard = yRequireGuard(() => true);
    const result = await guard(makeContext());

    expect(result).toEqual({ kind: "allow" });
    expect(isRejection(result)).toBe(false);
  });

  test("async true is awaited before the decision", async () => {
    let settled = false;
    const guard = yRequireGuard(async () => {
      await Promise.resolve();
      settled = true;
      return true;
    });

    expect(settled).toBe(false);
    expect(await guard(makeContext())).toEqual({ kind: "allow" });
    expect(settled).toBe(true);
  });

  test("the predicate receives the exact context object", async () => {
    const context = makeContext({ params: { id: "42" }, data: { role: "admin" } });
    let seen: GuardContext | undefined;
    const guard = yRequireGuard((ctx) => {
      seen = ctx;
      return true;
    });

    await guard(context);
    expect(seen).toBe(context);
    expect(seen?.params.id).toBe("42");
    expect(seen?.data.role).toBe("admin");
  });

  test("predicate results are tested for truthiness, not strict true", async () => {
    // The implementation uses `await predicate(context) ? allow : fallback`,
    // so any truthy value allows. Pin the current behavior at the edge:
    // documented for the ledger, not relied on by the app.
    const guard = yRequireGuard((() => "yes") as unknown as () => boolean);
    expect(await guard(makeContext())).toEqual({ kind: "allow" });
  });
});

describe("requireGuard — fallback rejections", () => {
  test("false with no fallback defaults to { kind: \"stop\" }", async () => {
    const guard = yRequireGuard(() => false);
    expect(await guard(makeContext())).toEqual({ kind: "stop" });
  });

  test("false with a redirect object returns that exact target", async () => {
    const guard = yRequireGuard(() => false, { kind: "redirect", to: "/login" });
    expect(await guard(makeContext())).toEqual({ kind: "redirect", to: "/login" });
  });

  test("redirect fallback preserves replace when supplied", async () => {
    const guard = yRequireGuard(() => false, {
      kind: "redirect",
      to: "/login",
      replace: true,
    });
    expect(await guard(makeContext())).toEqual({
      kind: "redirect",
      to: "/login",
      replace: true,
    });
  });

  test("false with a stop object returns { kind: \"stop\" }", async () => {
    const guard = yRequireGuard(() => false, { kind: "stop" });
    expect(await guard(makeContext())).toEqual({ kind: "stop" });
  });

  test("fallback factory returns a rejection and sees the context", async () => {
    const context = makeContext({ params: { from: "lab" } });
    const seen: GuardContext[] = [];
    const guard = yRequireGuard(() => false, (ctx) => {
      seen.push(ctx);
      return { kind: "redirect", to: `/login?from=${ctx.params.from}` };
    });

    expect(await guard(context)).toEqual({ kind: "redirect", to: "/login?from=lab" });
    expect(seen).toEqual([context]);
    expect(seen[0]).toBe(context);
  });

  test("async fallback factory is awaited", async () => {
    const guard = yRequireGuard(async () => false, async (ctx) => {
      await Promise.resolve();
      return { kind: "redirect", to: `/denied${ctx.url.path}` };
    });

    expect(await guard(makeContext())).toEqual({ kind: "redirect", to: "/denied/lab/guard" });
  });

  test("fallback is not invoked when the predicate allows", async () => {
    let fallbackCalls = 0;
    const guard = yRequireGuard(
      () => true,
      () => {
        fallbackCalls += 1;
        return { kind: "stop" };
      },
    );

    expect(await guard(makeContext())).toEqual({ kind: "allow" });
    expect(fallbackCalls).toBe(0);
  });

  test("a throwing predicate propagates instead of silently allowing", async () => {
    const guard = yRequireGuard(() => {
      throw new Error("predicate exploded");
    });

    await expect(Promise.resolve(guard(makeContext()))).rejects.toThrow("predicate exploded");
  });
});

describe("requireGuard — guard factory shape", () => {
  test("returns a callable ContextGuard, not a decision", () => {
    const guard: ContextGuard = yRequireGuard(() => true);
    expect(typeof guard).toBe("function");
  });

  test("the same guard is reusable across independent contexts", async () => {
    const guard = yRequireGuard((ctx) => ctx.data.allowed === true);
    const allowed = makeContext({ data: { allowed: true } });
    const denied = makeContext({ data: { allowed: false } });

    expect(await guard(allowed)).toEqual({ kind: "allow" });
    expect(await guard(denied)).toEqual({ kind: "stop" });
    expect(await guard(allowed)).toEqual({ kind: "allow" });
  });
});
