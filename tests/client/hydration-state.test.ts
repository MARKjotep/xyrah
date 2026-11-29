/**
 * Bun layer — the hydration lab's module-level `State`.
 *
 * Runtime facts pinned here (yvee 0.1.3):
 * - `renderDom(node)` resolves JSX into a `RenderedDOM` whose `ctx` is the
 *   server-side HTML snapshot. It is a string: mutating `State` afterwards does
 *   not rewrite an existing snapshot (no DOM exists in Bun). The *binding* is
 *   live — the `<output>`/`<ul>` context holds the exact `Stateful` instance the
 *   browser mount would subscribe to.
 * - The view's click handlers are ordinary functions on `attr.on.click`; they
 *   can be invoked directly at the render layer, driving the same code the
 *   browser runs on click.
 * - A fresh render of the view after a mutation reflects the new value because
 *   `count`/`items` are module-level singletons: every render of the module
 *   binds the same `Stateful` instances. That is the mechanism behind
 *   "survives client navigations" (the browser keeps the module instance alive;
 *   a full reload re-evaluates it).
 *
 * Bun has no DOM, so browser-side in-place node updates are pinned by
 * `tests/e2e/hydration.e2e.ts`. Here we pin identity, mutation, and re-render.
 */

import { describe, expect, test } from "bun:test";
import { renderDom } from "yvee";
import HydrationView from "../../src/pages/lab/hydration/hydration.view";

interface ReactiveState {
  value: unknown;
}

interface DomNode {
  tag: string;
  attr: Record<string, unknown> & {
    on?: Record<string, (...args: unknown[]) => unknown>;
  };
  ctx: unknown[];
}

async function asElement(node: unknown): Promise<DomNode | undefined> {
  const value = (await node) as DomNode | string | number | null | undefined;
  if (!value || typeof value !== "object") return undefined;
  return typeof value.tag === "string" ? value : undefined;
}

async function find(node: unknown, testId: string): Promise<DomNode | undefined> {
  const element = await asElement(node);
  if (!element) return undefined;
  if (element.attr["data-testid"] === testId) return element;
  for (const child of element.ctx ?? []) {
    const hit = await find(child, testId);
    if (hit) return hit;
  }
  return undefined;
}

async function byTestId(root: unknown, testId: string): Promise<DomNode> {
  const hit = await find(root, testId);
  if (!hit) throw new Error(`No element with data-testid="${testId}" in the rendered view.`);
  return hit;
}

/** Element tag name + text content, used for the reset button (no testid). */
async function findByLabel(node: unknown, tag: string, label: string): Promise<DomNode | undefined> {
  const element = await asElement(node);
  if (!element) return undefined;
  if (element.tag === tag) {
    const text = (await Promise.all((element.ctx ?? []).map((child) => childText(child)))).join("").trim();
    if (text === label) return element;
  }
  for (const child of element.ctx ?? []) {
    const hit = await findByLabel(child, tag, label);
    if (hit) return hit;
  }
  return undefined;
}

async function childText(node: unknown): Promise<string> {
  const value = await node;
  if (typeof value === "string" || typeof value === "number") return String(value);
  const element = await asElement(value);
  if (!element) return "";
  const parts = await Promise.all((element.ctx ?? []).map((child) => childText(child)));
  return parts.join("");
}

async function resetButton(root: unknown): Promise<DomNode> {
  const hit = await findByLabel(root, "button", "Reset");
  if (!hit) throw new Error('No <button>Reset</button> in the rendered view.');
  return hit;
}

/** The `Stateful` binding rendered inside an element's children. */
function reactiveOf(node: DomNode): ReactiveState {
  const state = (node.ctx ?? []).find(
    (child) => typeof child === "object" && child !== null && "value" in child,
  );
  if (!state) throw new Error(`<${node.tag}> has no reactive state child.`);
  return state as ReactiveState;
}

function clickHandlerOf(node: DomNode): () => unknown {
  const handler = node.attr.on?.click;
  if (typeof handler !== "function") {
    throw new Error(`<${node.tag}> has no click handler.`);
  }
  return handler;
}

async function renderView(): Promise<{ tree: DomNode; html: string }> {
  const tree = (await HydrationView({ page: {} as never })) as unknown as DomNode;
  const html = (await renderDom(tree as never)).ctx;
  return { tree, html };
}

