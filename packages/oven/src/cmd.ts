import { logDate } from "./@";

export type CmdResult = {
  exitCode: number;
  stdout: string;
  stderr: string;
};

/** An argv command failed to start or did not exit successfully. */
export class CmdError extends Error {
  readonly command: string[];
  readonly exitCode: number | null;
  readonly stdout: string;
  readonly stderr: string;

  constructor(
    command: string[],
    message: string,
    result: { exitCode?: number | null; stdout?: string; stderr?: string } = {},
    options?: ErrorOptions,
  ) {
    const shown = command.join(" ");
    const status = result.exitCode == null ? "could not start" : `exited with status ${result.exitCode}`;
    const diagnostics = [result.stdout, result.stderr].filter(Boolean).join("\n");
    super(`Command ${JSON.stringify(shown)} ${status}: ${message}${diagnostics ? `\n${diagnostics}` : ""}`, options);
    this.name = "CmdError";
    this.command = [...command];
    this.exitCode = result.exitCode ?? null;
    this.stdout = result.stdout ?? "";
    this.stderr = result.stderr ?? "";
  }
}

/** Run a checked command without a shell and capture both output streams. */
export function Cmd(command: string[], log?: boolean): Promise<CmdResult>;
/** Run the legacy semicolon-separated commands sequentially. */
export function Cmd(command: string, log?: boolean): Promise<void>;
export async function Cmd(command: string | string[], log?: boolean): Promise<CmdResult | void> {
  if (typeof command === "string") {
    const commands = command.split(";");
    for (const part of commands) {
      const argv = part.trim().split(" ");
      const process = Bun.spawn(argv);
      await process.exited;
    }
    if (log) logDate("cmd");
    return;
  }

  const argv = [...command];
  let process: ReturnType<typeof Bun.spawn>;
  try {
    process = Bun.spawn(argv, { stdout: "pipe", stderr: "pipe" });
  } catch (error) {
    throw new CmdError(argv, error instanceof Error ? error.message : String(error), {}, { cause: error });
  }

  // Start both reads before awaiting exit so neither pipe can fill and block the child.
  const stdoutPromise =
    typeof process.stdout === "number" ? Promise.resolve("") : new Response(process.stdout).text();
  const stderrPromise =
    typeof process.stderr === "number" ? Promise.resolve("") : new Response(process.stderr).text();
  const [exitCode, stdout, stderr] = await Promise.all([
    process.exited,
    stdoutPromise,
    stderrPromise,
  ]);
  const result = { exitCode, stdout, stderr };
  if (exitCode !== 0) {
    throw new CmdError(argv, "command failed", result);
  }
  if (log) logDate("cmd");
  return result;
}
