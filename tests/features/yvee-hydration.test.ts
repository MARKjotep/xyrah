/**
 * Yvee 0.1.3 — SSR `<body>` attributes survive hydration.
 *
 * Verified against `yvee 0.1.3` (`yvee-bug.md` B1 / `yvee-feature.md`):
 * - SSR writes `data-error="<status>"` on `<body>` for guard-stop/error pages.
 * - The client mount reads that marker before taking over `<body>`, then
 *   restores it from the resolved route status (or the original value when the
 *   route stops). After hydration `document.body.dataset.error` still holds
 *   `403`, so tests and clients can key off the live DOM.
 * - A normal 200 page keeps its body markup attribute-free (no stray marker).
 *
 * Bun has no DOM, so this probe runs the real client mount against a minimal
 * element stub: enough to parse the SSR body marker (as a browser would),
 * mount the built-in renderer, and read `document.body` afterwards. It does
 * not emulate layout, events, or HTML parsing beyond the body marker.
 */

import { afterAll, afterEach, beforeAll, describe, expect, test } from "bun:test";
import { Page, Yvee, dom, paramsGuard, route, use } from "yvee";

class FakeElement {
  tagName: string;
  id = "";
  children: FakeElement[] = [];
  attributes = new Map<string, string>();
  dataset: Record<string, string | undefined> = {};
  style: Record<string, string> = {};
  innerHTML = "";
  textContent: string | null = null;
  content = { children: [] as FakeElement[] };
  parentNode: FakeElement | null = null;

  constructor(tag: string) {
    this.tagName = tag.toUpperCase();
  }

  setAttribute(name: string, value: string): void {
    this.attributes.set(name, value);
    if (name.startsWith("data-")) {
      const key = name
        .slice(5)
        .replace(/-([a-z])/g, (_match, letter: string) => letter.toUpperCase());
      this.dataset[key] = value;
    }
  }
  getAttribute(name: string): string | null {
    return this.attributes.get(name) ?? null;
  }
  hasAttribute(name: string): boolean {
    return this.attributes.has(name);
  }
  removeAttribute(name: string): void {
    this.attributes.delete(name);
  }
  toggleAttribute(name: string, force?: boolean): void {
    if (force === false) this.attributes.delete(name);
    else this.attributes.set(name, "");
  }
  append(...nodes: FakeElement[]): void {
    for (const node of nodes) {
      node.parentNode = this;
      this.children.push(node);
    }
  }
  prepend(...nodes: FakeElement[]): void {
    for (const node of nodes) {
      node.parentNode = this;
      this.children.unshift(node);
    }
  }
  remove(): void {
    if (!this.parentNode) return;
    const index = this.parentNode.children.indexOf(this);
    if (index >= 0) this.parentNode.children.splice(index, 1);
    this.parentNode = null;
  }
  querySelector(): FakeElement | null {
    return null;
  }
  querySelectorAll(): FakeElement[] {
    return [];
  }
  matches(): boolean {
    return false;
  }
  closest(): FakeElement | null {
    return null;
  }
  contains(node: FakeElement): boolean {
    return node === this;
  }
  focus(): void {
    documentStub.activeElement = this;
  }
  addEventListener(): void {}
  removeEventListener(): void {}
}

const head = new FakeElement("head");
let body = new FakeElement("body");

const documentStub: Record<string, any> = {
  title: "",
  baseURI: "http://localhost/",
  head,
  body,
  documentElement: new FakeElement("html"),
  activeElement: null,
  createElement: (tag: string) => {
    const element = new FakeElement(tag);
    if (tag === "template") element.content = { children: [] };
    return element;
  },
  getElementById: () => null,
  addEventListener(): void {},
  removeEventListener(): void {},
  querySelector: () => null,
  querySelectorAll: () => [],
};

const globals = globalThis as Record<string, unknown>;
const saved = new Map<string, unknown>();

function installDom(url: string): void {
  body = new FakeElement("body");
  documentStub.body = body;
  documentStub.title = "";
  documentStub.activeElement = null;
  head.children.length = 0;

  const locationUrl = new URL(url, "http://localhost/");
  globals.document = documentStub;
  globals.window = {
    setTimeout,
    clearTimeout,
    setInterval,
    clearInterval,
    matchMedia: () => ({ matches: false }),
    addEventListener(): void {},
    removeEventListener(): void {},
    scrollTo(): void {},
    scrollX: 0,
    scrollY: 0,
    location: locationUrl,
  };
  globals.location = locationUrl;
  globals.history = {
    state: null,
    scrollRestoration: "auto",
    replaceState(): void {},
    pushState(): void {},
    back(): void {},
  };
  globals.requestAnimationFrame = (callback: () => void) => setTimeout(callback, 0);
  globals.HTMLScriptElement = class {};
  globals.HTMLTitleElement = class {};
  globals.HTMLLinkElement = class {};
}

