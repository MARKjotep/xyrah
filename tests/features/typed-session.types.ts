/**
 * Compile-time probe for feature 12 (`session<TData>()` / `SessionContext`).
 *
 * Bun strips types, so `bun test` cannot prove the generic erases casts. This
 * file is type-checked separately with:
 *
 *   node_modules/.bin/tsc -p tests/features/tsconfig.types.json
 *
 * Every assignment below fails to compile if the session data is not typed.
 */

import { Methods, route, session, use } from "rossa";
import type { SessionAuthInterface, SessionContext } from "rossa";

interface AccountSession {
  userId: number;
  email: string;
  role?: string;
}

declare const auth: SessionAuthInterface<AccountSession>;
declare const untypedAuth: SessionAuthInterface;

const typedGuard = session<AccountSession>(auth);
const untypedGuard = session(untypedAuth);

@route("/types/typed")
class TypedSessionProbe extends Methods {
  @use(typedGuard)
  get(context: SessionContext<AccountSession>): Response {
    const email: string = context.session!.email;
    const userId: number = context.session!.userId;
    const role: string | undefined = context.session?.role;
    return Response.json({ email, userId, role });
  }
}

@route("/types/untyped")
class UntypedSessionProbe extends Methods {
  @use(untypedGuard)
  get(context: SessionContext): Response {
    // The untyped form keeps working: data is a string-keyed record.
    const data: Record<string, unknown> = { ...context.session?.data };
    return Response.json({ data });
  }
}
