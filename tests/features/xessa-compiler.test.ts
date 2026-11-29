/**
 * Extended capability suite for `@xessa/compiler` 0.1.1.
 *
 * Pins the CSS language, the compiler API and the documented output contracts
 * against the installed package. Findings that diverge from the specification
 * are recorded under `.ai/frameworks/Xessa/`; where behavior differs from the
 * prose, the test asserts the *actual* behavior with a neutral name instead of
 * failing.
 *
 * Verified on 2026-11-27 against:
 * - `@xessa/compiler` 0.1.1 (`node_modules/@xessa/compiler/package.json`, `bun.lock`)
 */

import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { compile, format, parse } from "@xessa/compiler";
import type { CompileOptions } from "@xessa/compiler";

const ROOT = mkdtempSync(join(tmpdir(), "xessa-compiler-"));
const FILE = "src/entry.cssx";

function options(extra: Partial<CompileOptions> = {}): CompileOptions {
  return { file: FILE, workspaceRoot: ROOT, ...extra };
}

/** Write a module into the temporary workspace. */
function module(relative: string, source: string): string {
  const path = join(ROOT, relative);
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, source);
  return relative;
}

function codes(result: { diagnostics: readonly { code: string; severity: string }[] }): string[] {
  return result.diagnostics.map((diagnostic) => `${diagnostic.code}/${diagnostic.severity}`);
}

function css(result: { css?: string }): string {
  return result.css ?? "";
}

function js(result: { js?: string }): string {
  return result.js ?? "";
}

beforeAll(() => {
  mkdirSync(join(ROOT, "src"), { recursive: true });
});

afterAll(() => {
  rmSync(ROOT, { recursive: true, force: true });
});

describe("rules, class maps and naming", () => {
  test("base declarations emit prefixed CSS and a camelCase map with classes", async () => {
    const result = await compile(
      `@setup { prefix: "ui"; }\n.card { color: red; display: flex; }`,
      options(),
    );

    expect(css(result)).toBe(".ui-card{color:red;display:flex;}");
    expect(js(result)).toBe('export const card = "ui-card";\n');
    expect(Object.keys(result.classes)).toEqual(["card"]);
    expect(result.classes.card).toBe("ui-card");
    expect(result.diagnostics).toEqual([]);
  });

  test("nested pseudo, pseudo-element, child, descendant and compound selectors flatten", async () => {
    const result = await compile(
      `@setup { prefix: "ui"; }\n.card {
        &:hover { opacity: 0.5; }
        &::before { content: ""; }
        & > .icon { width: 1px; }
        .bare { height: 2px; }
        &.is-active { color: blue; }
      }`,
      options(),
    );

    expect(result.css).toBe(
      ".ui-card:hover{opacity:0.5;}.ui-card::before{content:\"\";}.ui-card > .ui-icon{width:1px;}" +
        ".ui-card .ui-bare{height:2px;}.ui-card.ui-is-active{color:blue;}",
    );
    expect(Object.keys(result.classes)).toEqual(["card", "icon", "bare", "is-active"]);
    expect(result.classes.icon).toBe("ui-icon");
    expect(result.classes.bare).toBe("ui-bare");
    expect(result.classes["is-active"]).toBe("ui-is-active");
  });

  test("mixed selector lists prefix each class token, not the list", async () => {
    const result = await compile(
      `@setup { prefix: "ui"; }\n.a, .b:hover, .c.d { color: red; }`,
      options(),
    );

    expect(result.css).toBe(".ui-a, .ui-b:hover, .ui-c.ui-d{color:red;}");
    expect(Object.keys(result.classes)).toEqual(["a", "b", "c", "d"]);
  });

  test("attribute selectors pass through with only class tokens prefixed", async () => {
    const result = await compile(
      `@setup { prefix: "ui"; }\n.card[data-x="a.b"] { color: red; &[aria-expanded="true"]:hover { color: blue; } }`,
      options(),
    );

    expect(result.css).toBe(
      '.ui-card[data-x="a.b"]{color:red;}.ui-card[data-x="a.b"][aria-expanded="true"]:hover{color:blue;}',
    );
    expect(Object.keys(result.classes)).toEqual(["card"]);
    expect(result.css).not.toContain("ui-a.b");
  });

  test(":global classes pass through and never enter the map", async () => {
    const result = await compile(
      `@setup { prefix: "ui"; }\n:global(.x) .card { color: red; } .card :global(.y) { color: blue; }`,
      options(),
    );

    expect(result.css).toBe(".x .ui-card{color:red;}.ui-card .y{color:blue;}");
    expect(Object.keys(result.classes)).toEqual(["card"]);
  });

  test('naming.strategy "none" keeps authored names even when a prefix is set', async () => {
    const result = await compile(
      `@setup { prefix: "ui"; }\n.card { color: red; }`,
      options({ prefix: "ui", naming: { strategy: "none" } }),
    );

    expect(result.css).toBe(".card{color:red;}");
    expect(result.classes.card).toBe("card");
  });

  test("the map is in first-appearance order across nested rules", async () => {
    const result = await compile(
      `@setup { prefix: "ui"; }\n.z { color: red; }\n.a { color: blue; }\n.z:hover { color: green; }\n.b { color: black; }`,
      options(),
    );

    expect(Object.keys(result.classes)).toEqual(["z", "a", "b"]);
    expect(js(result)).toBe(
      'export const z = "ui-z";\nexport const a = "ui-a";\nexport const b = "ui-b";\n',
    );
  });
});

