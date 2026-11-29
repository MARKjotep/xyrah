/**
 * Comparison fixture only: the same `SessionAuthInterface` contract backed by a
 * process-local `Map` instead of SQLite.
 *
 * Used exactly once (`tests/session/sqlite-store.test.ts`) to prove that the
 * ORM store persists where this one cannot: creating a second store instance
 * loses every session because the state never left the process. Never use this
 * as the default test store — `session-sqlite.ts` is canonical.
 */

import { SessionAuthInterface, type AuthConfig, type ServerSide } from "rossa";

export interface MemorySessionEntry {
  data: Record<string, unknown>;
  /** Epoch milliseconds. */
  expiration: number;
  createdAt: number;
}

export class MemorySessionAuth extends SessionAuthInterface {
  readonly entries = new Map<string, MemorySessionEntry>();

  constructor(config: AuthConfig = {}, salt = "rossa-session-memory-salt") {
    super({ COOKIE_SECURE: false, ...config }, salt);
  }

  async init(): Promise<void> {
    // No schema, no persistence.
  }

  async fetchData(
    sid: string,
    _readonly?: boolean,
  ): Promise<{ data: Record<string, unknown>; expiration: Date } | undefined> {
    const entry = this.entries.get(sid);
    if (!entry) return undefined;
    return { data: { ...entry.data }, expiration: new Date(entry.expiration) };
  }

  async saveSession(session: ServerSide, headers: Headers): Promise<void> {
    this.entries.set(session.sid, {
      data: { ...session.data },
      expiration: Date.now() + this.config.SESSION_LIFETIME * 86_400_000,
      createdAt: this.entries.get(session.sid)?.createdAt ?? Date.now(),
    });
    this.setCookie(session, headers);
  }

  async deleteSession(session: ServerSide, headers: Headers): Promise<void> {
    this.entries.delete(session.sid);
    this.removeCookie(session, headers);
  }

  async rawRow(sid: string): Promise<MemorySessionEntry | null> {
    const entry = this.entries.get(sid);
    return entry ? { ...entry, data: { ...entry.data } } : null;
  }

  async countRows(): Promise<number> {
    return this.entries.size;
  }
}
