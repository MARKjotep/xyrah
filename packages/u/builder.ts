import { Roll, Oven } from "@xyrah/oven";

const Ov = new Oven({
  files: ["index.ts"],
  external: ["reflect-metadata", "bun"],
});

const RP = new Roll({
  input: "./index.d.ts",
}).paths({
  "@": "",
});

await Ov.clear();

Ov.onsuccess = async () => {
  await RP.tsc({
    path: "./tsconfig.build.json",
  });

  await RP.output({ file: "./index.d.ts", format: "esm" });
  // await PolyfillRP.output({
  //   file: "./reflect/polyfill.d.ts",
  //   format: "esm",
  // });
};

await Ov.build();
// await Ov.watch();