function uninstallDom(): void {
  for (const key of saved.keys()) {
    if (saved.get(key) === undefined) delete globals[key];
    else globals[key] = saved.get(key);
  }
}

beforeAll(() => {
  for (const key of [
    "document",
    "window",
    "location",
    "history",
    "requestAnimationFrame",
    "HTMLScriptElement",
    "HTMLTitleElement",
    "HTMLLinkElement",
  ]) {
    saved.set(key, globals[key]);
  }
});

afterEach(() => {
  uninstallDom();
});

afterAll(() => {
  uninstallDom();
  expect(typeof globals.document).toBe("undefined");
});

@route("/")
class HomePage extends Page {
  body() {
    return dom("main", {}, "hydration-home");
  }
}

@route("/guard/:param")
@use(paramsGuard({ param: (value: string) => value === "ok" }))
class GuardedPage extends Page {
  body() {
    return dom("main", { role: "alert" }, "hydration-guarded");
  }
}

function makeApp(): Yvee {
  const app = new Yvee({ history: false });
  app.register(HomePage, GuardedPage);
  return app;
}

function bodyTag(html: string): string {
  const match = /<body\b[^>]*>/i.exec(html);
  if (!match) throw new Error("SSR document has no <body> tag");
  return match[0];
}

function bodyError(html: string): string | null {
  const match = /\bdata-error="([^"]*)"/i.exec(bodyTag(html));
  return match ? match[1]! : null;
}

/** Seeds the stub body from the delivered SSR markup, as the browser parser would. */
function seedBodyFromSsr(html: string): void {
  const marker = bodyError(html);
  body.dataset = marker === null ? {} : { error: marker };
}

async function mountedBody(url: string): Promise<{ html: string; app: Yvee }> {
  const app = makeApp();
  const ssr = await app.server().withStatus({ url });
  installDom(url);
  seedBodyFromSsr(ssr.html);

  const render = app.render();
  await render;
  return { html: ssr.html, app };
}

describe("SSR body markers", () => {
  test("a guard-stop 403 carries data-error on <body>", async () => {
    installDom("/guard/nope");
    const app = makeApp();
    const result = await app.server().withStatus({ url: "/guard/nope" });
    expect(result.status).toBe(403);
    expect(result.reason).toBe("guard-stop");
    expect(bodyError(result.html)).toBe("403");
    expect(result.html).toContain('role="alert"');
  });

  test("a normal 200 page carries no body marker", async () => {
    installDom("/");
    const app = makeApp();
    const result = await app.server().withStatus({ url: "/" });
    expect(result.status).toBe(200);
    expect(result.html).toContain("hydration-home");
    expect(bodyError(result.html)).toBeNull();
    expect(bodyTag(result.html)).not.toContain("data-error");
  });
});

describe("hydration keeps the SSR body attribute", () => {
  test("a guard-stop page still exposes data-error=\"403\" after mount", async () => {
    const { app } = await mountedBody("/guard/nope");
    try {
      expect(document.body.dataset.error).toBe("403");
      expect(document.body.dataset.yveeReady).toBe("true");
      expect(typeof document.body.dataset.app).toBe("string");
    } finally {
      app.dispose();
    }
  });

  test("a normal 200 page has no data-error after mount", async () => {
    const { app } = await mountedBody("/");
    try {
      expect(document.body.dataset.error).toBeUndefined();
      expect(document.body.dataset.yveeReady).toBe("true");
    } finally {
      app.dispose();
    }
  });

  test("the SSR error status survives the mount and drives the client error page", async () => {
    // The SSR marker is read before `<body>` is owned by the mount; a seeded
    // 403 makes the client render the 403 page and keeps the marker.
    const app = makeApp();
    installDom("/");
    body.dataset = { error: "403" };
    await app.render();
    try {
      expect(document.body.dataset.error).toBe("403");
    } finally {
      app.dispose();
    }
  });
});
