/**
 * Rossa feature-verification fixture.
 *
 * Each route below isolates one acceptance criterion from
 * `.ai/frameworks/rossa-feature.md`. Tests in `tests/features/*.test.ts` start a
 * fresh app/server per case; SQLite-backed stores get a fresh `sqliteFile()`
 * per test, so no state leaks between assertions.
 */

import {
  JWTAuthService,
  Methods,
  Rossa,
  cors,
  createGuard,
  errorHandler,
  json,
  jwtAuth,
  jwtRefresh,
  jwtRotate,
  keys,
  multipart,
  requireSession,
  route,
  security,
  sendError,
  session,
  urlencoded,
  use,
  validateUrl,
  z,
  type AuthConfig,
  type ServerSide,
  type SessionContext,
  type JwtRefreshTokenStore,
} from "rossa";
import type { ctx as Ctx } from "rossa";
import { SqliteSessionAuth } from "./stores";

// ---------------------------------------------------------------------------
// Guard / body / URL fixture
// ---------------------------------------------------------------------------

const JSON_SCHEMA = z.object({
  name: z.string(),
  age: z.number().optional(),
});

const CUSTOM_HEADER_GUARD = createGuard(
  async (context, next, _options, config) => {
    if (context.req.headers.get("x-allowed") === "1") return await next();
    return sendError(config);
  },
  {
    id: "features-custom-guard",
    code: 403,
    message: "deny-default",
    headers: { "x-factory": "1" },
  },
);

@route("/guard/custom/default")
@use(CUSTOM_HEADER_GUARD())
class GuardDefaultRoute extends Methods {
  get(context: Ctx): Response {
    return context.res.json({ ok: true });
  }
}

@route("/guard/custom/override")
@use(CUSTOM_HEADER_GUARD(undefined, { code: 451, message: "teapot", headers: { "x-override": "1" } }))
class GuardOverrideRoute extends Methods {
  get(context: Ctx): Response {
    return context.res.json({ ok: true });
  }
}

@route("/guard/custom/code-only")
@use(CUSTOM_HEADER_GUARD(undefined, { code: 409 }))
class GuardCodeOnlyRoute extends Methods {
  get(context: Ctx): Response {
    return context.res.json({ ok: true });
  }
}

@route("/guard/custom/cors-header")
@use(CUSTOM_HEADER_GUARD(undefined, { headers: { "Access-Control-Allow-Origin": "http://allowed.test" } }))
class GuardCorsHeaderRoute extends Methods {
  get(context: Ctx): Response {
    return context.res.json({ ok: true });
  }
}

@route("/guard/cors")
@use(cors({ origin: ["http://allowed.test"] }))
class CorsRoute extends Methods {
  get(context: Ctx): Response {
    return context.res.json({ ok: true, guard: "cors" });
  }
}

@route("/body/json")
@use(json(JSON_SCHEMA))
class JsonBodyRoute extends Methods {
  post(context: Ctx): Response {
    const legacy = (context.req as unknown as { _json?: unknown })._json ?? null;
    return context.res.json({ body: context.body ?? null, legacy });
  }
}

@route("/body/keys")
@use(keys(["name"]))
class KeysBodyRoute extends Methods {
  post(context: Ctx): Response {
    return context.res.json({ body: context.body ?? null });
  }
}

@route("/form/urlencoded/lenient")
@use(urlencoded())
class UrlencodedLenientRoute extends Methods {
  post(context: Ctx): Response {
    return context.res.json({ form: context.form });
  }
}

@route("/form/urlencoded/strict")
@use(urlencoded({ strict: true }))
class UrlencodedStrictDefaultRoute extends Methods {
  post(context: Ctx): Response {
    return context.res.json({ form: context.form });
  }
}

@route("/form/urlencoded/strict/custom")
@use(urlencoded({ strict: true }, { code: 422, message: "Bad form" }))
class UrlencodedStrictCustomRoute extends Methods {
  post(context: Ctx): Response {
    return context.res.json({ form: context.form });
  }
}

@route("/form/multipart")
@use(multipart())
class MultipartRoute extends Methods {
  async post(context: Ctx): Promise<Response> {
    const form: Record<string, unknown> = {};
    for (const [name, value] of Object.entries(context.form)) {
      if (value instanceof File) {
        form[name] = {
          name: value.name,
          type: value.type,
          size: value.size,
          bytes: Array.from(new Uint8Array(await value.arrayBuffer())),
        };
      } else {
        form[name] = value;
      }
    }
    return context.res.json({ form });
  }
}

