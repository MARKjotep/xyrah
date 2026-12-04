import { afterEach, describe, expect, test } from "bun:test";
import { watch as fsWatch } from "node:fs";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { Oven } from "../src/index";

const roots: string[] = [];

async function supportsNativeWatchEvents() {
  const root = await mkdtemp(path.join(tmpdir(), "oven-watch-probe-"));
  try {
    const event = new Promise<boolean>((resolve) => {
      const watcher = fsWatch(root, { recursive: true }, () => resolve(true));
      setTimeout(() => resolve(false), 1000).unref?.();
      void writeFile(path.join(root, "probe"), "event");
      setTimeout(() => watcher.close(), 1100).unref?.();
    });
    return await event;
  } finally {
    await rm(root, { recursive: true, force: true });
  }
}

const nativeWatchEvents = await supportsNativeWatchEvents();

async function waitFor<T>(items: T[], count: number) {
  const until = Date.now() + 6000;
  while (items.length < count && Date.now() < until) {
    await new Promise((resolve) => setTimeout(resolve, 25));
  }
  expect(items.length).toBeGreaterThanOrEqual(count);
}

afterEach(async () => {
  await Promise.all(roots.splice(0).map((root) => rm(root, { recursive: true, force: true })));
});

describe("Oven watch recovery", () => {
  test.skipIf(!nativeWatchEvents)("does not build at startup and observes a returned failure then success", async () => {
    const root = await mkdtemp(path.join(tmpdir(), "oven-watch-"));
    roots.push(root);
    const dir = path.join(root, "src");
    const out = path.join(root, "out");
    await mkdir(dir);
    const entry = path.join(dir, "entry.ts");
    await writeFile(entry, "export const value = 1;\n");
    const observations: unknown[] = [];
    const oven = new Oven({ dir, out, files: ["entry.ts"], split: false });
    const watcher = await oven.watch(() => true, (observation) => { observations.push(observation); });
    const closed = new Promise<void>((resolve) => watcher.once("close", resolve));
    try {
      expect(observations).toHaveLength(0);
      await writeFile(entry, "export const = ;\n");
      await waitFor(observations, 1);
      expect((observations[0] as { result?: { success: boolean } }).result?.success).toBe(false);
      await new Promise((resolve) => setTimeout(resolve, 1050));
      await writeFile(entry, "export const value = 2;\n");
      await waitFor(observations, 2);
      expect((observations[1] as { result?: { success: boolean } }).result?.success).toBe(true);
    } finally {
      watcher.close();
      await closed;
    }
  }, 15000);

  test.skipIf(!nativeWatchEvents)("reports a thrown clear step and retries after the output directory disappears", async () => {
    const root = await mkdtemp(path.join(tmpdir(), "oven-watch-clear-"));
    roots.push(root);
    const dir = path.join(root, "src");
    const out = path.join(root, "out");
    await mkdir(dir);
    await mkdir(out);
    const entry = path.join(dir, "entry.ts");
    await writeFile(entry, "export const value = 1;\n");
    const observations: unknown[] = [];
    const oven = new Oven({ dir, out, files: ["entry.ts"], split: false });
    await oven.clear();
    const watcher = await oven.watch(() => true, (observation) => { observations.push(observation); });
    const closed = new Promise<void>((resolve) => watcher.once("close", resolve));
    try {
      // A non-directory at out forces readdir in clear() to reject.
      await writeFile(out, "blocked");
      await writeFile(entry, "export const value = 2;\n");
      await waitFor(observations, 1);
      expect((observations[0] as { error?: unknown }).error).toBeDefined();

      await rm(out, { force: true });
      await new Promise((resolve) => setTimeout(resolve, 1050));
      await writeFile(entry, "export const value = 3;\n");
      await waitFor(observations, 2);
      expect((observations[1] as { result?: { success: boolean } }).result?.success).toBe(true);
    } finally {
      watcher.close();
      await closed;
    }
  }, 15000);
});
