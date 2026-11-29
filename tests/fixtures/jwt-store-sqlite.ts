/**
 * Canonical `JwtRefreshTokenStore` over Rossa's built-in ORM (SQLite).
 *
 * Table: `refresh_tokens`
 *   token       TEXT PRIMARY KEY   — the signed refresh JWT
 *   payload     JSON               — decoded refresh-token claims
 *   expires_at  INTEGER            — Unix ms, from `save(token, expiresAt)`
 *   consumed_at INTEGER NULL       — set once, atomically, on first consume
 *   created_at  TIMESTAMP          — DB default (CURRENT_TIMESTAMP)
 *
 * Single-use consume is one conditional `UPDATE ... WHERE token = ? AND
 * consumed_at IS NULL AND expires_at > ?`; SQLite applies the write atomically,
 * so exactly one concurrent caller observes a change.
 *
 * `makeJwtApp()` wires a Rossa app around a `JWTAuthService`:
 *   POST /token                — issue an access/refresh pair
 *   GET  /secure               — `jwtAuth`
 *   POST /refresh              — `jwtRefresh` (consumes `x-refresh-token`)
 *   POST /combined             — `jwtAuth` then `jwtRefresh` (auth-first)
 *   POST /combined-refresh-first — `jwtRefresh` then `jwtAuth` (probe order)
 */

import { SQL } from "bun";
import {
  Column,
  DbRepository,
  DbSchema,
  JWTAuthService,
  Methods,
  Rossa,
  getDialect,
  jwtAuth,
  jwtRefresh,
  route,
  use,
} from "rossa";
import type { ctx, JWTConfig, JwtRefreshTokenStore } from "rossa";
import { sqliteFile, sweepTmp, type TempSqliteFile } from "../helpers/db";

/**
 * Teardown coordination for concurrently executing `bun test` files.
 *
 * `sweepTmp()` deletes the *whole* `tests/.tmp/` tree, while Bun runs test
 * files concurrently in one process. A per-file sweep would therefore delete
 * another file's live SQLite database. Each JWT test file leases itself here at
 * module load, and only the last release sweeps — when no leased file and no
 * live store remain.
 */
let leasedFiles = 0;
let liveStores = 0;

/** Register the current test file's interest in `tests/.tmp/`. Idempotent release. */
export function leaseJwtSuiteFile(): () => void {
  leasedFiles += 1;
  let released = false;
  return () => {
    if (released) return;
    released = true;
    leasedFiles -= 1;
  };
}

/** Sweep only when every leased JWT file and every store has been released. */
export async function sweepTmpWhenIdle(): Promise<void> {
  if (leasedFiles > 0 || liveStores > 0) return;
  await sweepTmp();
}

/** Row shape of the canonical `refresh_tokens` table. */
export interface RefreshTokenRow {
  token: string;
  payload: string;
  expires_at: number;
  consumed_at: number | null;
  created_at: string;
}

/** Schema used by the canonical store (exported for P8 reuse). */
export function refreshTokenSchema(): DbSchema<RefreshTokenRow> {
  return new DbSchema<RefreshTokenRow>(
    "refresh_tokens",
    {
      token: new Column("text").primary,
      payload: new Column("json").notNull,
      expires_at: new Column("integer").notNull,
      consumed_at: new Column("integer"),
      created_at: new Column("timestamp").defaultNow,
    },
    getDialect("sqlite"),
  );
}

/** Decode a JWT's payload segment without verifying it (for the payload column). */
function decodeClaims(token: string): Record<string, unknown> {
  const segment = token.split(".")[1];
  if (!segment) return {};
  try {
    const parsed: unknown = JSON.parse(
      Buffer.from(segment, "base64url").toString("utf8"),
    );
    return parsed !== null && typeof parsed === "object"
      ? (parsed as Record<string, unknown>)
      : {};
  } catch {
    return {};
  }
}

export interface SqliteRefreshTokenStoreOptions {
  /** File label under `tests/.tmp/<run-id>/` (ignored when `path` is set). */
  label?: string;
  /** Reuse an existing database file (restart-survival / second-instance tests). */
  path?: string;
}

/**
 * SQLite-backed refresh-token store. One instance owns one `SQL` connection.
 * `dispose()` closes the connection and (unless `path` was supplied) deletes the
 * file allocated by `sqliteFile()`.
 */
export class SqliteRefreshTokenStore implements JwtRefreshTokenStore {
  readonly path: string;
  readonly db: SQL;
  readonly schema: DbSchema<RefreshTokenRow>;
  readonly repository: DbRepository<RefreshTokenRow>;
  readonly file: TempSqliteFile | null;
  #disposed = false;

