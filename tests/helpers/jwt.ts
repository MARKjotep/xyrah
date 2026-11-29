/**
 * JWT factories for tests.
 *
 * Tokens are signed through rossa's real `JWTAuthService` with a minimal inline
 * refresh-token store (a `Set`), so helpers never import fixture apps.
 *
 * `ROSSA` quirk (rossa@0.1.1): `sign()` takes only a payload. Lifetime is a
 * service-level setting (`JWTConfig.tokenValidity`, in minutes), so
 * `expiresIn` is expressed in **seconds** here and converted.
 */

import { JWTAuthService } from "rossa";
import type { JwtRefreshTokenStore } from "rossa";

export interface MakeTokenOptions {
  /** HMAC secret. Defaults to `"test-secret"`. */
  secret?: string;
  /** Access-token lifetime in seconds (must be > 0). Omit for rossa's default 15 minutes. */
  expiresIn?: number;
}

function memoryStore(): JwtRefreshTokenStore {
  const tokens = new Set<string>();
  return {
    async initialize(): Promise<void> {},
    async save(token: string): Promise<void> {
      tokens.add(token);
    },
    async consume(token: string): Promise<boolean> {
      return tokens.delete(token);
    },
  };
}

/** Sign an access token with rossa's `JWTAuthService`. */
export function makeToken(
  payload: Record<string, unknown>,
  opts: MakeTokenOptions = {},
): string {
  const config =
    opts.expiresIn === undefined ? undefined : { tokenValidity: opts.expiresIn / 60 };
  const service = new JWTAuthService(
    memoryStore(),
    opts.secret ?? "test-secret",
    config,
  );
  return service.sign(payload);
}

/**
 * Corrupt a token's signature while keeping the three-segment JWT shape, so
 * `verify()` sees a well-formed token with a bad HMAC.
 */
export function tamperToken(token: string): string {
  const parts = token.split(".");
  if (parts.length !== 3) return `${token}.tampered`;

  const [header, payload, signature] = parts;
  const first = signature[0] ?? "A";
  const replacement = first === "A" ? "B" : "A";
  return `${header}.${payload}.${replacement}${signature.slice(1)}`;
}
