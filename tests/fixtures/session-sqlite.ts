/**
 * Canonical session store fixture: `SessionAuthInterface` backed by a real
 * SQLite file through Rossa's built-in ORM (`DbSchema` / `DbRepository` +
 * `getDialect("sqlite")`, Bun's `SQL` client).
 *
 * Verified against rossa@0.1.2 (see `.ai/reports/REPORT-reconcile.md`):
 * - `fetchData()` must return `{ data, expiration }`; the base class checks
 *   `isNotExpired(new Date(expiration))` and rebuilds the session from `data`.
 * - `expiration` is persisted as epoch milliseconds (`Column("integer")`)
 *   because Bun's SQL client cannot bind `Date` values to SQLite.
 * - A read-only mount is declared at the guard: `session({ auth, readonly: true })`.
 *   The guard then calls `loadHeader(req, true)` and skips persistence.
 * - `saveSession` / `deleteSession` receive the outgoing response headers, so
 *   they are the place where `setCookie` / `removeCookie` are called.
 * - Replacing `ctx.session` no longer persists anything: the guard keeps the
 *   instance it loaded. Login therefore calls `ctx.session.rotate()` (the new
 *   sid-rotation API) and mutates that same session.
 */

import {
  Column,
  DbRepository,
  DbSchema,
  Methods,
  Rossa,
  SessionAuthInterface,
  createGuard,
  getDialect,
  requireSession,
  route,
  session,
  use,
  type AuthConfig,
  type ServerSide,
  type SessionValidator,
  ctx as Ctx,
} from "rossa";

/** One `sessions` row as stored in SQLite. */
export interface SessionRow {
  sid: string;
  /** JSON-encoded session data payload. */
  data: string;
  /** Epoch milliseconds; `new Date(expiration)` is what the base class checks. */
  expiration: number;
  /** Epoch milliseconds; informational. */
  createdAt: number;
}

export const SESSIONS_TABLE = "sessions";

