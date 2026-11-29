/**
 * Read-only app contract for the repository's generated Xessa output.
 *
 * Asserts that the committed `.cssx` build matches the app-level conventions:
 * project media aliases, route/page CSS and class-map consistency, app-shell
 * tokens, fixed portable component tokens, the Gridy rename contract, the
 * absence of legacy style sources, and the expected page bindings.
 *
 * Verified on 2026-11-27 against `@xessa/compiler` 0.1.1 / `@xessa/cli` 0.1.1
 * and the committed `src/**` artifacts.
 */

import { describe, expect, test } from "bun:test";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { basename, dirname, join } from "node:path";

const REPO_ROOT = join(import.meta.dir, "..", "..");
const SRC = join(REPO_ROOT, "src");

function walk(directory: string): string[] {
  const entries: string[] = [];
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) entries.push(...walk(path));
    else if (entry.isFile()) entries.push(path);
  }
  return entries;
}

function read(path: string): string {
  return readFileSync(path, "utf8");
}

const FILES = walk(SRC);
const CSS_FILES = FILES.filter((file) => file.endsWith(".css"));
const MAP_FILES = FILES.filter((file) => file.endsWith("/css/index.js"));

function exportsOf(mapFile: string): Record<string, string> {
  const bindings: Record<string, string> = {};
  for (const match of read(mapFile).matchAll(/export const (\w+) = "([^"]+)";/g)) {
    bindings[match[1] as string] = match[2] as string;
  }
  return bindings;
}

describe("project media aliases", () => {
  test("xessa.config.json declares the app's breakpoint aliases", () => {
    const config = JSON.parse(read(join(REPO_ROOT, "xessa.config.json"))) as {
      media: Record<string, string>;
    };

    expect(config.media).toEqual({
      sm: "(min-width: 480px)",
      smd: "(min-width: 624px)",
      md: "(min-width: 768px)",
      lg: "(min-width: 1024px)",
      xl: "(min-width: 1280px)",
      "2xl": "(min-width: 1536px)",
      xxl: "(min-width: 1536px)",
      narrow: "(max-width: 760px)",
    });
  });
});

describe("route and page output contract", () => {
  test("every route-imported page stylesheet exists", () => {
    const routes = walk(join(SRC, "pages")).filter((file) => file.endsWith(".route.tsx"));
    expect(routes.length).toBeGreaterThanOrEqual(16);

    let imports = 0;
    for (const route of routes) {
      for (const match of read(route).matchAll(/from\s+"(\.[^"]+\.css)"/g)) {
        const target = join(dirname(route), match[1] as string);
        expect(existsSync(target)).toBe(true);
        imports += 1;
      }
    }
    expect(imports).toBeGreaterThanOrEqual(16);
  });

  test("every page map value appears in that page's stylesheet", () => {
    const pageMaps = MAP_FILES.filter((file) => file.includes("/pages/"));
    expect(pageMaps.length).toBeGreaterThanOrEqual(16);

    for (const mapFile of pageMaps) {
      const pageDirectory = dirname(dirname(mapFile));
      const cssFile = join(pageDirectory, `${basename(pageDirectory)}.css`);
      expect(existsSync(cssFile)).toBe(true);
      const css = read(cssFile);
      const bindings = exportsOf(mapFile);
      expect(Object.keys(bindings).length).toBeGreaterThan(0);
      for (const emitted of Object.values(bindings)) {
        expect(css).toContain(`.${emitted}`);
      }
    }
  });

  test("no map value is unresolved across all committed stylesheets", () => {
    const allCss = CSS_FILES.map(read).join("\n");
    for (const mapFile of MAP_FILES) {
      for (const emitted of Object.values(exportsOf(mapFile))) {
        expect(allCss).toContain(`.${emitted}`);
      }
    }
  });
});

