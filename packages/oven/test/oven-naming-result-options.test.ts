import { afterEach, describe, expect, test } from "bun:test";
import { mkdir, mkdtemp, readFile, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { Oven } from "../src/index";

const roots: string[] = [];

async function fixture() {
  const root = await mkdtemp(path.join(tmpdir(), "oven-contract-"));
  roots.push(root);
  const dir = path.join(root, "src");
  const out = path.join(root, "out");
  await mkdir(path.join(dir, "nested", "deep"), { recursive: true });
  await Bun.write(path.join(dir, "entry.ts"), 'import { value } from "./nested/deep/value"; export { value };\n');
  await Bun.write(path.join(dir, "other.ts"), 'import { value } from "./nested/deep/value"; export { value };\n');
  await Bun.write(path.join(dir, "nested", "deep", "value.ts"), "export const value = 1;\n");
  return { root, dir, out };
}

afterEach(async () => {
  await Promise.all(roots.splice(0).map((root) => rm(root, { recursive: true, force: true })));
});

describe("Oven naming, results, and option precedence", () => {
  test("keeps default entry and chunk naming", async () => {
    const { dir, out } = await fixture();
    const oven = new Oven({ dir, out, files: ["entry.ts", "other.ts"], split: true });
    const result = await oven.buildResult();
    expect(result.success).toBe(true);
    expect((await readdir(out)).some((name) => name === "entry.js")).toBe(true);
    const emitted = await readdir(out, { recursive: true });
    expect(emitted.some((name) => /-[a-z\d]{8}\.js$/i.test(name))).toBe(true);
    expect(result.outputs.length).toBeGreaterThan(0);
  });

  test("resolves nested split imports under a mounted public path", async () => {
    const { dir, out } = await fixture();
    const result = await new Oven({
      dir,
      out,
      files: ["entry.ts", "other.ts"],
      split: true,
      naming: {
        entry: "pages/[dir]/[name].[ext]",
        chunk: "chunks/[name]-[hash].[ext]",
      },
      build: { publicPath: "/mounted/", metafile: true },
    }).buildResult();

    expect(result.success).toBe(true);
    const emitted = new Set(result.outputs.map((artifact) => artifact.path));
    const entries = result.outputs.filter((artifact) => artifact.kind === "entry-point");
    expect(entries).toHaveLength(2);
    for (const entry of entries) {
      const source = await entry.text();
      const imports = [...source.matchAll(/from\s*["']([^"']+)["']/g)];
      expect(imports.length).toBeGreaterThan(0);
      for (const imported of imports) {
        const url = new URL(imported[1]!, "https://example.test/mounted/");
        expect(url.pathname.startsWith("/mounted/")).toBe(true);
        const outputPath = path.join(out, decodeURIComponent(url.pathname.slice("/mounted/".length)));
        expect(emitted.has(outputPath)).toBe(true);
      }
    }
  });

  test("supports string and partial naming templates", async () => {
    const a = await fixture();
    const first = new Oven({ dir: a.dir, out: a.out, files: ["entry.ts"], split: false, naming: "named/[name].mjs" });
    const firstResult = await first.buildResult();
    expect(firstResult.success).toBe(true);
    expect(await Bun.file(path.join(a.out, "named", "entry.mjs")).exists()).toBe(true);

    const b = await fixture();
    const second = new Oven({ dir: b.dir, out: b.out, files: ["entry.ts"], split: false, hashAsset: true, naming: { entry: "custom/[name].js", asset: "assets/[name].[ext]" } });
    const secondResult = await second.buildResult();
    expect(secondResult.success).toBe(true);
    expect(await Bun.file(path.join(b.out, "custom", "entry.js")).exists()).toBe(true);
  });

  test("uses explicit asset naming before the hashAsset fallback", async () => {
    const { dir, out } = await fixture();
    await Bun.write(path.join(dir, "logo.txt"), "asset payload");
    await Bun.write(path.join(dir, "asset.ts"), 'import logo from "./logo.txt"; export { logo };\n');
    const explicit = await new Oven({
      dir, out, files: ["asset.ts"], split: false, hashAsset: true,
      naming: { entry: "[name].[ext]", asset: "assets/[name].[ext]" },
      build: { loader: { ".txt": "file" } },
    }).buildResult();
    expect(explicit.success).toBe(true);
    expect(await Bun.file(path.join(out, "assets", "logo.txt")).exists()).toBe(true);

    const fallbackOut = path.join(dir, "fallback");
    const fallback = await new Oven({
      dir, out: fallbackOut, files: ["asset.ts"], split: false, hashAsset: true,
      build: { loader: { ".txt": "file" } },
    }).buildResult();
    expect(fallback.success).toBe(true);
    expect((await readdir(fallbackOut)).some((name) => /^logo-[\w-]+\.txt$/.test(name))).toBe(true);
  });

  test("returns failed outputs by default and honors throw and callbacks", async () => {
    const { dir, out } = await fixture();
    await Bun.write(path.join(dir, "bad.ts"), "export const = ;\n");
    const failed = await new Oven({ dir, out, files: ["bad.ts"] }).buildResult();
    expect(failed.success).toBe(false);
    expect(failed.logs.length).toBeGreaterThan(0);

    await expect(new Oven({ dir, out, files: ["bad.ts"], build: { throw: true } }).buildResult()).rejects.toThrow();
    const callbackError = new Error("success callback failed");
    await expect(new Oven({ dir, out, files: ["entry.ts"], split: false }).buildResult(() => { throw callbackError; })).rejects.toBe(callbackError);

    let legacyCalls = 0;
    const legacy = new Oven({ dir, out, files: ["entry.ts"], split: false, successFN: async () => { legacyCalls++; } });
    expect(await legacy.build()).toBe(legacy);
    expect(legacyCalls).toBe(1);
  });

  test("keeps explicit Bun passthrough ahead of Oven-owned options", async () => {
    const { dir, out } = await fixture();
    const result = await new Oven({
      dir, out, files: ["entry.ts"], split: false,
      build: { banner: "/* banner fixture */", publicPath: "/mounted/", metafile: true, minify: false },
    }).buildResult();
    expect(result.success).toBe(true);
    expect(result.metafile).toBeDefined();
    expect(await readFile(path.join(out, "entry.js"), "utf8")).toContain("banner fixture");
  });

  test("reserves optional top-level options from JavaScript passthrough", async () => {
    const { dir, out } = await fixture();
    const result = await new Oven({
      dir,
      out,
      files: ["entry.ts"],
      split: false,
      build: {
        jsx: { runtime: "invalid" },
        sourcemap: "invalid",
        tsconfig: "./missing-tsconfig.json",
      } as never,
    }).buildResult();

    expect(result.success).toBe(true);
  });
});
