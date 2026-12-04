import { Roll, Oven } from "@xyrah/oven";

/**
 * Two JavaScript entry points:
 * - `index.ts` — the library itself
 * - `reflect/polyfill.ts` — opt-in side-effect import for `reflect-metadata`
 *
 * They are kept separate so importing `@xyrah/u` never patches globals.
 */
const bundle = new Oven({
  dir: "./src",
  out: "./dist",
  target: "node",
  split: false,
  files: ["index.ts", "reflect/polyfill.ts"],
  external: ["reflect-metadata"],
});

const declarations = new Roll({
  input: "./index.d.ts",
}).paths({
  "@": "",
});

const polyfillDeclarations = new Roll({
  input: "./reflect/polyfill.d.ts",
}).paths({
  "@": "",
});

await bundle.clear();

bundle.onsuccess = async () => {
  await declarations.tsc({ path: "./tsconfig.build.json" });

  await declarations.output({ file: "./index.d.ts", format: "es" });
  await polyfillDeclarations.output({
    file: "./reflect/polyfill.d.ts",
    format: "es",
  });
};

await bundle.build();
// await bundle.watch();
