/**
 * Feature-verification stores, owned by `tests/features/**`.
 *
 * Both stores are thin adapters over Rossa's built-in ORM (`DbSchema` /
 * `DbRepository` + `getDialect("sqlite")`), mirroring the contracts documented
 * by rossa 0.1.2:
 *
 * - `SqliteSessionAuth` persists `{ sid, data, expiration }` and lets the
 *   `session()` guard decide when to serialize/cookie/persist.
 * - `SqliteRefreshTokenStore` is a claim-once store: the row stays in SQLite
 *   with `consumed_at` stamped, so the audit trail survives reuse rejection.
 *   It also implements the optional `deleteExpired(before)` cleanup hook.
 *
 * No production code or shared fixture is imported: the feature suite must keep
 * working while sibling workers edit `tests/fixtures/**`.
 */

import {
  Column,
  DbRepository,
  DbSchema,
  SessionAuthInterface,
  getDialect,
  type AuthConfig,
  type JwtRefreshTokenStore,
  type ServerSide,
} from "rossa";
import { SQL } from "bun";

// ---------------------------------------------------------------------------
// Sessions
// ---------------------------------------------------------------------------

/** One `feature_sessions` row. */
export interface SessionRow {
  sid: string;
  /** JSON-encoded session payload. */
  data: string;
  /** Epoch milliseconds; `new Date(expiration)` is what the base class checks. */
  expiration: number;
  createdAt: number;
}

function sessionsSchema(table = "feature_sessions"): DbSchema<SessionRow> {
  return new DbSchema<SessionRow>(
    table,
    {
      sid: new Column("text").primary.notNull,
      data: new Column("json").notNull,
      expiration: new Column("integer").notNull,
      createdAt: new Column("integer").notNull,
    },
    getDialect("sqlite"),
  );
}

function parseData(raw: unknown): Record<string, unknown> {
  if (typeof raw === "string") {
    try {
      const value: unknown = JSON.parse(raw);
      return value !== null && typeof value === "object" && !Array.isArray(value)
        ? (value as Record<string, unknown>)
        : {};
    } catch {
      return {};
    }
  }
  if (raw !== null && typeof raw === "object" && !Array.isArray(raw)) {
    return raw as Record<string, unknown>;
  }
  return {};
}

/** SQLite-backed `SessionAuthInterface` used only by the feature suite. */
export class SqliteSessionAuth extends SessionAuthInterface {
  readonly file: string;
  readonly db: Bun.SQL;
  readonly repo: DbRepository<SessionRow>;

  constructor(file: string, config: AuthConfig = {}, salt = "features-session-salt") {
    super({ COOKIE_SECURE: false, ...config }, salt);
    this.file = file;
    this.db = new Bun.SQL({ adapter: "sqlite", filename: file });
    this.repo = new DbRepository<SessionRow>(this.db, sessionsSchema());
  }

  async init(): Promise<void> {
    await this.repo.create();
  }

  async fetchData(
    sid: string,
    _readonly?: boolean,
  ): Promise<{ data: Record<string, unknown>; expiration: Date } | undefined> {
    const row = await this.repo.find({ sid });
    if (!row) return undefined;
    return { data: parseData(row.data), expiration: new Date(row.expiration) };
  }

  async saveSession(session: ServerSide, headers: Headers): Promise<void> {
    const expiration = Date.now() + this.config.SESSION_LIFETIME * 86_400_000;
    const data = JSON.stringify(session.data);
    if (await this.repo.exists({ sid: session.sid })) {
      await this.repo.update({ sid: session.sid }, { data, expiration });
    } else {
      await this.repo.insert({
        sid: session.sid,
        data,
        expiration,
        createdAt: Date.now(),
      });
    }
    this.setCookie(session, headers);
  }

  async deleteSession(session: ServerSide, headers: Headers): Promise<void> {
    await this.repo.delete({ sid: session.sid });
    this.removeCookie(session, headers);
  }

  // ---- Direct inspection used by tests (never part of the guard path) ----

  async rawRow(sid: string): Promise<SessionRow | null> {
    return this.repo.find({ sid });
  }

  async countRows(): Promise<number> {
    return this.repo.count({});
  }

  async close(): Promise<void> {
    await this.db.close();
  }
}

// ---------------------------------------------------------------------------
// Refresh tokens
// ---------------------------------------------------------------------------

export interface RefreshTokenRow {
  token: string;
  payload: string;
  expires_at: number;
  consumed_at: number | null;
  created_at: string;
}

function refreshTokenSchema(): DbSchema<RefreshTokenRow> {
  return new DbSchema<RefreshTokenRow>(
    "feature_refresh_tokens",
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

function decodeClaims(token: string): Record<string, unknown> {
  const segment = token.split(".")[1];
  if (!segment) return {};
  try {
    const parsed: unknown = JSON.parse(Buffer.from(segment, "base64url").toString("utf8"));
    return parsed !== null && typeof parsed === "object" && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : {};
  } catch {
    return {};
  }
}

/**
 * Claim-once SQLite refresh-token store.
 *
 * `consume` performs one conditional `UPDATE`; the row is retained with
 * `consumed_at` set, which is exactly the audit-row implementation the
 * claim-once contract permits.
 */
export class SqliteRefreshTokenStore implements JwtRefreshTokenStore {
  readonly path: string;
  readonly db: SQL;
  readonly repo: DbRepository<RefreshTokenRow>;
  #disposed = false;

  constructor(path: string) {
    this.path = path;
    this.db = new SQL(`sqlite://${path}`);
    this.repo = new DbRepository<RefreshTokenRow>(this.db, refreshTokenSchema());
  }

  async initialize(): Promise<void> {
    await this.repo.create();
  }

  async save(token: string, expiresAt: number): Promise<void> {
    await this.repo.insert({
      token,
      payload: JSON.stringify(decodeClaims(token)),
      expires_at: expiresAt,
      consumed_at: null,
    } as unknown as RefreshTokenRow);
  }

  async consume(token: string): Promise<boolean> {
    const now = Date.now();
    const updated = await this.repo.update(
      {
        token,
        consumed_at: null,
        expires_at: { operator: ">", value: now },
      } as unknown as RefreshTokenRow,
      { consumed_at: now } as Partial<RefreshTokenRow>,
    );
    return updated.length === 1;
  }

  /**
   * Optional cleanup hook: delete consumed rows and rows expired before
   * `before`. Returns the number of deleted rows.
   */
  async deleteExpired(before: number = Date.now()): Promise<number> {
    const rows = await this.repo.findAll();
    let deleted = 0;
    for (const row of rows) {
      const expired = row.expires_at < before;
      const consumed = row.consumed_at !== null;
      if (!expired && !consumed) continue;
      await this.repo.delete({ token: row.token });
      deleted += 1;
    }
    return deleted;
  }

  async findRow(token: string): Promise<RefreshTokenRow | null> {
    return this.repo.find({ token });
  }

  async countRows(): Promise<number> {
    return this.repo.count({});
  }

  async dispose(): Promise<void> {
    if (this.#disposed) return;
    this.#disposed = true;
    await this.db.close();
  }
}
