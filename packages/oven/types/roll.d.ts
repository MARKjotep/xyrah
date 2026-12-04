import type { RollupOptions, OutputOptions, InputPluginOption, Plugin, InputOption } from "rollup";
import type { RollupOutput } from "rollup";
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
export declare class Roll {
    log: boolean;
    warnings: boolean;
    plugins: InputPluginOption[];
    tsconfig: string | undefined;
    alias?: Plugin;
    dir: string;
    out: string;
    input: InputOption;
    options: Omit<RollupOptions, "output">;
    constructor(options: MakeRequired<Omit<RollupOptions, "output">, "input"> & xtraRoll);
    paths(paths?: Record<string, string>): this;
    tscResult(tspath?: tscOptions): Promise<import("./cmd").CmdResult>;
    tsc(tspath?: tscOptions): Promise<void>;
    private writeOutput;
    outputResult(out: OutputOptions): Promise<RollupOutput>;
    output(out: OutputOptions): Promise<void>;
}
type tscOptions = {
    clear?: boolean;
    path?: string;
};
export {};
