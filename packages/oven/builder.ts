import { Oven, Roll } from "./src";

const OV = new Oven({
  files: ["index.ts"],
  split: false,
  external: ["rollup", "rollup-plugin-dts", "node:fs"],
});

const RP = new Roll({
  input: "./index.d.ts",
}).paths();

await OV.clear();

OV.onsuccess = async () => {
  await RP.tsc();
  await RP.output({ file: "./index.d.ts", format: "esm" });
};

await OV.build();
