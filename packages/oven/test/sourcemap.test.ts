import { afterEach, describe, expect, test } from "bun:test";
import { mkdir, mkdtemp, readdir, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { Oven } from "../src/index";

type Sourcemap = true | false | "none" | "linked" | "external" | "inline";

const roots: string[] = [];

async function build(sourcemap?: Sourcemap) {
  const root = await mkdtemp(path.join(tmpdir(), "oven-sourcemap-"));
  roots.push(root);

  const dir = path.join(root, "src");
  const out = path.join(root, "out");
  await mkdir(dir, { recursive: true });
  await Bun.write(
    path.join(dir, "entry.ts"),
    "export const value: number = 1;\n",
  );

  const oven = new Oven({
    dir,
    out,
    files: ["entry.ts"],
    split: false,
    ...(sourcemap === undefined ? {} : { sourcemap }),
  });

  await oven.build();

  return {
    oven,
    files: (await readdir(out)).sort(),
    js: await readFile(path.join(out, "entry.js"), "utf8"),
  };
}

afterEach(async () => {
  await Promise.all(
    roots.splice(0).map((root) => rm(root, { recursive: true, force: true })),
  );
});

describe("Oven sourcemap option", () => {
  test("stores the value on the instance", async () => {
    const { oven } = await build("inline");
    expect(oven.sourcemap).toBe("inline");
  });

  test("omitted keeps Bun's default and emits no map", async () => {
    const { files, js } = await build();
    expect(files).toEqual(["entry.js"]);
    expect(js).not.toContain("sourceMappingURL=");
  });

  test('"none" emits no map', async () => {
    const { files, js } = await build("none");
    expect(files).toEqual(["entry.js"]);
    expect(js).not.toContain("sourceMappingURL=");
  });

  test('"linked" emits a map with a sourceMappingURL comment', async () => {
    const { files, js } = await build("linked");
    expect(files).toEqual(["entry.js", "entry.js.map"]);
    expect(js).toContain("//# sourceMappingURL=entry.js.map");
  });

  test('"external" emits a map without a sourceMappingURL comment', async () => {
    const { files, js } = await build("external");
    expect(files).toEqual(["entry.js", "entry.js.map"]);
    expect(js).not.toContain("sourceMappingURL=");
  });

  test('"inline" embeds the map without a separate .map file', async () => {
    const { files, js } = await build("inline");
    expect(files).toEqual(["entry.js"]);
    expect(js).toContain(
      "//# sourceMappingURL=data:application/json;base64,",
    );
  });
});