describe("reserved words and identifier collisions", () => {
  test(".switch exports _switch with one XESSA4001 warning", async () => {
    const result = await compile(
      `@setup { prefix: "ui"; }\n.switch { color: red; }`,
      options(),
    );

    expect(css(result)).toBe(".ui-switch{color:red;}");
    expect(js(result)).toBe('export const _switch = "ui-switch";\n');
    expect(codes(result)).toEqual(["XESSA4001/warning"]);
    expect(result.diagnostics[0]?.message).toContain("_switch");
  });

  test('a digit-leading class (".\\32 col") exports _2col with one warning', async () => {
    const result = await compile(
      `@setup { prefix: "ui"; }\n.\\32 col { color: red; }`,
      options(),
    );

    expect(css(result)).toBe(".ui-2col{color:red;}");
    expect(js(result)).toBe('export const _2col = "ui-2col";\n');
    expect(codes(result)).toEqual(["XESSA4001/warning"]);
  });

  test("foo-bar and fooBar collide into fooBar and fooBar_2 with one warning", async () => {
    const result = await compile(
      `@setup { prefix: "ui"; }\n.foo-bar { color: red; } .fooBar { color: blue; }`,
      options(),
    );

    expect(js(result)).toBe(
      'export const fooBar = "ui-foo-bar";\nexport const fooBar_2 = "ui-fooBar";\n',
    );
    expect(codes(result)).toEqual(["XESSA4001/warning"]);
    expect(result.diagnostics[0]?.message).toContain("fooBar_2");
  });
});

describe("compile-time variables and namespaces", () => {
  test("unqualified variables substitute their token sequences", async () => {
    module("src/vars.cssx", `@variables { spacing: 12px; radius: 8px; }`);

    const result = await compile(
      `@use "./vars.cssx";\n@variables { gap: 4px; }\n.card { padding: $spacing; margin: $gap; }`,
      options(),
    );

    expect(css(result)).toBe(".card{padding:12px;margin:4px;}");
    expect(result.dependencies).toEqual(["src/vars.cssx"]);
  });

  test("$ns.member addresses a namespaced import member", async () => {
    module("src/ns-vars.cssx", `@variables { gap: 8px; }`);

    const result = await compile(
      `@use "./ns-vars.cssx" as layout;\n.card { padding: $layout.gap; }`,
      options(),
    );

    expect(css(result)).toBe(".card{padding:8px;}");
    expect(result.diagnostics).toEqual([]);
  });

  test("a local definition shadows an unqualified import of the same name", async () => {
    module("src/shadow.cssx", `@variables { spacing: 12px; }`);

    const result = await compile(
      `@use "./shadow.cssx";\n@variables { spacing: 99px; }\n.card { padding: $spacing; }`,
      options(),
    );

    expect(css(result)).toBe(".card{padding:99px;}");
    expect(result.diagnostics).toEqual([]);
  });

  test("an undefined token is XESSA2001 and the declaration is omitted", async () => {
    const result = await compile(`.card { padding: $nope; }`, options());

    expect(css(result)).toBe("");
    expect(codes(result)).toEqual(["XESSA2001/error"]);
    expect(result.diagnostics[0]?.message).toContain("$nope");
  });

  test("duplicate local definitions are XESSA2001 and the first value wins", async () => {
    const result = await compile(
      `@variables { a: 1px; a: 2px; }\n.card { padding: $a; }`,
      options(),
    );

    expect(css(result)).toBe(".card{padding:1px;}");
    expect(codes(result)).toEqual(["XESSA2001/error"]);
    expect(result.diagnostics[0]?.message).toContain("Duplicate local");
  });
});

