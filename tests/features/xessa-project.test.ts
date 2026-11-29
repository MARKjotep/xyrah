/**
 * CLI and project-behavior suite for `@xessa/cli` 0.1.1.
 *
 * Spawns the installed CLI entry (`node_modules/@xessa/cli/dist/index.js`) in
 * isolated temporary projects: check/build/clean/format behavior, the JSON
 * report shape, output planning, minification, source maps, `css-dir` lists and
 * the opt-in CSS import.
 *
 * Verified on 2026-11-27 against:
 * - `@xessa/cli` 0.1.1 and `@xessa/compiler` 0.1.1
 *   (`node_modules/@xessa/{cli,compiler}/package.json`, `bun.lock`)
 */

import { afterAll, describe, expect, test } from "bun:test";
import {
  appendFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";

const REPO_ROOT = join(import.meta.dir, "..", "..");
const CLI = join(REPO_ROOT, "node_modules/@xessa/cli/dist/index.js");
const projects: string[] = [];

function createProject(files: Record<string, string>): string {
  const root = mkdtempSync(join(tmpdir(), "xessa-project-"));
  projects.push(root);
  writeFileSync(join(root, "package.json"), '{"name":"xessa-project","type":"module"}\n');
  for (const [relative, source] of Object.entries(files)) {
    const path = join(root, relative);
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, source);
  }
  return root;
}

function run(project: string, args: string[]): {
  code: number;
  stdout: string;
  stderr: string;
} {
  const result = Bun.spawnSync({
    cmd: [process.execPath, CLI, ...args],
    cwd: project,
    stdout: "pipe",
    stderr: "pipe",
  });
  return {
    code: result.exitCode ?? -1,
    stdout: result.stdout.toString(),
    stderr: result.stderr.toString(),
  };
}

function report(result: { stdout: string }): Record<string, unknown> {
  return JSON.parse(result.stdout) as Record<string, unknown>;
}

function read(path: string): string {
  return readFileSync(path, "utf8");
}

afterAll(() => {
  for (const project of projects) rmSync(project, { recursive: true, force: true });
});

describe("check and build", () => {
  test("check --json succeeds and writes nothing", () => {
    const project = createProject({
      "src/a.cssx": `@setup { prefix: "ui"; css-dir: "../out"; }\n.a { color: red; }\n`,
    });

    const result = run(project, ["check", "--json"]);
    expect(result.code).toBe(0);
    const body = report(result);
    expect(body.command).toBe("check");
    expect(body.success).toBe(true);
    expect(body.exitCode).toBe(0);

    const entries = body.entries as Array<{ outputs: Array<{ written: boolean }> }>;
    expect(entries).toHaveLength(1);
    expect(entries[0]?.outputs.every((output) => output.written === false)).toBe(true);
    expect(existsSync(join(project, "out/a.css"))).toBe(false);
    expect(existsSync(join(project, ".cssx-manifest.json"))).toBe(false);
  });

  test("build --json writes CSS, map, opt-in declarations and the manifest", () => {
    const project = createProject({
      "src/a.cssx": `@setup {
  prefix: "ui";
  css-dir: "../out";
  map-dir: "../out";
  map-types: true;
}
.a { color: red; }
`,
    });

    const result = run(project, ["build", "--json"]);
    expect(result.code).toBe(0);
    const body = report(result);
    expect(body.success).toBe(true);

    const entries = body.entries as Array<{
      file: string;
      outputs: Array<{ kind: string; path: string; written: boolean }>;
    }>;
    expect(entries).toHaveLength(1);
    expect(entries[0]?.file).toBe("src/a.cssx");
    expect(entries[0]?.outputs.map((output) => output.kind)).toEqual([
      "css",
      "js",
      "types",
    ]);
    expect(entries[0]?.outputs.every((output) => output.written)).toBe(true);

    expect(read(join(project, "out/a.css"))).toBe(".ui-a{color:red;}");
    expect(read(join(project, "out/a.map.js"))).toBe('export const a = "ui-a";\n');
    expect(read(join(project, "out/a.map.d.ts"))).toBe('export declare const a: "ui-a";\n');

    const manifest = JSON.parse(read(join(project, ".cssx-manifest.json"))) as {
      files: Array<{ kind: string; path: string }>;
    };
    expect(manifest.files.map((file) => file.kind).sort()).toEqual(["css", "js", "types"]);
    expect(manifest.files.map((file) => file.path).sort()).toEqual([
      "out/a.css",
      "out/a.map.d.ts",
      "out/a.map.js",
    ]);
  });

  test("default output is minified and --no-minify emits readable CSS", () => {
    const project = createProject({
      "src/a.cssx": `@setup { prefix: "ui"; }\n.a { color: red; }\n`,
    });

    expect(run(project, ["build"]).code).toBe(0);
    expect(read(join(project, "src/a.css"))).toBe(".ui-a{color:red;}");

    const expanded = run(project, ["build", "--no-minify"]);
    expect(expanded.code).toBe(0);
    expect(read(join(project, "src/a.css"))).toBe(".ui-a {\n  color: red;\n}\n");
  });
});

