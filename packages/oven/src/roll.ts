import type {
  RollupOptions,
  OutputOptions,
  InputPluginOption,
  Plugin,
  InputOption,
} from "rollup";
import { rollup } from "rollup";
import { dts } from "rollup-plugin-dts";
import { logDate } from "./@";
import path from "node:path";
import { Cmd } from "./cmd";

type MakeRequired<T, K extends keyof T> = Required<Pick<T, K>> & Omit<T, K>;

type xtraRoll = {
  log?: boolean;
  dir?: string;
  out?: string;
  tsconfig?: string;
  /** Show Rollup warnings. Defaults to false. */
  warnings?: boolean;
};

/**
 * const RP = new Roll({input: "./index.d.ts"});

await RP.output({
  file: "./dist/index.d.ts",
  format: "es",
});
 */
export class Roll {
  log: boolean;
  warnings: boolean;
  plugins: InputPluginOption[];
  tsconfig: string | undefined;
  alias?: Plugin;
  dir: string;
  out: string;
  input: InputOption;
  options: Omit<RollupOptions, "output">;
  constructor(
    options: MakeRequired<Omit<RollupOptions, "output">, "input"> & xtraRoll,
  ) {
    const {
      log,
      dir = "./types",
      out = "./dist",
      input,
      plugins,
      tsconfig,
      warnings = false,
      ...opts
    } = options;
    this.dir = dir;
    this.out = out;
    this.warnings = warnings;
    this.tsconfig = tsconfig && path.resolve(tsconfig);

    if (typeof input === "object") {
      if (Array.isArray(input)) {
        this.input = input.map((m) => path.resolve(this.dir, m));
      } else {
        const ob = Object.entries(input).map(([k, v]) => {
          return [k, path.resolve(this.dir, v)];
        });
        this.input = Object.fromEntries(ob);
      }
    } else {
      this.input = path.resolve(this.dir, input ?? "");
    }

    this.plugins = plugins
      ? Array.isArray(plugins)
        ? [...plugins]
        : [plugins]
      : [];
    this.options = opts;
    this.log = Boolean(log);

    delete options.log;
  }
  paths(paths: Record<string, string> = {}) {
    const entries = Object.entries(paths).map(([find, replacement]) => ({
      find,
      replacement: path.resolve(this.dir, replacement),
    }));
    this.alias = {
      name: "oven-declaration-alias",
      async resolveId(source, importer) {
        const entry = entries.find(
          ({ find }) => source === find || source.startsWith(`${find}/`),
        );
        if (!entry) return null;
        const target = entry.replacement + source.slice(entry.find.length);
        return this.resolve(target, importer, { skipSelf: true });
      },
    };
    return this;
  }

  async tsc(tspath: tscOptions = {}) {
    const { clear, path: tpath } = tspath;

    if (clear) await Cmd(`rm -r ${this.dir}`);

    await Cmd(`tsc` + (tpath ? ` -p ${tpath}` : ""));
  }
  async output(out: OutputOptions) {
    out.file &&= path.resolve(this.out, out.file);
    out.format ??= "es";

    try {
      const rp = await rollup({
        input: this.input,
        ...this.options,
        onwarn: (warning, defaultHandler) => {
          if (!this.warnings) return;
          if (this.options.onwarn) {
            this.options.onwarn(warning, defaultHandler);
          } else {
            defaultHandler(warning);
          }
        },
        plugins: [
          ...this.plugins,
          this.alias,
          dts(this.tsconfig ? { tsconfig: this.tsconfig } : {}),
        ],
      });
      await rp.write(out);
      await rp.close();
      this.log && logDate("rollup");
    } catch (error) {
      console.error("Build failed:", error);
    }
  }
}

type tscOptions = {
  clear?: boolean;
  path?: string;
};