describe("runtime tokens", () => {
  test("base and @dark values emit :root, a dark @media block and var() references", async () => {
    const result = await compile(
      `@setup { prefix: "ui"; }\n@runtime { primary: #2563eb @dark #60a5fa; }\n.card { color: $primary; }`,
      options(),
    );

    expect(result.css).toBe(
      ":root{--ui-primary:#2563eb;}" +
        "@media (prefers-color-scheme: dark){:root{--ui-primary:#60a5fa;}}" +
        ".ui-card{color:var(--ui-primary);}",
    );
    expect(result.classes.card).toBe("ui-card");
  });

  test("the consuming entry's prefix, not the defining module's, names the property", async () => {
    module("src/theme.cssx", `@setup { prefix: "dk"; }\n@runtime { brand: #0f0 @dark #00f; }`);

    const result = await compile(
      `@setup { prefix: "ui"; }\n@use "./theme.cssx" styles;\n.card { color: $brand; }`,
      options(),
    );

    expect(result.css).toContain(":root{--ui-brand:#0f0;}");
    expect(result.css).toContain(".ui-card{color:var(--ui-brand);}");
    expect(result.css).not.toContain("--dk-brand");
  });

  test("every segment carries only its own !important", async () => {
    const result = await compile(
      `@setup { prefix: "ui"; }\n.b { padding: 10px !important @md 20px; }`,
      options(),
    );

    expect(result.css).toBe(
      ".ui-b{padding:10px !important;}@media (min-width: 768px){.ui-b{padding:20px;}}",
    );
  });

  test("namespaced unreferenced tokens are omitted while unqualified imports emit all", async () => {
    module("src/palette.cssx", `@variables { spacing: 1px; }\n@runtime { accent: #f00; }`);

    const namespaced = await compile(
      `@use "./palette.cssx" as p;\n.card { color: red; }`,
      options(),
    );
    const unqualified = await compile(
      `@use "./palette.cssx";\n.card { color: red; }`,
      options(),
    );

    expect(namespaced.css).toBe(".card{color:red;}");
    expect(unqualified.css).toBe(":root{--accent:#f00;}.card{color:red;}");
  });

  test("the entry's runtime definition overrides an imported property without a diagnostic", async () => {
    module("src/override.cssx", `@runtime { x: red; }`);

    const result = await compile(
      `@setup { prefix: "ui"; }\n@use "./override.cssx" styles;\n@runtime { x: blue; }\n.card { color: $x; }`,
      options(),
    );

    expect(result.css).toContain(":root{--ui-x:blue;}");
    expect(result.diagnostics).toEqual([]);
  });

  // Fixed `runtime-token-merge-order-first-wins` bug: Xessa 0.1.1 merges two
  // unqualified `styles` imports by order (SPECIFICATION.md §6.2, ADR-0016),
  // emitting the later module's single custom property without a diagnostic.
  test("two style-imported modules with one runtime property keep the later value", async () => {
    module("src/one.cssx", `@runtime { x: red; }`);
    module("src/two.cssx", `@runtime { x: green; }`);

    const forward = await compile(
      `@use "./one.cssx" styles;\n@use "./two.cssx" styles;\n.card { color: red; }`,
      options(),
    );

    expect(forward.css.match(/:root/g) ?? []).toHaveLength(1);
    expect(forward.css).toBe(":root{--x:green;}.card{color:red;}");
    expect(forward.css).not.toContain("--x:red");
    expect(codes(forward)).toEqual([]);

    // Reversing the imports reverses the winner: merge order decides.
    const reverse = await compile(
      `@use "./two.cssx" styles;\n@use "./one.cssx" styles;\n.card { color: red; }`,
      options(),
    );

    expect(reverse.css.match(/:root/g) ?? []).toHaveLength(1);
    expect(reverse.css).toBe(":root{--x:red;}.card{color:red;}");
    expect(reverse.css).not.toContain("--x:green");
    expect(codes(reverse)).toEqual([]);
  });

  test("a referenced $name across two style imports still reports ambiguity", async () => {
    module("src/one.cssx", `@runtime { x: red; }`);
    module("src/two.cssx", `@runtime { x: green; }`);

    const result = await compile(
      `@use "./one.cssx" styles;\n@use "./two.cssx" styles;\n.card { color: $x; }`,
      options(),
    );

    // The merge-order fix only silences the unreferenced case; a referenced
    // unqualified name remains XESSA2001 with first-provider recovery.
    expect(codes(result)).toEqual(["XESSA2001/error"]);
    expect(result.diagnostics[0]?.message).toContain("Ambiguous unqualified import");
    expect(result.css).toContain("--x:green");
  });

  test("a native :root plus native dark @media imported with styles is merged", async () => {
    module(
      "src/theme-native.cssx",
      `:root { --dk-bgc: #fff; }\n@media (prefers-color-scheme: dark) { :root { --dk-bgc: #000; } }\n.thing { color: var(--dk-bgc); }`,
    );

    const result = await compile(
      `@setup { prefix: "ui"; }\n@use "./theme-native.cssx" styles;\n.card { color: var(--dk-bgc); }`,
      options(),
    );

    expect(result.css).toBe(
      ":root{--dk-bgc:#fff;}" +
        "@media (prefers-color-scheme: dark){:root{--dk-bgc:#000;}}" +
        ".thing{color:var(--dk-bgc);}.ui-card{color:var(--dk-bgc);}",
    );
    expect(Object.keys(result.classes)).toEqual(["thing", "card"]);
  });
});

