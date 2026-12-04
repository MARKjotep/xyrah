import { afterEach, describe, expect, test } from "bun:test";
import { mkdtemp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { Roll } from "../src/roll";

const roots: string[] = [];
async function scratch() {
  const root = await mkdtemp(path.join(os.tmpdir(), "oven roll test "));
  roots.push(root);
  return root;
}
afterEach(async () => {
  await Promise.all(roots.splice(0).map((root) => rm(root, { recursive: true, force: true })));
});

describe("Roll", () => {
  test("runs tsc with a spaced config path and clears absent or stale output directories", async () => {
    const root = await scratch();
    const types = path.join(root, "declarations");
    const source = path.join(root, "source.ts");
    const config = path.join(root, "tsconfig with spaces.json");
    await writeFile(source, "export const answer: number = 42;\n");
    await writeFile(config, JSON.stringify({
      compilerOptions: {
        declaration: true,
        emitDeclarationOnly: true,
        target: "ES2020",
        module: "ESNext",
        outDir: types,
        skipLibCheck: true,
      },
      files: [source],
    }));

    const roll = new Roll({ input: "unused.d.ts", dir: types });
    const result = await roll.tscResult({ clear: true, path: config });
    expect(result.exitCode).toBe(0);
    expect(await readFile(path.join(types, "source.d.ts"), "utf8")).toContain("answer: number");
    await mkdir(types, { recursive: true });
    await writeFile(path.join(types, "stale.d.ts"), "stale");
    await roll.tscResult({ clear: true, path: config });
    expect(await readFile(path.join(types, "source.d.ts"), "utf8")).toContain("answer: number");
    expect(await roll.tsc({ path: config })).toBeUndefined();
  });

  test("propagates a nonzero compiler result to the awaiting caller", async () => {
    const root = await scratch();
    const config = path.join(root, "bad config.json");
    await writeFile(path.join(root, "bad.ts"), "export const broken: = 1;\n");
    await writeFile(config, JSON.stringify({
      compilerOptions: { noEmit: true, skipLibCheck: true },
      files: [path.join(root, "bad.ts")],
    }));
    const roll = new Roll({ input: "unused.d.ts", dir: root });
    let failed = false;
    try {
      await roll.tscResult({ path: config });
    } catch (error) {
      failed = true;
      expect(error).toMatchObject({ exitCode: expect.any(Number) });
      expect((error as { exitCode: number }).exitCode).not.toBe(0);
    }
    expect(failed).toBe(true);
    expect(await roll.tsc({ path: config })).toBeUndefined();
  });

  test("writes declarations with an alias and returns Rollup output", async () => {
    const root = await scratch();
    await writeFile(path.join(root, "index.d.ts"), 'export { value } from "@alias/dep";\n');
    await writeFile(path.join(root, "dep.d.ts"), "export declare const value: string;\n");
    const roll = new Roll({
      input: "index.d.ts",
      dir: root,
      out: root,
      plugins: [{ name: "fixture-warning", buildStart() { this.warn("fixture warning"); } }],
    });
    roll.paths({ "@alias": "." });
    const warnings: string[] = [];
    roll.options.onwarn = (warning) => warnings.push(warning.message);
    roll.warnings = true;
    const result = await roll.outputResult({ file: "bundle.d.ts" });
    expect(result).toHaveProperty("output");
    expect(await readFile(path.join(root, "bundle.d.ts"), "utf8")).toContain("value: string");
    expect(warnings.some((warning) => warning.includes("fixture warning"))).toBe(true);
  });

  test("surfaces write failures and closes the acquired bundle", async () => {
    const root = await scratch();
    const input = path.join(root, "index.d.ts");
    const marker = path.join(root, "closed");
    await writeFile(input, "export declare const value: string;\n");
    const roll = new Roll({
      input,
      out: root,
      plugins: [{
        name: "close-evidence",
        closeBundle: async () => writeFile(marker, "closed"),
      }],
    });
    await writeFile(path.join(root, "blocked"), "not a directory");
    await expect(roll.outputResult({ file: "blocked/out.d.ts" })).rejects.toThrow();
    expect(await readFile(marker, "utf8")).toBe("closed");
  });

  test("legacy output keeps its resolve-on-error behavior", async () => {
    const roll = new Roll({ input: "missing.d.ts", dir: await scratch() });
    await expect(roll.output({ file: "result.d.ts" })).resolves.toBeUndefined();
  });
});