describe("hydration view — SSR snapshot", () => {
  test("initial markup carries the testids, a zero counter, and alpha/beta", async () => {
    const { html } = await renderView();

    for (const id of [
      "hydration-count",
      "hydration-increment",
      "hydration-append",
      "hydration-list",
    ]) {
      expect(html).toContain(`data-testid="${id}"`);
    }

    expect(html).toMatch(/>0<\/output>/);
    expect(html).toMatch(/>alpha<\/li>/);
    expect(html).toMatch(/>beta<\/li>/);
  });

  test("the output and list bind one reactive State each", async () => {
    const { tree } = await renderView();
    const counter = reactiveOf(await byTestId(tree, "hydration-count"));
    const items = reactiveOf(await byTestId(tree, "hydration-list"));

    expect(counter.value).toBe(0);
    expect(Array.isArray(items.value)).toBe(true);
    expect((items.value as unknown[]).length).toBe(2);
  });
});

describe("hydration view — post-render mutations", () => {
  test("increment mutates the bound counter State; reset clears it", async () => {
    const { tree } = await renderView();
    const counter = reactiveOf(await byTestId(tree, "hydration-count"));
    const increment = clickHandlerOf(await byTestId(tree, "hydration-increment"));
    const reset = clickHandlerOf(await resetButton(tree));

    const start = counter.value as number;

    await increment();
    await increment();
    expect(counter.value).toBe(start + 2);

    await reset();
    expect(counter.value).toBe(0);

    // The snapshot is not rewritten (no DOM in Bun); a fresh render reflects
    // the mutated singleton, which is what the browser mount binds on mount.
    const rerendered = await renderView();
    expect(rerendered.html).toMatch(/>0<\/output>/);
  });

  test("reset leaves the list untouched", async () => {
    const { tree } = await renderView();
    const items = reactiveOf(await byTestId(tree, "hydration-list"));
    const increment = clickHandlerOf(await byTestId(tree, "hydration-increment"));
    const reset = clickHandlerOf(await resetButton(tree));
    const before = (items.value as unknown[]).length;

    await increment();
    await reset();
    expect((items.value as unknown[]).length).toBe(before);
  });

  test("append replaces the list State array with one more item", async () => {
    const { tree } = await renderView();
    const items = reactiveOf(await byTestId(tree, "hydration-list"));
    const append = clickHandlerOf(await byTestId(tree, "hydration-append"));

    const before = (items.value as unknown[]).length;
    const previous = items.value;

    await append();

    expect((items.value as unknown[]).length).toBe(before + 1);
    // `items.value = [...items.value, <li>…]`: a new array, not an in-place push.
    expect(items.value).not.toBe(previous);

    const { html } = await renderView();
    expect(html).toContain(`>item ${before + 1}</li>`);
    expect(html).toMatch(/>alpha<\/li>/);
    expect(html).toMatch(/>beta<\/li>/);
  });
});

describe("hydration view — module-level identity (navigation survival)", () => {
  test("re-importing the view reuses the same module and default export", async () => {
    const first = await import("../../src/pages/lab/hydration/hydration.view");
    const second = await import("../../src/pages/lab/hydration/hydration.view");

    expect(second).toBe(first);
    expect(second.default).toBe(first.default);
  });

  test("two independent renders bind the exact same counter and list States", async () => {
    const first = await HydrationView({ page: {} as never });
    const second = await HydrationView({ page: {} as never });

    const firstCounter = reactiveOf(await byTestId(first, "hydration-count"));
    const secondCounter = reactiveOf(await byTestId(second, "hydration-count"));
    const firstItems = reactiveOf(await byTestId(first, "hydration-list"));
    const secondItems = reactiveOf(await byTestId(second, "hydration-list"));

    expect(secondCounter).toBe(firstCounter);
    expect(secondItems).toBe(firstItems);

    // A mutation driven through the first render is visible through the second:
    // this is the module-level survival mechanism a client navigation relies on.
    const before = firstCounter.value as number;
    await clickHandlerOf(await byTestId(first, "hydration-increment"))();
    expect(secondCounter.value).toBe(before + 1);

    const html = (await renderDom(await HydrationView({ page: {} as never }))).ctx;
    expect(html).toMatch(new RegExp(`>${before + 1}<\\/output>`));

    await clickHandlerOf(await resetButton(first))();
    expect(secondCounter.value).toBe(0);
  });
});