  constructor(options: SqliteRefreshTokenStoreOptions = {}) {
    this.file = options.path === undefined ? sqliteFile(options.label ?? "jwt") : null;
    this.path = options.path ?? this.file!.path;
    this.db = new SQL(`sqlite://${this.path}`);
    this.schema = refreshTokenSchema();
    this.repository = new DbRepository(this.db, this.schema);
    liveStores += 1;
  }

  /** Create the table if it does not exist (dialect emits `IF NOT EXISTS`). */
  async initialize(): Promise<void> {
    await this.repository.create();
  }

  async save(token: string, expiresAt: number): Promise<void> {
    await this.repository.insert({
      token,
      payload: JSON.stringify(decodeClaims(token)),
      expires_at: expiresAt,
      consumed_at: null,
    } as unknown as RefreshTokenRow);
  }

  /**
   * Atomically claim a token: one `UPDATE` that matches only an unconsumed,
   * unexpired row. Returns `true` for exactly one racing caller.
   */
  async consume(token: string): Promise<boolean> {
    const now = Date.now();
    const updated = await this.repository.update(
      {
        token,
        consumed_at: null,
        expires_at: { operator: ">", value: now },
      } as unknown as RefreshTokenRow,
      { consumed_at: now } as Partial<RefreshTokenRow>,
    );
    return updated.length === 1;
  }

  /** Direct read used by tests to prove persistence (not part of the contract). */
  findRow(token: string): Promise<RefreshTokenRow | null> {
    return this.repository.find({ token } as unknown as RefreshTokenRow);
  }

  /** All rows, newest insert last. */
  listRows(): Promise<RefreshTokenRow[]> {
    return this.repository.findAll();
  }

  /** Close the connection, then delete the temp file when this store owns it. */
  async dispose(): Promise<void> {
    if (this.#disposed) return;
    this.#disposed = true;
    liveStores -= 1;
    try {
      await this.db.close();
    } finally {
      await this.file?.dispose();
    }
  }
}

export interface JwtAppOptions {
  store: JwtRefreshTokenStore;
  /** HMAC secret. Tests pass the same secret to every service instance. */
  secret?: string;
  config?: JWTConfig;
}

export interface JwtApp {
  app: Rossa;
  service: JWTAuthService<Record<string, unknown>>;
}

/** Build the fixture Rossa app wiring `JWTAuthService` + both guards. */
export function makeJwtApp(options: JwtAppOptions): JwtApp {
  const service = new JWTAuthService<Record<string, unknown>>(
    options.store,
    options.secret ?? "jwt-test-secret",
    options.config,
  );

  const auth = jwtAuth(service);
  const refresh = jwtRefresh(service);

  @route("/token")
  class tokenRoute extends Methods {
    async post({ req }: ctx): Promise<Response> {
      const body = (await req.json()) as Record<string, unknown> | null;
      const tokens = await service.issue(body ?? {});
      return Response.json(tokens);
    }
  }

  @route("/secure")
  class secureRoute extends Methods {
    @use(auth)
    async get({ jwtData }: ctx): Promise<Response> {
      return Response.json({ ok: true, jwtData });
    }
  }

  @route("/refresh")
  class refreshRoute extends Methods {
    @use(refresh)
    async post({ jwtData, data }: ctx): Promise<Response> {
      return Response.json({
        ok: true,
        jwtData,
        jwtRefreshData: data.jwtRefreshData,
        tokens: data.jwtTokens,
      });
    }
  }

  @route("/combined")
  class combinedRoute extends Methods {
    @use(auth, refresh)
    async post({ jwtData, data }: ctx): Promise<Response> {
      return Response.json({
        ok: true,
        jwtData,
        jwtRefreshData: data.jwtRefreshData,
        tokens: data.jwtTokens,
      });
    }
  }

  @route("/combined-refresh-first")
  class combinedRefreshFirstRoute extends Methods {
    @use(refresh, auth)
    async post({ jwtData, data }: ctx): Promise<Response> {
      return Response.json({
        ok: true,
        jwtData,
        jwtRefreshData: data.jwtRefreshData,
        tokens: data.jwtTokens,
      });
    }
  }

  const app = new Rossa();
  app.register(
    tokenRoute,
    secureRoute,
    refreshRoute,
    combinedRoute,
    combinedRefreshFirstRoute,
  );
  return { app, service };
}