describe("media aliases and grouping", () => {
  test("inline variants and a combined @lg+dark emit authored-order media blocks", async () => {
    const result = await compile(
      `@setup { prefix: "ui"; }\n.b { padding: 12px @md 20px @lg+dark 30px; }`,
      options(),
    );

    expect(result.css).toBe(
      ".ui-b{padding:12px;}" +
        "@media (min-width: 768px){.ui-b{padding:20px;}}" +
        "@media (min-width: 1024px) and (prefers-color-scheme: dark){.ui-b{padding:30px;}}",
    );
  });

  test("project-level media aliases resolve in compile options", async () => {
    const result = await compile(
      `@setup { prefix: "ui"; }\n.b { padding: 12px @brand 20px; }`,
      options({ media: { brand: "(min-width: 900px)" } }),
    );

    expect(result.css).toBe(
      ".ui-b{padding:12px;}@media (min-width: 900px){.ui-b{padding:20px;}}",
    );
  });

  test("file @media-types aliases feed a rule-scoped conditional block", async () => {
    const result = await compile(
      `@media-types { compact: (max-width: 500px); }\n.b { @compact { color: red; } }`,
      options(),
    );

    expect(result.css).toBe("@media (max-width: 500px){.b{color:red;}}");
    expect(result.classes.b).toBe("b");
  });

  test("native @media blocks prefix the classes inside them", async () => {
    const result = await compile(
      `@setup { prefix: "ui"; }\n@media (min-width: 600px) { .b { color: red; } }`,
      options(),
    );

    expect(result.css).toBe("@media (min-width: 600px){.ui-b{color:red;}}");
  });

  test("an unknown media alias is XESSA3001 and the segment is dropped", async () => {
    const result = await compile(
      `@setup { prefix: "ui"; }\n.b { padding: 12px @nope 20px; }`,
      options(),
    );

    expect(result.css).toBe(".ui-b{padding:12px;}");
    expect(codes(result)).toEqual(["XESSA3001/error"]);
  });

  test("mediaGrouping none emits both conditional runs", async () => {
    const result = await compile(
      `@setup { prefix: "ui"; }\n.a { color: red @md blue; @md { margin: 1px; } }`,
      options({ mediaGrouping: "none" }),
    );

    expect(result.css).toBe(
      ".ui-a{color:red;}" +
        "@media (min-width: 768px){.ui-a{color:blue;}}" +
        "@media (min-width: 768px){.ui-a{margin:1px;}}",
    );
  });

  test("mediaGrouping safe merges adjacent compatible runs only", async () => {
    const result = await compile(
      `@setup { prefix: "ui"; }\n.a { color: red @md blue; @md { margin: 1px; } }`,
      options({ mediaGrouping: "safe" }),
    );

    expect(result.css).toBe(
      ".ui-a{color:red;}@media (min-width: 768px){.ui-a{color:blue;margin:1px;}}",
    );
  });

  test("mediaGrouping merge moves disjoint conditional runs into the later block", async () => {
    const result = await compile(
      `@setup { prefix: "ui"; }\n.a { color: red; @md { color: blue; } margin: 1px; @md { margin: 2px; } }`,
      options({ mediaGrouping: "merge" }),
    );

    expect(result.css).toBe(
      ".ui-a{color:red;}.ui-a{margin:1px;}" +
        "@media (min-width: 768px){.ui-a{color:blue;margin:2px;}}",
    );
  });
});

