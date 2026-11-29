/**
 * Comparison `JwtRefreshTokenStore` backed by a `Map`.
 *
 * Used only to separate library/guard semantics from persistence behavior
 * (see `tests/jwt/init.test.ts`). Production and canonical tests use
 * `jwt-store-sqlite.ts` instead.
 */

import type { JwtRefreshTokenStore } from "rossa";

export interface MemoryRefreshToken {
  payload: Record<string, unknown>;
  expiresAt: number;
  consumedAt: number | null;
}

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

export class MemoryRefreshTokenStore implements JwtRefreshTokenStore {
  readonly entries = new Map<string, MemoryRefreshToken>();
  initializeCalls = 0;
  saveCalls = 0;

  async initialize(): Promise<void> {
    this.initializeCalls += 1;
  }

  async save(token: string, expiresAt: number): Promise<void> {
    this.saveCalls += 1;
    this.entries.set(token, {
      payload: decodeClaims(token),
      expiresAt,
      consumedAt: null,
    });
  }

  async consume(token: string): Promise<boolean> {
    const entry = this.entries.get(token);
    if (!entry || entry.consumedAt !== null || entry.expiresAt <= Date.now()) {
      return false;
    }
    entry.consumedAt = Date.now();
    return true;
  }
}