describe("token portability", () => {
  test("the app shell declares only --app-* custom properties", () => {
    const appCss = read(join(SRC, "app.css"));
    const tokens = [...appCss.matchAll(/--[a-zA-Z0-9_-]+/g)].map((match) => match[0]);

    expect(tokens.length).toBeGreaterThan(0);
    expect(tokens.every((token) => token.startsWith("--app-"))).toBe(true);
    expect(tokens.some((token) => token.startsWith("--_"))).toBe(false);
    expect(tokens).toContain("--app-bgc");
    expect(tokens).toContain("--app-clr");
  });

  test("portable component stylesheets keep fixed --dk-*, --ios-*, --gy-* and --cg-* names", () => {
    const expected: Record<string, string[]> = {
      "pages/domkit/domkit.css": ["dk", "app"],
      "pages/ios-ui/ios-ui.css": ["ios"],
      "pages/gridy/gridy.css": ["gy", "cg", "app"],
    };

    for (const [relative, prefixes] of Object.entries(expected)) {
      const css = read(join(SRC, relative));
      const tokens = [...css.matchAll(/--([a-zA-Z0-9]+)-[a-zA-Z0-9_-]+/g)];
      expect(tokens.length).toBeGreaterThan(0);
      const used = new Set(tokens.map((match) => match[1] as string));
      expect([...used].sort()).toEqual([...prefixes].sort());
    }
  });
});

describe("Gridy rename contract", () => {
  test("the component and page maps export the renamed bindings", () => {
    const component = exportsOf(join(SRC, "components/css.gridy/css/index.js"));
    const page = exportsOf(join(SRC, "pages/gridy/css/index.js"));

    expect(component.cssButton).toBe("cg-cssButton");
    expect(component.cssStatus).toBe("cg-cssStatus");
    expect(component.cssButtonDanger).toBe("cg-cssButtonDanger");
    expect(page.pageBrand).toBe("gydemo-pageBrand");
    expect(page.pageButton).toBe("gydemo-pageButton");
    expect(page.pageShell).toBe("gydemo-pageShell");
    expect(page.cssButton).toBe("cg-cssButton");
  });

  test("no map value is a multi-class union and shared keys resolve identically", () => {
    const component = exportsOf(join(SRC, "components/css.gridy/css/index.js"));
    const page = exportsOf(join(SRC, "pages/gridy/css/index.js"));

    for (const mapFile of MAP_FILES) {
      for (const emitted of Object.values(exportsOf(mapFile))) {
        expect(emitted.split(/\s+/)).toHaveLength(1);
      }
    }
    for (const [key, emitted] of Object.entries(component)) {
      if (key in page) expect(page[key]).toBe(emitted);
    }
    expect(page.button).toBe("gy-button");
    expect(page.shell).toBe("cg-shell");
  });
});

describe("legacy source hygiene", () => {
  test("no .css.ts style sources and no legacy stylesheet-compiler strings remain", () => {
    // Built from code points so this check does not match itself.
    const legacyName = String.fromCharCode(115, 104, 119, 101, 101, 116);
    const legacyAt = `@${legacyName}`;

    const scanned = [
      ...FILES,
      ...walk(join(REPO_ROOT, "tests")),
      join(REPO_ROOT, "package.json"),
      join(REPO_ROOT, "bun.lock"),
    ];

    for (const file of scanned) {
      expect(file.endsWith(".css.ts") || file.endsWith(".css.tsx")).toBe(false);
      const text = read(file);
      expect(text.includes(legacyName)).toBe(false);
      expect(text.includes(legacyAt)).toBe(false);
    }
  });
});

describe("app shell and page bindings", () => {
  test("the shell and primary page maps expose their expected keys", () => {
    const expected: Record<string, string[]> = {
      "src/css/index.js": ["shell", "siteNav", "siteBrand", "navLink"],
      "src/pages/home/css/index.js": ["page", "heading", "card"],
      "src/pages/about/css/index.js": ["page", "card", "name"],
      "src/pages/garden/css/index.js": ["page", "heading", "grid"],
      "src/pages/domkit/css/index.js": ["container", "stack", "grid"],
      "src/pages/ios-ui/css/index.js": ["page", "container", "button", "_switch"],
      "src/pages/gridy/css/index.js": [
        "pageBrand",
        "pageButton",
        "pageShell",
        "cssButton",
      ],
      "src/pages/dashboard/css/index.js": ["layout", "sidebar", "brand"],
    };

    for (const [relative, keys] of Object.entries(expected)) {
      const bindings = exportsOf(join(REPO_ROOT, relative));
      for (const key of keys) expect(bindings[key]).toBeString();
    }
  });
});
