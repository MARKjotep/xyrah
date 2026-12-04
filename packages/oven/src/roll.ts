import type {
  RollupOptions,
  OutputOptions,
  InputPluginOption,
  Plugin,
  InputOption,
} from "rollup";
import { rollup } from "rollup";
import type { RollupOutput } from "rollup";
import { dts } from "rollup-plugin-dts";
import { logDate } from "./@";
import path from "node:path";
import { Cmd } from "./cmd";
import { rm } from "node:fs/promises";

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

  async tscResult(tspath: tscOptions = {}) {
    const { clear, path: tpath } = tspath;

    if (clear) await rm(this.dir, { recursive: true, force: true });

    return Cmd(["tsc", ...(tpath ? ["-p", tpath] : [])]);
  }

  async tsc(tspath: tscOptions = {}) {
    const { clear, path: tpath } = tspath;
    if (clear) await rm(this.dir, { recursive: true, force: true });
    await Cmd(`tsc${tpath ? ` -p ${tpath}` : ""}`);
  }

  private async writeOutput(out: OutputOptions): Promise<RollupOutput> {
    out.file &&= path.resolve(this.out, out.file);
    out.format ??= "es";

    let rp: Awaited<ReturnType<typeof rollup>> | undefined;
    let output: RollupOutput | undefined;
    let failure: unknown;
    try {
      rp = await rollup({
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
      output = await rp.write(out);
    } catch (error) {
      failure = error;
    }

    if (rp) {
      try {
        await rp.close();
      } catch (error) {
        if (failure === undefined) failure = error;
      }
    }
    if (failure !== undefined) throw failure;
    this.log && logDate("rollup");
    return output!;
  }

  async outputResult(out: OutputOptions): Promise<RollupOutput> {
    return this.writeOutput(out);
  }

  async output(out: OutputOptions): Promise<void> {
    try {
      await this.writeOutput(out);
    } catch (error) {
      console.error("Build failed:", error);
    }
  }
}

type tscOptions = {
  clear?: boolean;
  path?: string;
};
