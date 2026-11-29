/**
 * Per-run temporary SQLite file paths.
 *
 * Layout: `<repo>/tests/.tmp/<run-id>/<label>-<n>.sqlite`.
 * The run id is unique per process, so parallel test files never share a file.
 * Cleanup (`sweepTmp`) is scoped to this process's own run-id directory; only
 * stale (>24 h) sibling directories are removed, best-effort, on module load.
 * No table schemas live here: every fixture owns its own schema.
 */

import { mkdirSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";

const HERE = import.meta.dir;
const TMP_BASE = resolve(HERE, "..", ".tmp");
const RUN_ID = `${process.pid}-${Date.now().toString(36)}-${Math.random()
  .toString(36)
  .slice(2, 8)}`;
const RUN_DIR = join(TMP_BASE, RUN_ID);

/** Age after which an abandoned sibling run directory is considered stale. */
const STALE_RUN_MS = 24 * 60 * 60 * 1000;

let sequence = 0;

/**
 * Best-effort removal of run directories abandoned by crashed/earlier processes.
 * Only `tests/.tmp/<run-id>/` entries older than `STALE_RUN_MS` are touched, so a
 * concurrently starting sibling process keeps its own directory. Never throws.
 */
function sweepStaleRunDirs(): void {
  try {
    const cutoff = Date.now() - STALE_RUN_MS;
    for (const entry of readdirSync(TMP_BASE)) {
      if (entry === RUN_ID) continue;
      const dir = join(TMP_BASE, entry);
      try {
        if (!statSync(dir).isDirectory()) continue;
        if (statSync(dir).mtimeMs > cutoff) continue;
        rmSync(dir, { recursive: true, force: true });
      } catch {
        // Another process may have removed it first; ignore.
      }
    }
  } catch {
    // TMP_BASE missing or unreadable: nothing to clean.
  }
}

sweepStaleRunDirs();

function ensureRunDir(): string {
  mkdirSync(RUN_DIR, { recursive: true });
  return RUN_DIR;
}

function safeLabel(label: string | undefined): string {
  const cleaned = (label ?? "db").replace(/[^a-zA-Z0-9_-]+/g, "-").replace(/^-+|-+$/g, "");
  return cleaned || "db";
}

export interface TempSqliteFile {
  /** Absolute path to the (already created) SQLite file. */
  path: string;
  /** Delete the file and its SQLite sidecars. Idempotent. */
  dispose(): Promise<void>;
}

/** Absolute path of this process's temp directory (created by `sqliteFile`). */
export function tmpRoot(): string {
  return RUN_DIR;
}

/**
 * Allocate a unique, already-created SQLite file under this run's temp dir.
 * The caller owns the schema; this helper only manages the path and cleanup.
 */
export function sqliteFile(label?: string): TempSqliteFile {
  const path = join(ensureRunDir(), `${safeLabel(label)}-${sequence++}.sqlite`);
  writeFileSync(path, "");

  return {
    path,
    async dispose(): Promise<void> {
      for (const suffix of ["", "-wal", "-shm", "-journal"]) {
        try {
          rmSync(path + suffix, { force: true });
        } catch {
          // Already unlinked (or locked on a dying process): release must not throw.
        }
      }
    },
  };
}

/**
 * Teardown backstop: remove **this process's** run directory only.
 *
 * Sibling `bun test` processes (and stray watchers) share `tests/.tmp/`, so
 * deleting the shared root would unlink their live SQLite files
 * (`SQLITE_IOERR_VNODE`). Idempotent and safe when nothing was created:
 * the directory is recreated on demand by the next `sqliteFile()`.
 */
export async function sweepTmp(): Promise<void> {
  try {
    rmSync(RUN_DIR, { recursive: true, force: true });
  } catch {
    // Already gone or raced with the OS: teardown must not fail.
  }
}
