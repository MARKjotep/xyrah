/**
 * P1 — aborting an SSR render with an `AbortSignal`.
 *
 * Characterizes `App.withStatus({ url, signal })` under cancellation:
 * - a signal aborted before the call rejects with `AbortError`;
 * - aborting after the render starts unwinds instead of emitting a partial
 *   document;
 * - a fresh render after an aborted one still succeeds.
 *
 * No timers: abort points are the caller's own synchronous/microtask turn.
 */

import { beforeAll, describe, expect, test } from "bun:test";

interface ServerStatusResult {
  html: string;
  status: number;
}

type Renderer = (request: { url: string | URL; signal?: AbortSignal }) => Promise<ServerStatusResult>;

type Outcome =
  | { kind: "html"; status: number; html: string }
  | { kind: "error"; error: unknown };

let App: Renderer;

beforeAll(async () => {
  const mod = await import("../../client");
  App = (mod as unknown as { default: Renderer }).default;
});

async function renderOutcome(url: string, signal: AbortSignal): Promise<Outcome> {
  try {
    const { html, status } = await App.withStatus({ url, signal });
    return { kind: "html", html, status };
  } catch (error) {
    return { kind: "error", error };
  }
}

function abortName(error: unknown): string | undefined {
  if (typeof error === "object" && error !== null && "name" in error) {
    return String((error as { name: unknown }).name);
  }
  return undefined;
}

/** Rejected with AbortError, or resolved with a complete document — never partial. */
function expectCleanUnwind(outcome: Outcome): void {
  if (outcome.kind === "error") {
    expect(abortName(outcome.error)).toBe("AbortError");
    return;
  }

  expect(outcome.html.startsWith("<!doctype html>")).toBe(true);
  expect(outcome.html).toContain("<html");
  expect(outcome.html.endsWith("</html>")).toBe(true);
}

describe("signal cancellation", () => {
  test("an already-aborted signal rejects with AbortError", async () => {
    const controller = new AbortController();
    controller.abort();

    const outcome = await renderOutcome("/about", controller.signal);

    expect(outcome.kind).toBe("error");
    if (outcome.kind === "error") {
      expect(abortName(outcome.error)).toBe("AbortError");
    }
  });

  test("aborting immediately after starting a render unwinds cleanly", async () => {
    const controller = new AbortController();
    const pending = App.withStatus({ url: "/garden", signal: controller.signal });
    controller.abort();

    let outcome: Outcome;
    try {
      const { html, status } = await pending;
      outcome = { kind: "html", html, status };
    } catch (error) {
      outcome = { kind: "error", error };
    }

    expectCleanUnwind(outcome);
    // A resolved result must be the finished page, not a truncated prefix.
    if (outcome.kind === "html") {
      expect(outcome.status).toBe(200);
      expect(outcome.html).toContain("The garden");
    }
  });

  test("aborting on the next microtask unwinds cleanly", async () => {
    const controller = new AbortController();
    const outcomePromise = renderOutcome("/", controller.signal);
    await Promise.resolve();
    controller.abort();

    expectCleanUnwind(await outcomePromise);
  });

  test("a fresh render succeeds after aborted renders", async () => {
    const aborted = new AbortController();
    aborted.abort();
    await renderOutcome("/", aborted.signal);

    const used = new AbortController();
    const pending = App.withStatus({ url: "/", signal: used.signal });
    used.abort();
    await renderOutcome("/about", used.signal);
    // Settle the in-flight call; it either rejects or finishes completely.
    try {
      await pending;
    } catch {
      // Expected AbortError path.
    }

    for (const path of ["/", "/about", "/garden"]) {
      const { html, status } = await App.withStatus({ url: path });
      expect(status).toBe(200);
      expect(html.startsWith("<!doctype html>")).toBe(true);
      expect(html.endsWith("</html>")).toBe(true);
    }
  });
});
