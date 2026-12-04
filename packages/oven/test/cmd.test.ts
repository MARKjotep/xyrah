import { describe, expect, test } from "bun:test";
import { Cmd, CmdError } from "../src/cmd";

describe("Cmd", () => {
  test("runs checked argv without splitting spaced arguments and captures both streams", async () => {
    const result = await Cmd([
      "bun",
      "-e",
      'process.stdout.write(process.argv[1]); process.stderr.write("diagnostic");',
      "argument with spaces",
    ]);
    expect(result).toEqual({
      exitCode: 0,
      stdout: "argument with spaces",
      stderr: "diagnostic",
    });
  });

  test("includes status and both diagnostics for a nonzero exit", async () => {
    let failure: unknown;
    try {
      await Cmd(["bun", "-e", 'console.log("out"); console.error("err"); process.exit(7)']);
    } catch (error) {
      failure = error;
    }
    expect(failure).toBeInstanceOf(CmdError);
    expect(failure).toMatchObject({ exitCode: 7, stdout: "out\n", stderr: "err\n" });
    expect(String(failure)).toContain("status 7");
    expect(String(failure)).toContain("out");
    expect(String(failure)).toContain("err");
  });

  test("keeps the legacy sequential string form", async () => {
    const result = await Cmd("bun -e 0; bun -e 0");
    expect(result).toBeUndefined();
  });
});