describe("clean, collisions and configuration errors", () => {
  test("clean removes owned unmodified files and keeps a modified output", () => {
    const project = createProject({
      "src/a.cssx": `@setup { prefix: "a"; }\n.a { color: red; }\n`,
      "src/b.cssx": `@setup { prefix: "b"; }\n.b { color: blue; }\n`,
    });

    expect(run(project, ["build"]).code).toBe(0);
    appendFileSync(join(project, "src/a.css"), "\n/* user edit */\n");

    const result = run(project, ["clean", "--json"]);
    expect(result.code).toBe(0);
    const body = report(result);
    const removed = body.removed as Array<{ path: string }>;
    const skipped = body.skipped as Array<{ path: string; reason: string }>;

    expect(removed.map((entry) => entry.path).sort()).toEqual([
      "src/a.map.js",
      "src/b.css",
      "src/b.map.js",
    ]);
    expect(skipped).toEqual([{ path: "src/a.css", reason: "modified" }]);
    expect(existsSync(join(project, "src/a.css"))).toBe(true);
    expect(existsSync(join(project, "src/b.css"))).toBe(false);
    expect(existsSync(join(project, "src/b.map.js"))).toBe(false);

    const again = run(project, ["clean", "--json"]);
    expect(again.code).toBe(0);
    expect(report(again).removed).toEqual([]);
  });

  test("two entries planning one CSS target fail with XESSA5001", () => {
    const project = createProject({
      "src/a.cssx": `@setup { prefix: "a"; css-dir: "../out"; css-name: "same.css"; map-dir: "../out"; map-name: "a.js"; }\n.a { color: red; }\n`,
      "src/b.cssx": `@setup { prefix: "b"; css-dir: "../out"; css-name: "same.css"; map-dir: "../out"; map-name: "b.js"; }\n.b { color: blue; }\n`,
    });

    const result = run(project, ["build", "--json"]);
    expect(result.code).not.toBe(0);
    const body = report(result);
    expect(body.success).toBe(false);
    const diagnostics = body.diagnostics as Array<{ code: string; severity: string }>;
    expect(diagnostics.some((entry) => entry.code === "XESSA5001")).toBe(true);
    expect(diagnostics.find((entry) => entry.code === "XESSA5001")?.severity).toBe("error");
  });

  test("an explicitly empty include exits 2", () => {
    const project = createProject({
      "xessa.config.json": '{"include":[]}\n',
      "src/a.cssx": `.a { color: red; }\n`,
    });

    const result = run(project, ["build", "--json"]);
    expect(result.code).toBe(2);
    const body = report(result);
    expect(body.success).toBe(false);
    expect(body.exitCode).toBe(2);
    expect(String(body.error)).toContain("at least one glob");
  });
});

describe("format and output planning", () => {
  test("format --check exits 1, format rewrites, and a second check is clean", () => {
    const project = createProject({ "src/b.cssx": ".b{color:red}" });

    const check = run(project, ["format", "--check", "--json"]);
    expect(check.code).toBe(1);
    expect(report(check).changed).toEqual(["src/b.cssx"]);
    expect(read(join(project, "src/b.cssx"))).toBe(".b{color:red}");

    const format = run(project, ["format", "--json"]);
    expect(format.code).toBe(0);
    expect(read(join(project, "src/b.cssx"))).toBe(".b {\n  color: red;\n}\n");

    const second = run(project, ["format", "--check", "--json"]);
    expect(second.code).toBe(0);
    expect(report(second).changed).toEqual([]);
  });

  test("source-map: true writes <css-name>.map beside the stylesheet", () => {
    const project = createProject({
      "src/a.cssx": `@setup { prefix: "ui"; css-dir: "../out"; css-name: "a.css"; source-map: true; }\n.a { color: red; }\n`,
    });

    expect(run(project, ["build"]).code).toBe(0);
    const map = JSON.parse(read(join(project, "out/a.css.map"))) as Record<string, unknown>;
    expect(map.version).toBe(3);
    expect(map.file).toBe("a.css");
    expect(map.sources).toEqual(["src/a.cssx"]);
    expect(Array.isArray(map.sourcesContent)).toBe(true);
    expect(read(join(project, "out/a.css"))).toContain(
      "/*# sourceMappingURL=a.css.map */",
    );
  });

  test("a css-dir list writes the same stylesheet to both destinations", () => {
    const project = createProject({
      "src/a.cssx": `@setup { prefix: "ui"; css-dir: "../one", "../two"; css-name: "a.css"; }\n.a { color: red; }\n`,
    });

    expect(run(project, ["build"]).code).toBe(0);
    expect(read(join(project, "one/a.css"))).toBe(".ui-a{color:red;}");
    expect(read(join(project, "two/a.css"))).toBe(".ui-a{color:red;}");
  });

  test("emit-css: false writes the map only", () => {
    const project = createProject({
      "src/a.cssx": `@setup { prefix: "ui"; emit-css: false; map-dir: "../out"; map-name: "a.map.js"; }\n.a { color: red; }\n`,
    });

    expect(run(project, ["build"]).code).toBe(0);
    expect(existsSync(join(project, "out/a.css"))).toBe(false);
    expect(read(join(project, "out/a.map.js"))).toBe('export const a = "ui-a";\n');
  });

  test("import-css: true adds exactly one CSS side-effect import", () => {
    const project = createProject({
      "src/a.cssx": `@setup { prefix: "ui"; css-dir: "../out"; map-dir: "../out"; import-css: true; }\n.a { color: red; }\n`,
    });

    expect(run(project, ["build"]).code).toBe(0);
    const map = read(join(project, "out/a.map.js"));
    const lines = map.trimEnd().split("\n");
    expect(lines[0]).toBe('import "./a.css";');
    expect(lines.filter((line) => line.startsWith("import "))).toHaveLength(1);
    expect(lines[1]).toBe('export const a = "ui-a";');
  });
});