@route("/url/validate")
@use(validateUrl())
class ValidateUrlDefaultRoute extends Methods {
  get(context: Ctx): Response {
    return context.res.json({ ok: true, url: context.url.pathname });
  }
}

@route("/url/validate/off")
@use(validateUrl({ sanitizePaths: false }))
class ValidateUrlOffRoute extends Methods {
  get(context: Ctx): Response {
    return context.res.json({ ok: true });
  }
}

@route("/url/validate/limited")
@use(validateUrl({ maxQueryLength: 10 }))
class ValidateUrlLimitedRoute extends Methods {
  get(context: Ctx): Response {
    return context.res.json({ ok: true });
  }
}

@route("/url/validate/keys")
@use(validateUrl({ disallowedKeys: ["bad"] }))
class ValidateUrlKeysRoute extends Methods {
  get(context: Ctx): Response {
    return context.res.json({ ok: true });
  }
}

@route("/response/security")
@use(security())
class SecurityRoute extends Methods {
  get(context: Ctx): Response {
    return context.res.json({ ok: true });
  }
}

@route("/response/throw")
@use(errorHandler())
class ErrorHandlerRoute extends Methods {
  get(): Response {
    throw new Error("features fixture boom /private/var/secret");
  }
}

@route("/method/get-only")
class GetOnlyRoute extends Methods {
  get(context: Ctx): Response {
    return context.res.json({ ok: true, method: "GET" });
  }
}

/** Build the guard/body/URL fixture app. */
export function makeGuardsApp(): Rossa {
  const app = new Rossa();
  app.register(
    GuardDefaultRoute,
    GuardOverrideRoute,
    GuardCodeOnlyRoute,
    GuardCorsHeaderRoute,
    CorsRoute,
    JsonBodyRoute,
    KeysBodyRoute,
    UrlencodedLenientRoute,
    UrlencodedStrictDefaultRoute,
    UrlencodedStrictCustomRoute,
    MultipartRoute,
    ValidateUrlDefaultRoute,
    ValidateUrlOffRoute,
    ValidateUrlLimitedRoute,
    ValidateUrlKeysRoute,
    SecurityRoute,
    ErrorHandlerRoute,
    GetOnlyRoute,
  );
  return app;
}

// ---------------------------------------------------------------------------
// Session fixture
// ---------------------------------------------------------------------------

/** Session data shape used by the typed-generics probe. */
export interface AccountSession {
  userId: number;
  email: string;
  role?: string;
  touched?: string;
}

export interface SessionFeatureAppOptions {
  /** Configuration passed to the SQLite session service. */
  config?: AuthConfig;
}

export interface SessionFeatureApp {
  app: Rossa;
  auth: SqliteSessionAuth;
  init(): Promise<void>;
  close(): Promise<void>;
}

/** Build the session feature app around one fresh SQLite file. */
export function makeSessionFeatureApp(
  file: string,
  options: SessionFeatureAppOptions = {},
): SessionFeatureApp {
  const auth = new SqliteSessionAuth(file, options.config ?? {});

  @route("/session/create")
  class CreateSessionRoute extends Methods {
    @use(session(auth))
    get(context: Ctx): Response {
      const current = context.session as ServerSide & Record<string, unknown>;
      current.email = "ada@example.test";
      current.userId = 7;
      return context.res.json({ sid: current.sid, data: { ...current.data } });
    }
  }

  @route("/session/read")
  class ReadSessionRoute extends Methods {
    @use(session(auth), requireSession())
    get(context: Ctx): Response {
      const current = context.session as ServerSide;
      return context.res.json({ sid: current.sid, data: { ...current.data } });
    }
  }

  @route("/session/rotate")
  class RotateSessionRoute extends Methods {
    @use(session(auth))
    async post(context: Ctx): Promise<Response> {
      const current = context.session as ServerSide & Record<string, unknown>;
      const previousSid = current.sid;
      await current.rotate();
      current.role = "admin";
      return context.res.json({ previousSid, sid: current.sid, data: { ...current.data } });
    }
  }

  @route("/session/readonly")
  class ReadonlySessionRoute extends Methods {
    @use(session({ auth, readonly: true }))
    get(context: Ctx): Response {
      const current = context.session as ServerSide & Record<string, unknown>;
      const before = { ...current.data };
      current.touched = `at-${Date.now()}`;
      current.email = "readonly@example.test";
      return context.res.json({
        sid: current.sid,
        isReadOnly: current.isReadOnly,
        before,
        after: { ...current.data },
      });
    }
  }

  @route("/session/typed")
  class TypedSessionRoute extends Methods {
    @use(session<AccountSession>(auth))
    get(context: SessionContext<AccountSession>): Response {
      context.session!.email = "typed@example.test";
      context.session!.role = "operator";
      return context.res.json({
        email: context.session?.email,
        role: context.session?.role,
        userId: context.session?.userId,
      });
    }
  }

  @route("/session/untyped")
  class UntypedSessionRoute extends Methods {
    @use(session(auth))
    get(context: Ctx): Response {
      const current = context.session as ServerSide;
      return context.res.json({ data: { ...current.data } });
    }
  }

  const app = new Rossa();
  app.register(
    CreateSessionRoute,
    ReadSessionRoute,
    RotateSessionRoute,
    ReadonlySessionRoute,
    TypedSessionRoute,
    UntypedSessionRoute,
  );

  return {
    app,
    auth,
    async init(): Promise<void> {
      await auth.init();
    },
    async close(): Promise<void> {
      await auth.close();
    },
  };
}

