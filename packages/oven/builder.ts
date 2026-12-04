import { Oven, Roll } from "./src";

const oven = new Oven({
  files: ["index.ts"],
  split: false,
  external: ["rollup", "rollup-plugin-dts", "node:fs"],
});

const roll = new Roll({ input: "./index.d.ts" }).paths();

try {
  await oven.clear();
} catch (error) {
  console.error("Output cleanup failed:", error);
  throw error;
}

const result = await oven.buildResult();
if (!result.success) {
  const diagnostics = result.logs.map((entry) => entry.message).join("\n");
  throw new Error(`Oven JavaScript build failed${diagnostics ? `:\n${diagnostics}` : "."}`);
}

try {
  await roll.tscResult();
} catch (error) {
  console.error("Declaration emission failed:", error);
  throw error;
}

try {
  await roll.outputResult({ file: "./index.d.ts", format: "es" });
} catch (error) {
  console.error("Declaration bundle output failed:", error);
  throw error;
}