/** `sessions` table definition (shared with the P8 production slice later). */
export function sessionsSchema(table = SESSIONS_TABLE): DbSchema<SessionRow> {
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

export interface ParsedSessionRow extends SessionRow {
  parsed: Record<string, unknown>;
}

function parseData(raw: unknown): Record<string, unknown> {
  if (typeof raw === "string") {
    try {
      const value = JSON.parse(raw);
      return value && typeof value === "object" && !Array.isArray(value) ? value : {};
    } catch {
      return {};
    }
  }
  if (raw && typeof raw === "object" && !Array.isArray(raw)) return raw as Record<string, unknown>;
  return {};
}

/** Map-backed session store = SQLite-backed session store through the ORM. */
export class SqliteSessionAuth extends SessionAuthInterface {
  readonly file: string;
  readonly db: Bun.SQL;
  readonly repo: DbRepository<SessionRow>;

  constructor(file: string, config: AuthConfig = {}, salt = "rossa-session-test-salt") {
    super({ COOKIE_SECURE: false, ...config }, salt);
    this.file = file;
    this.db = new Bun.SQL({ adapter: "sqlite", filename: file });
    this.repo = new DbRepository<SessionRow>(this.db, sessionsSchema());
  }

  /** Create the `sessions` table (idempotent, `CREATE TABLE IF NOT EXISTS`). */
  async init(): Promise<void> {
    await this.repo.create();
  }

  async fetchData(sid: string, _readonly?: boolean): Promise<{ data: Record<string, unknown>; expiration: Date } | undefined> {
    const row = await this.repo.find({ sid });
    if (!row) return undefined;
    return { data: parseData(row.data), expiration: new Date(row.expiration) };
  }

  async saveSession(session: ServerSide, headers: Headers): Promise<void> {
    const row = {
      sid: session.sid,
      data: JSON.stringify(session.data),
      expiration: Date.now() + this.config.SESSION_LIFETIME * 86_400_000,
    };
    if (await this.repo.exists({ sid: session.sid })) {
      await this.repo.update({ sid: session.sid }, { data: row.data, expiration: row.expiration });
    } else {
      await this.repo.insert({ ...row, createdAt: Date.now() });
    }
    this.setCookie(session, headers);
  }

  async deleteSession(session: ServerSide, headers: Headers): Promise<void> {
    await this.repo.delete({ sid: session.sid });
    this.removeCookie(session, headers);
  }

  // ---- Inspection helpers for tests (direct reads, not the guard path) ----

  /** Raw row (data still JSON-encoded), or `null`. */
  async rawRow(sid: string): Promise<SessionRow | null> {
    return this.repo.find({ sid });
  }

  /** Parsed row with the JSON payload decoded. */
  async row(sid: string): Promise<ParsedSessionRow | null> {
    const raw = await this.rawRow(sid);
    if (!raw) return null;
    return { ...raw, parsed: parseData(raw.data) };
  }

  async rows(): Promise<ParsedSessionRow[]> {
    const all = await this.repo.findAll();
    return all.map((raw) => ({ ...raw, parsed: parseData(raw.data) }));
  }

  async countRows(): Promise<number> {
    return this.repo.count({});
  }

  /** Overwrite a row's expiration (epoch ms) to probe expiry boundaries. */
  async setRowExpiration(sid: string, expiration: number): Promise<void> {
    await this.repo.update({ sid }, { expiration });
  }

  /** Delete a row directly, leaving any client cookie signature intact. */
  async deleteRow(sid: string): Promise<void> {
    await this.repo.delete({ sid });
  }

  async close(): Promise<void> {
    await this.db.close();
  }
}

export interface SessionGuardOptions {
  /** Also mount `/readonly/touch` behind a read-only session guard. */
  readonly?: boolean;
  /** Optional validator passed to `requireSession` on `/me`. */
  validator?: SessionValidator;
}

export interface SessionApp {
  app: Rossa;
  auth: SqliteSessionAuth;
  /** Present only when `guardOptions.readonly` is set. */
  readonlyAuth?: SqliteSessionAuth | undefined;
  /** Create tables for both stores. */
  init(): Promise<void>;
  /** Close both SQLite connections. */
  close(): Promise<void>;
}

async function readJSON(context: Ctx): Promise<Record<string, unknown>> {
  try {
    const body = await context.req.json();
    return body && typeof body === "object" && !Array.isArray(body) ? body : {};
  } catch {
    return {};
  }
}

function snapshot(session: ServerSide): Record<string, unknown> {
  return { ...session.data };
}

function configSnapshot(auth: SessionAuthInterface): Record<string, unknown> {
  return { ...auth.config };
}

/**
 * Wire a Rossa app that exercises the session contract:
 *
 * | Route                  | Contract                                          |
 * | ---------------------- | ------------------------------------------------- |
 * | `POST /login`          | rotate sid, persist identity, set cookie          |
 * | `GET /me`              | `session` + `requireSession` (+ optional validator)|
 * | `GET /me-validator`    | `requireSession(() => false)`                     |
 * | `POST /logout`         | clear data → row deleted + cookie expired         |
 * | `POST /prefs`          | anonymous writable session data                   |
 * | `GET /debug`           | session flags + data snapshot                     |
 * | `GET /cookie`          | raw `buildCookieString` as `Set-Cookie`           |
 * | `GET /mutate`          | in-handler row read (write-behind proof)          |
 * | `GET /double-write`    | guard + handler both mutate one session           |
 * | `GET /readonly/touch`  | read-only mutation is not persisted (optional)    |
 */
export function makeSessionApp(
  file: string,
  authConfig: AuthConfig = {},
  guardOptions: SessionGuardOptions = {},
): SessionApp {
  const auth = new SqliteSessionAuth(file, authConfig);
  const readonlyAuth = guardOptions.readonly ? new SqliteSessionAuth(file, authConfig) : undefined;

  @route("/login")
  class LoginController extends Methods {
    @use(session(auth))
    async post(context: Ctx): Promise<Response> {
      const body = await readJSON(context);
      const current = context.session as ServerSide & Record<string, unknown>;
      const previousSid = current.sid;

      // Drop any pre-login anonymous data before the identity is written.
      for (const key of Object.keys(current.data)) delete current[key];

      // Session fixation defence: rotate() mints a fresh signed sid and deletes
      // the previous row. The guard persists this same instance after the handler.
      await current.rotate();
      current.userId = Number(body.userId ?? 1);
      current.role = String(body.role ?? "user");
      current.loggedIn = true;

      return context.res.json({ ok: true, sid: current.sid, rotated: previousSid !== current.sid });
    }
  }

  @route("/me")
  class MeController extends Methods {
    @use(session(auth), requireSession(guardOptions.validator))
    async get(context: Ctx): Promise<Response> {
      const current = context.session as ServerSide;
      return context.res.json({ ok: true, sid: current.sid, data: snapshot(current) });
    }
  }

  @route("/me-validator")
  class MeValidatorController extends Methods {
    @use(session(auth), requireSession(() => false))
    async get(context: Ctx): Promise<Response> {
      return context.res.json({ ok: true, data: snapshot(context.session as ServerSide) });
    }
  }

  @route("/logout")
  class LogoutController extends Methods {
    @use(session(auth))
    async post(context: Ctx): Promise<Response> {
      const current = context.session as ServerSide & Record<string, unknown>;
      const removed = Object.keys(current.data);
      for (const key of removed) delete current[key];
      return context.res.json({ ok: true, removed, sid: current.sid });
    }
  }

  @route("/prefs")
  class PrefsController extends Methods {
    @use(session(auth))
    async post(context: Ctx): Promise<Response> {
      const body = await readJSON(context);
      const current = context.session as ServerSide & Record<string, unknown>;
      current.theme = String(body.theme ?? "dark");
      return context.res.json({ ok: true, sid: current.sid, data: snapshot(current) });
    }
  }

  @route("/debug")
  class DebugController extends Methods {
    @use(session(auth))
    async get(context: Ctx): Promise<Response> {
      const current = context.session as ServerSide;
      return context.res.json({
        sid: current.sid,
        isNew: current.isNew,
        isFound: current.isFound,
        isModified: current.isModified,
        isReadOnly: current.isReadOnly,
        length: current.length,
        data: snapshot(current),
      });
    }
  }

  @route("/cookie")
  class CookieController extends Methods {
    @use(session(auth))
    async get(context: Ctx): Promise<Response> {
      const current = context.session as ServerSide;
      const raw = context.url.searchParams.get("maxAge");
      const maxAge = raw === null ? undefined : Number(raw);
      const cookie =
        maxAge === undefined
          ? auth.buildCookieString(current)
          : auth.buildCookieString(current, maxAge);
      const headers = new Headers({
        "content-type": "application/json;charset=utf-8",
        "set-cookie": cookie,
      });
      return new Response(
        JSON.stringify({ cookie, config: configSnapshot(auth) }),
        { status: 200, headers },
      );
    }
  }

  @route("/mutate")
  class MutateController extends Methods {
    @use(session(auth))
    async get(context: Ctx): Promise<Response> {
      const current = context.session as ServerSide & Record<string, unknown>;
      const key = context.url.searchParams.get("key") ?? "marker";
      const value = context.url.searchParams.get("value") ?? "changed";
      current[key] = value;
      const inside = await auth.row(current.sid);
      return context.res.json({
        ok: true,
        sid: current.sid,
        rowInsideHandler: inside,
        dataInsideHandler: snapshot(current),
      });
    }
  }

  const writeInGuard = createGuard(
    async (context, next) => {
      const current = context.session as ServerSide & Record<string, unknown>;
      current.fromGuard = "guard";
      return next();
    },
    { id: "p3-write-in-guard" },
  )();

  @route("/double-write")
  class DoubleWriteController extends Methods {
    @use(session(auth), writeInGuard)
    async get(context: Ctx): Promise<Response> {
      const current = context.session as ServerSide & Record<string, unknown>;
      current.fromHandler = "handler";
      return context.res.json({ ok: true, sid: current.sid, data: snapshot(current) });
    }
  }

  const controllers: Array<typeof Methods> = [
    LoginController,
    MeController,
    MeValidatorController,
    LogoutController,
    PrefsController,
    DebugController,
    CookieController,
    MutateController,
    DoubleWriteController,
  ];

  if (readonlyAuth) {
    @route("/readonly/touch")
    class ReadonlyController extends Methods {
      @use(session({ auth: readonlyAuth!, readonly: true }), requireSession())
      async get(context: Ctx): Promise<Response> {
        const current = context.session as ServerSide & Record<string, unknown>;
        const before = snapshot(current);
        current.touched = `at-${Date.now()}`;
        current.counter = Number(current.counter ?? 0) + 1;
        return context.res.json({
          ok: true,
          sid: current.sid,
          isReadOnly: current.isReadOnly,
          before,
          after: snapshot(current),
        });
      }
    }
    controllers.push(ReadonlyController);
  }

  const app = new Rossa();
  app.register(...controllers);

  return {
    app,
    auth,
    readonlyAuth,
    async init(): Promise<void> {
      await auth.init();
      if (readonlyAuth) await readonlyAuth.init();
    },
    async close(): Promise<void> {
      await auth.close();
      if (readonlyAuth) await readonlyAuth.close();
    },
  };
}