describe("imports, groups and keyframes", () => {
  test("@use ... styles emits imported rules before local rules and inherits the map", async () => {
    module("src/comp.cssx", `@setup { prefix: "cmp"; }\n.comp { color: red; }`);

    const result = await compile(
      `@setup { prefix: "entry"; }\n@use "./comp.cssx" styles;\n.local { color: black; }`,
      options(),
    );

    expect(result.css).toBe(".cmp-comp{color:red;}.entry-local{color:black;}");
    expect(js(result)).toBe(
      'export const comp = "cmp-comp";\nexport const local = "entry-local";\n',
    );
    expect(result.dependencies).toEqual(["src/comp.cssx"]);
  });

  test("map-inherit: false keeps imported rules but omits their bindings", async () => {
    module(
      "src/no-inherit.cssx",
      `@setup { prefix: "ni"; map-inherit: false; }\n.ni { color: green; }`,
    );

    const result = await compile(
      `@setup { prefix: "entry"; }\n@use "./no-inherit.cssx" styles;\n.local { color: black; }`,
      options(),
    );

    expect(result.css).toBe(".ni-ni{color:green;}.entry-local{color:black;}");
    expect(js(result)).toBe('export const local = "entry-local";\n');
    expect(Object.keys(result.classes)).toEqual(["local"]);
  });

  test("module: true suppresses CSS, map and declarations for its own entry", async () => {
    const result = await compile(
      `@setup { module: true; prefix: "ui"; }\n.card { color: red; }`,
      options(),
    );

    expect(result.css).toBeUndefined();
    expect(result.js).toBeUndefined();
    expect(result.types).toBeUndefined();
    expect(result.classes.card).toBe("ui-card");
    expect(result.diagnostics).toEqual([]);
  });

  test("one authored key under two prefixes is fatal XESSA4001", async () => {
    module("src/prefixed.cssx", `@setup { prefix: "cmp"; }\n.comp { color: red; }`);

    const result = await compile(
      `@setup { prefix: "other"; }\n@use "./prefixed.cssx" styles;\n.comp { color: black; }`,
      options(),
    );

    expect(result.css).toBe(".cmp-comp{color:red;}.other-comp{color:black;}");
    expect(codes(result)).toEqual(["XESSA4001/error"]);
    expect(result.diagnostics[0]?.message).toContain("cmp-comp");
    expect(result.diagnostics[0]?.message).toContain("other-comp");
    expect(result.classes.comp).toBe("cmp-comp");
  });

  test("@group defaults splice before use-site overrides in authored order", async () => {
    const result = await compile(
      `@group.card { padding: 12px; color: black; }\n.panel { @group.card { padding: 20px; } }`,
      options(),
    );

    expect(result.css).toBe(".panel{padding:12px;color:black;padding:20px;}");
    expect(result.classes.panel).toBe("panel");
  });

  test("$keyframes.name resolves beside the unchanged native block", async () => {
    const result = await compile(
      `@keyframes spin { from { rotate: 0deg; } to { rotate: 360deg; } }\n.s { animation-name: $keyframes.spin; }`,
      options(),
    );

    expect(result.css).toBe(
      "@keyframes spin{from{rotate:0deg;}to{rotate:360deg;}}.s{animation-name:spin;}",
    );
    expect(result.diagnostics).toEqual([]);
  });

  test("an import cycle is XESSA2001 and the entry still compiles", async () => {
    module("src/cyc1.cssx", `@use "./cyc2.cssx"; .c1 { color: red; }`);
    module("src/cyc2.cssx", `@use "./cyc1.cssx"; .c2 { color: blue; }`);

    const result = await compile(
      `@use "./cyc1.cssx";\n.c0 { color: red; }`,
      options(),
    );

    expect(css(result)).toBe(".c0{color:red;}");
    expect(codes(result)).toEqual(["XESSA2001/error"]);
    expect(result.diagnostics[0]?.message).toContain("Import cycle detected");
  });
});