// ---------------------------------------------------------------------------
// JWT fixture
// ---------------------------------------------------------------------------

export interface JwtFeatureAppOptions {
  secret?: string;
  config?: { tokenValidity?: number; refreshValidity?: number };
}

export interface JwtFeatureApp {
  app: Rossa;
  service: JWTAuthService<Record<string, unknown>>;
}

/** Build the JWT feature app around a caller-provided refresh store. */
export function makeJwtFeatureApp(
  store: JwtRefreshTokenStore,
  options: JwtFeatureAppOptions = {},
): JwtFeatureApp {
  const service = new JWTAuthService<Record<string, unknown>>(
    store,
    options.secret ?? "features-jwt-secret",
    options.config,
  );

  @route("/jwt/token")
  class TokenRoute extends Methods {
    async post(context: Ctx): Promise<Response> {
      const body = (await context.req.json().catch(() => ({}))) as Record<string, unknown>;
      return Response.json(await service.issue(body));
    }
  }

  @route("/jwt/secure")
  class SecureRoute extends Methods {
    @use(jwtAuth(service))
    get(context: Ctx): Response {
      return context.res.json({ jwtData: context.jwtData });
    }
  }

  @route("/jwt/refresh")
  class RefreshRoute extends Methods {
    @use(jwtRefresh(service))
    post(context: Ctx): Response {
      return context.res.json({
        jwtData: context.jwtData,
        refreshData: context.data.jwtRefreshData,
        tokens: context.data.jwtTokens,
      });
    }
  }

  @route("/jwt/combined")
  class CombinedRoute extends Methods {
    @use(jwtAuth(service), jwtRefresh(service))
    post(context: Ctx): Response {
      return context.res.json({
        jwtData: context.jwtData,
        refreshData: context.data.jwtRefreshData,
        tokens: context.data.jwtTokens,
      });
    }
  }

  @route("/jwt/combined-refresh-first")
  class CombinedRefreshFirstRoute extends Methods {
    @use(jwtRefresh(service), jwtAuth(service))
    post(context: Ctx): Response {
      return context.res.json({
        jwtData: context.jwtData,
        refreshData: context.data.jwtRefreshData,
        tokens: context.data.jwtTokens,
      });
    }
  }

  @route("/jwt/rotate")
  class RotateRoute extends Methods {
    @use(jwtRotate(service))
    post(context: Ctx): Response {
      return context.res.json({
        jwtData: context.jwtData,
        refreshData: context.data.jwtRefreshData,
        tokens: context.data.jwtTokens,
      });
    }
  }

  @route("/jwt/cleanup")
  class CleanupRoute extends Methods {
    async post(context: Ctx): Promise<Response> {
      const raw = context.url.searchParams.get("before");
      const before = raw === null ? undefined : Number(raw);
      const deleted = before === undefined
        ? await service.deleteExpired()
        : await service.deleteExpired(before);
      return context.res.json({ deleted: deleted ?? null });
    }
  }

  const app = new Rossa();
  app.register(
    TokenRoute,
    SecureRoute,
    RefreshRoute,
    CombinedRoute,
    CombinedRefreshFirstRoute,
    RotateRoute,
    CleanupRoute,
  );
  return { app, service };
}