describe("compiler output API", () => {
  test("emitCss: false keeps the class map and omits css", async () => {
    const result = await compile(
      `@setup { prefix: "ui"; }\n.card { color: red; }`,
      options({ emitCss: false }),
    );

    expect(result.css).toBeUndefined();
    expect(result.classes.card).toBe("ui-card");
    expect(js(result)).toBe('export const card = "ui-card";\n');
  });

  test("emitMap: false keeps css and omits the JS map", async () => {
    const result = await compile(
      `@setup { prefix: "ui"; }\n.card { color: red; }`,
      options({ emitMap: false }),
    );

    expect(css(result)).toBe(".ui-card{color:red;}");
    expect(result.js).toBeUndefined();
    expect(result.types).toBeUndefined();
  });

  test("mapTypes: true adds a literal .d.ts declaration for every binding", async () => {
    const result = await compile(
      `@setup { prefix: "ui"; }\n.card { color: red; }\n.icon { width: 1px; }`,
      options({ mapTypes: true }),
    );

    expect(result.types).toBe(
      'export declare const card: "ui-card";\nexport declare const icon: "ui-icon";\n',
    );
  });

  test("importCss: true adds exactly one relative side-effect import", async () => {
    const result = await compile(
      `@setup { prefix: "ui"; }\n.card { color: red; }`,
      options({ importCss: true, cssDir: "out" }),
    );

    const lines = js(result).trimEnd().split("\n");
    expect(lines[0]).toBe('import "./out/entry.css";');
    expect(lines.filter((line) => line.startsWith("import ")).length).toBe(1);
    expect(lines[1]).toBe('export const card = "ui-card";');
  });

  test("minify defaults on; minify: false emits readable CSS", async () => {
    const minified = await compile(
      `@setup { prefix: "ui"; }\n.card { color: red; }`,
      options(),
    );
    const pretty = await compile(
      `@setup { prefix: "ui"; minify: false; }\n.card { color: red; }`,
      options(),
    );

    expect(minified.css).toBe(".ui-card{color:red;}");
    expect(pretty.css).toBe(".ui-card {\n  color: red;\n}\n");
  });

  test("sourceMap: true returns a v3 map and a trailing sourceMappingURL comment", async () => {
    const result = await compile(
      `@setup { prefix: "ui"; }\n.card { color: red; }`,
      options({ sourceMap: true, file: "src/sm.cssx" }),
    );

    const map = JSON.parse(result.sourceMap ?? "{}") as Record<string, unknown>;
    expect(map.version).toBe(3);
    expect(map.file).toBe("sm.css");
    expect(map.sources).toEqual(["src/sm.cssx"]);
    expect(Array.isArray(map.sourcesContent)).toBe(true);
    expect(result.css).toEndWith("\n/*# sourceMappingURL=sm.css.map */\n");
  });
});

describe("formatter and tolerant parser", () => {
  test("format() is idempotent", () => {
    const first = format(".card{color:red}", "a.cssx");
    const second = format(first.formatted, "a.cssx");

    expect(first.diagnostics).toEqual([]);
    expect(first.formatted).toBe(".card {\n  color: red;\n}\n");
    expect(second.formatted).toBe(first.formatted);
  });

  test("a modifier declaration missing its semicolon recovers with XESSA1002", () => {
    const result = parse(`.a { padding: 4px @md 8px }`, { file: "a.cssx" });

    expect(codes(result)).toEqual(["XESSA1002/error"]);
    const rule = result.ast.items[0];
    expect(rule?.kind).toBe("rule");
    expect(rule?.kind === "rule" ? rule.body : []).toEqual([]);
    expect(result.ast.items).toHaveLength(1);
  });

  test("an unknown @setup key is XESSA1001 and CSS still compiles", async () => {
    const parsed = parse(`@setup { nope: true; }\n.a { color: red; }`, { file: "a.cssx" });
    expect(parsed.diagnostics).toEqual([]);

    const result = await compile(`@setup { nope: true; }\n.a { color: red; }`, options());
    expect(css(result)).toBe(".a{color:red;}");
    expect(codes(result)).toEqual(["XESSA1001/error"]);
    expect(result.diagnostics[0]?.message).toContain("Unknown @setup setting");
  });
});
