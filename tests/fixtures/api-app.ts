/**
 * P2 guard-inventory fixture: one standalone Rossa app with one route per
 * exported guard family, each handler returning a stable JSON shape
 * (`{ ok, guard, ... }`).
 *
 * This app is intentionally *not* `server/index.ts`: it has no Yvee SSR and its
 * only purpose is to exercise Rossa guard accept/reject paths over real HTTP.
 * Every `tests/guards/*.test.ts` file builds a fresh instance with
 * `startServer(apiApp())` so guard-order coupling cannot leak between suites.
 *
 * Runtime facts baked in here (all probed against rossa@0.1.2):
 * - `json(schema)` stores the parsed value on both `ctx.req._json` and
 *   `ctx.body`; `keys([...])` also populates `ctx.body`.
 * - `createGuard(handler, defaults)` returns a *factory*; call it to get a
 *   middleware (`customGuard(options)`), otherwise `@use` registers the factory
 *   itself and every request fails with "guard factory not invoked". A per-call
 *   `overrideConfig` now wins over the factory defaults, including `code`.
 * - `use` as a class decorator guards every implemented method; as a method
 *   decorator it guards only that method.
 * - `app.use` prepends, so the last global guard registered runs first.
 * - Rossa's base `Methods.options()` answers OPTIONS with 204 + `Allow`;
 *   unimplemented methods (HEAD, POST on a GET-only route) fall through to 404.
 */

import { resolve } from "node:path";
import {
  JWTAuthService,
  Methods,
  Rossa,
  apiKey,
  auth,
  authBearer,
  authorize,
  contentType,
  cookies,
  cors,
  createGuard,
  csrf,
  ctx,
  deny,
  errorHandler,
  header,
  ipFilter,
  json,
  jwtAuth,
  keys,
  logger,
  loggerFN,
  multipart,
  rateLimit,
  route,
  sanitize,
  security,
  sendError,
  smartCache,
  staticFiles,
  timeout,
  urlencoded,
  use,
  validateForm,
  validateQuery,
  validateUrl,
  z,
} from "rossa";

/** Bearer token accepted by `authBearer` fixture routes. */
export const BEARER_TOKEN = "bearer-ok";
/** API key accepted by the `apiKey` fixture route. */
export const API_KEY = "api-key-ok";
/** HMAC secret shared with tests through `makeToken(..., { secret: JWT_SECRET })`. */
export const JWT_SECRET = "p2-fixture-jwt-secret";
/** CSRF cookie name hard-coded by `csrf()`. */
export const CSRF_COOKIE = "csrf_token";

const LOOPBACK_ADDRESSES = ["127.0.0.1", "::1", "::ffff:127.0.0.1"];

/** Minimal inline refresh store: P4 owns the sqlite-backed one. */
function memoryRefreshStore() {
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

/** `jwtAuth` needs a service; refresh tokens are not exercised in P2 (P4). */
const jwtService = new JWTAuthService(memoryRefreshStore(), JWT_SECRET);

const JSON_SCHEMA = z.object({
  name: z.string(),
  age: z.number().optional(),
});

/** Custom guard from `createGuard`; call the factory to obtain a middleware. */
const customGuard = createGuard<{ header: string }>(
  (c, next, options, config) => {
    if (c.req.headers.get(options.header)) return next();
    return sendError(config);
  },
  { id: "p2-custom-guard", code: 418, message: "Custom guard rejected" },
);

/** Appends a name to `ctx.data.order`; used to prove global guard ordering. */
function orderProbe(name: string) {
  return createGuard((c, next) => {
    const order = (c.data.order ??= [] as string[]);
    order.push(name);
    return next();
  }, { id: `p2-order-${name}` })();
}

// ---------------------------------------------------------------------------
// Auth & identity
// ---------------------------------------------------------------------------

@route("/guard/auth/bearer")
@use(authBearer((_c, token) => token === BEARER_TOKEN))
class BearerRoute extends Methods {
  get(c: ctx): Response {
    return c.res.json({ ok: true, guard: "authBearer" });
  }
}

@route("/guard/auth/api-key")
@use(apiKey((_c, key) => key === API_KEY))
class ApiKeyRoute extends Methods {
  get(c: ctx): Response {
    return c.res.json({ ok: true, guard: "apiKey" });
  }
}

@route("/guard/auth/multi")
@use(
  auth({
    "x-user": (_c, value) => value === "admin",
    "x-role": (_c, value) => value === "admin",
  }),
)
class MultiAuthRoute extends Methods {
  get(c: ctx): Response {
    return c.res.json({ ok: true, guard: "auth" });
  }
}

@route("/guard/auth/authorize")
@use(
  authBearer((c, token) => {
    if (token === "admin-token") c.data.role = "admin";
    else if (token === "viewer-token") c.data.role = "viewer";
    return token === "admin-token" || token === "viewer-token";
  }),
  authorize((c) => c.data.role === "admin"),
)
class AuthorizeRoute extends Methods {
  get(c: ctx): Response {
    return c.res.json({ ok: true, guard: "authorize", role: c.data.role });
  }
}

// ---------------------------------------------------------------------------
// JWT (`jwtRefresh`, session, requireSession are cross-referenced to P4/P3)
// ---------------------------------------------------------------------------

@route("/guard/jwt")
@use(jwtAuth(jwtService))
class JwtRoute extends Methods {
  get(c: ctx): Response {
    return c.res.json({ ok: true, guard: "jwtAuth", claims: c.jwtData });
  }
}

// ---------------------------------------------------------------------------
// Protocol: csrf + cors
// ---------------------------------------------------------------------------

@route("/guard/csrf")
@use(csrf())
class CsrfRoute extends Methods {
  get(c: ctx): Response {
    return c.res.json({ ok: true, guard: "csrf", method: "GET" });
  }

  post(c: ctx): Response {
    return c.res.json({ ok: true, guard: "csrf", method: "POST" });
  }
}

@route("/guard/cors")
@use(
  cors({
    origin: ["http://allowed.test"],
    allowHeaders: ["x-test"],
    methods: ["GET", "POST"],
    maxAge: 60,
  }),
)
class CorsRoute extends Methods {
  get(c: ctx): Response {
    return c.res.json({ ok: true, guard: "cors" });
  }
}

// ---------------------------------------------------------------------------
// Rate limiting + timeout
// ---------------------------------------------------------------------------

@route("/guard/rate-limit")
@use(rateLimit({ max: 2, windowMs: 1500 }))
class RateLimitRoute extends Methods {
  get(c: ctx): Response {
    return c.res.json({ ok: true, guard: "rateLimit" });
  }
}

@route("/guard/timeout/slow")
@use(timeout(40))
class TimeoutSlowRoute extends Methods {
  async get(): Promise<Response> {
    await Bun.sleep(150);
    return new Response(JSON.stringify({ ok: true, guard: "timeout", slow: true }), {
      status: 200,
      headers: { "content-type": "application/json" },
    });
  }
}

@route("/guard/timeout/ok")
@use(timeout(1000))
class TimeoutFastRoute extends Methods {
  get(c: ctx): Response {
    return c.res.json({ ok: true, guard: "timeout", slow: false });
  }
}

// ---------------------------------------------------------------------------
// Security headers + error handling
// ---------------------------------------------------------------------------

@route("/guard/security")
@use(security())
class SecurityRoute extends Methods {
  get(c: ctx): Response {
    return c.res.json({ ok: true, guard: "security" });
  }
}

@route("/guard/security/custom")
@use(
  security({
    contentSecurityPolicy: "default-src 'none'",
    hsts: "max-age=60",
    xFrameOptions: false,
  }),
)
class SecurityCustomRoute extends Methods {
  get(c: ctx): Response {
    return c.res.json({ ok: true, guard: "security", custom: true });
  }
}

@route("/guard/error-handler/pass")
@use(errorHandler())
class ErrorHandlerPassRoute extends Methods {
  get(c: ctx): Response {
    return c.res.json({ ok: true, guard: "errorHandler" });
  }
}

@route("/guard/error-handler/throw")
@use(errorHandler())
class ErrorHandlerThrowRoute extends Methods {
  get(): Response {
    throw new Error("boom /private/var/secret/path at handler");
  }
}

// ---------------------------------------------------------------------------
// Body parsing: json / keys / contentType / multipart / urlencoded / cookies
// ---------------------------------------------------------------------------

@route("/guard/json")
@use(json(JSON_SCHEMA))
class JsonRoute extends Methods {
  post(c: ctx): Response {
    const raw = (c.req as unknown as { _json?: unknown })._json ?? null;
    return c.res.json({ ok: true, guard: "json", body: c.body ?? null, parsed: raw });
  }
}

@route("/guard/keys")
@use(keys(["name"]))
class KeysRoute extends Methods {
  post(c: ctx): Response {
    return c.res.json({ ok: true, guard: "keys", body: c.body ?? null });
  }
}

@route("/guard/content-type")
@use(contentType(["application/json", "application/vnd.test+json"]))
class ContentTypeRoute extends Methods {
  post(c: ctx): Response {
    return c.res.json({ ok: true, guard: "contentType" });
  }
}

@route("/guard/multipart")
@use(multipart())
class MultipartRoute extends Methods {
  async post(c: ctx): Promise<Response> {
    const form: Record<string, unknown> = {};
    for (const [name, value] of Object.entries(c.form)) {
      if (value instanceof File) {
        form[name] = {
          file: value.name,
          type: value.type,
          size: value.size,
          bytes: Array.from(new Uint8Array(await value.arrayBuffer())),
        };
      } else {
        form[name] = value;
      }
    }
    return c.res.json({ ok: true, guard: "multipart", form });
  }
}

@route("/guard/urlencoded")
@use(urlencoded())
class UrlEncodedRoute extends Methods {
  post(c: ctx): Response {
    return c.res.json({ ok: true, guard: "urlencoded", form: c.form });
  }
}

@route("/guard/cookies")
@use(cookies("session_id"))
class CookiesRoute extends Methods {
  get(c: ctx): Response {
    return c.res.json({ ok: true, guard: "cookies" });
  }
}

@route("/guard/cookies/parse")
class CookieParseRoute extends Methods {
  get(c: ctx): Response {
    const ip = c.req.ip;
    return c.res.json({
      ok: true,
      guard: "cookies",
      parsed: Object.fromEntries(c.req.cookies),
      ip: ip ? { address: ip.address, family: ip.family } : null,
    });
  }
}

// ---------------------------------------------------------------------------
// Validation + sanitize
// ---------------------------------------------------------------------------

@route("/guard/validate-query")
@use(validateQuery(z.object({ q: z.string(), n: z.coerce.number().optional() })))
class ValidateQueryRoute extends Methods {
  get(c: ctx): Response {
    return c.res.json({ ok: true, guard: "validateQuery", query: c.query });
  }
}

@route("/guard/validate-form")
@use(
  urlencoded(),
  validateForm(z.object({ name: z.string().min(2), age: z.coerce.number() })),
)
class ValidateFormRoute extends Methods {
  post(c: ctx): Response {
    return c.res.json({ ok: true, guard: "validateForm", form: c.form });
  }
}

@route("/guard/validate-url")
@use(validateUrl({ maxUrlLength: 200, disallowedKeys: ["bad"] }))
class ValidateUrlRoute extends Methods {
  get(c: ctx): Response {
    return c.res.json({ ok: true, guard: "validateUrl" });
  }
}

@route("/guard/sanitize/query")
@use(validateQuery(z.object({ q: z.string() })), sanitize())
class SanitizeQueryRoute extends Methods {
  get(c: ctx): Response {
    return c.res.json({ ok: true, guard: "sanitize", query: c.query });
  }
}

@route("/guard/sanitize/query-raw")
@use(validateQuery(z.object({ q: z.string() })), sanitize({ query: false }))
class SanitizeQueryRawRoute extends Methods {
  get(c: ctx): Response {
    return c.res.json({ ok: true, guard: "sanitize", query: c.query });
  }
}

@route("/guard/sanitize/form")
@use(urlencoded(), sanitize())
class SanitizeFormRoute extends Methods {
  post(c: ctx): Response {
    return c.res.json({ ok: true, guard: "sanitize", form: c.form });
  }
}

@route("/guard/sanitize/body")
@use(keys(["text"]), sanitize())
class SanitizeBodyRoute extends Methods {
  post(c: ctx): Response {
    return c.res.json({ ok: true, guard: "sanitize", body: c.body });
  }
}

@route("/guard/sanitize/custom")
@use(
  validateQuery(z.object({ q: z.string() })),
  sanitize({ sanitizeString: (value) => `[${value}]` }),
)
class SanitizeCustomRoute extends Methods {
  get(c: ctx): Response {
    return c.res.json({ ok: true, guard: "sanitize", query: c.query });
  }
}

// ---------------------------------------------------------------------------
// Caching + static files
// ---------------------------------------------------------------------------

@route("/guard/cache")
@use(smartCache({ ttlMs: 1500 }))
class CacheRoute extends Methods {
  private hits = 0;

  get(c: ctx): Response {
    this.hits += 1;
    return c.res.json({ ok: true, guard: "smartCache", hits: this.hits });
  }
}

@route("/guard/cache/expiry")
@use(smartCache({ ttlMs: 300 }))
class CacheExpiryRoute extends Methods {
  private hits = 0;

  get(c: ctx): Response {
    this.hits += 1;
    return c.res.json({ ok: true, guard: "smartCache", hits: this.hits });
  }
}

@route("/guard/cache/status")
@use(smartCache({ ttlMs: 1500 }))
class CacheStatusRoute extends Methods {
  private hits = 0;

  get(c: ctx): Response {
    this.hits += 1;
    const code = Number(c.req.query.code ?? 404);
    return c.res.status(code).json({ ok: false, guard: "smartCache", hits: this.hits, code });
  }
}

@route("/guard/static/sibling")
@use(authBearer((_c, token) => token === BEARER_TOKEN))
class StaticSiblingRoute extends Methods {
  get(c: ctx): Response {
    return c.res.json({ ok: true, guard: "staticFiles", sibling: true });
  }
}

// ---------------------------------------------------------------------------
// Logging
// ---------------------------------------------------------------------------

@route("/guard/logger")
@use(logger("p2-fixture"))
class LoggerRoute extends Methods {
  get(c: ctx): Response {
    return c.res.json({ ok: true, guard: "logger" });
  }
}

@route("/guard/logger/fn")
@use(
  loggerFN((ff) =>
    JSON.stringify({
      keys: Object.keys(ff),
      method: ff.method,
      url: ff.url,
      status: ff.res.status,
      timestamp: typeof ff.timestamp,
      hasCtx: Boolean(ff.ctx),
    }),
  ),
)
class LoggerFnRoute extends Methods {
  get(c: ctx): Response {
    return c.res.json({ ok: true, guard: "loggerFN" });
  }
}

@route("/guard/logger/fn/silent")
@use(loggerFN(() => ""))
class LoggerFnSilentRoute extends Methods {
  get(c: ctx): Response {
    return c.res.json({ ok: true, guard: "loggerFN", silent: true });
  }
}

// ---------------------------------------------------------------------------
// Custom guards, decorator scope, ordering, routing semantics
// ---------------------------------------------------------------------------

@route("/guard/custom/accept")
@use(customGuard({ header: "x-custom" }))
class CustomAcceptRoute extends Methods {
  get(c: ctx): Response {
    return c.res.json({ ok: true, guard: "createGuard", accepted: true });
  }
}

@route("/guard/custom/reject")
@use(customGuard({ header: "x-custom" }))
class CustomRejectRoute extends Methods {
  get(c: ctx): Response {
    return c.res.json({ ok: true, guard: "createGuard" });
  }
}

@route("/guard/custom/override")
@use(customGuard({ header: "x-custom" }, { code: 451, message: "Override message" }))
class CustomOverrideRoute extends Methods {
  get(c: ctx): Response {
    return c.res.json({ ok: true, guard: "createGuard", override: true });
  }
}

@route("/guard/use/class")
@use(header("x-class-guard"))
class UseClassRoute extends Methods {
  get(c: ctx): Response {
    return c.res.json({ ok: true, guard: "use", scope: "class", method: "GET" });
  }

  post(c: ctx): Response {
    return c.res.json({ ok: true, guard: "use", scope: "class", method: "POST" });
  }
}

@route("/guard/use/method")
class UseMethodRoute extends Methods {
  @use(header("x-method-guard"))
  get(c: ctx): Response {
    return c.res.json({ ok: true, guard: "use", scope: "method", method: "GET" });
  }

  post(c: ctx): Response {
    return c.res.json({ ok: true, guard: "use", scope: "method", method: "POST" });
  }
}

@route("/guard/order")
class OrderRoute extends Methods {
  get(c: ctx): Response {
    return c.res.json({ ok: true, guard: "use", order: c.data.order ?? [] });
  }
}

@route("/guard/method/get-only")
class MethodMatrixRoute extends Methods {
  get(c: ctx): Response {
    return c.res.json({ ok: true, guard: "Methods", method: "GET" });
  }
}

@route("/guard/param/:id")
class ParamRoute extends Methods {
  get(c: ctx): Response {
    return c.res.json({ ok: true, guard: "Methods", id: c.params.id ?? null });
  }
}

// ---------------------------------------------------------------------------
// deny / ipFilter / header
// ---------------------------------------------------------------------------

@route("/guard/deny/always")
@use(deny({ code: 503, message: "Under maintenance" }))
class DenyAlwaysRoute extends Methods {
  get(c: ctx): Response {
    return c.res.json({ ok: true, guard: "deny" });
  }
}

@route("/guard/deny/when")
@use(
  deny({
    when: (c) => c.req.headers.get("x-maintenance") === "1",
    code: 503,
    message: "Maintenance window",
  }),
)
class DenyWhenRoute extends Methods {
  get(c: ctx): Response {
    return c.res.json({ ok: true, guard: "deny", conditional: true });
  }
}

@route("/guard/ip/allow")
@use(ipFilter({ whitelist: LOOPBACK_ADDRESSES }))
class IpAllowRoute extends Methods {
  get(c: ctx): Response {
    return c.res.json({ ok: true, guard: "ipFilter", allowed: true });
  }
}

@route("/guard/ip/deny")
@use(ipFilter({ blacklist: LOOPBACK_ADDRESSES }))
class IpDenyRoute extends Methods {
  get(c: ctx): Response {
    return c.res.json({ ok: true, guard: "ipFilter", denied: true });
  }
}

@route("/guard/ip/allow-mismatch")
@use(ipFilter({ whitelist: ["10.1.2.3"] }))
class IpAllowMismatchRoute extends Methods {
  get(c: ctx): Response {
    return c.res.json({ ok: true, guard: "ipFilter" });
  }
}

@route("/guard/ip/echo")
class IpEchoRoute extends Methods {
  get(c: ctx): Response {
    const ip = c.req.ip;
    return c.res.json({
      ok: true,
      guard: "ipFilter",
      ip: ip ? { address: ip.address, family: ip.family } : null,
    });
  }
}

@route("/guard/header/required")
@use(header(["x-required"]))
class HeaderRequiredRoute extends Methods {
  get(c: ctx): Response {
    return c.res.json({ ok: true, guard: "header", required: true });
  }
}

@route("/guard/header/rules")
@use(header({ "x-mode": (_c, _name, value) => value === "strict" }))
class HeaderRulesRoute extends Methods {
  get(c: ctx): Response {
    return c.res.json({ ok: true, guard: "header", rules: true });
  }
}

/** Build a fresh P2 fixture app; tests start it with `startServer(apiApp())`. */
export function apiApp(): Rossa {
  const app = new Rossa();

  // Global static mount on a path-segment boundary. `app.use` prepends, so the
  // two order probes below run before this mount; both append a marker only.
  app.use(staticFiles({ prefix: "/assets", root: resolve(import.meta.dir, "../../client") }));
  app.use(orderProbe("first-registered"));
  app.use(orderProbe("second-registered"));

  app.register(
    BearerRoute,
    ApiKeyRoute,
    MultiAuthRoute,
    AuthorizeRoute,
    JwtRoute,
    CsrfRoute,
    CorsRoute,
    RateLimitRoute,
    TimeoutSlowRoute,
    TimeoutFastRoute,
    SecurityRoute,
    SecurityCustomRoute,
    ErrorHandlerPassRoute,
    ErrorHandlerThrowRoute,
    JsonRoute,
    KeysRoute,
    ContentTypeRoute,
    MultipartRoute,
    UrlEncodedRoute,
    CookiesRoute,
    CookieParseRoute,
    ValidateQueryRoute,
    ValidateFormRoute,
    ValidateUrlRoute,
    SanitizeQueryRoute,
    SanitizeQueryRawRoute,
    SanitizeFormRoute,
    SanitizeBodyRoute,
    SanitizeCustomRoute,
    CacheRoute,
    CacheExpiryRoute,
    CacheStatusRoute,
    StaticSiblingRoute,
    LoggerRoute,
    LoggerFnRoute,
    LoggerFnSilentRoute,
    CustomAcceptRoute,
    CustomRejectRoute,
    CustomOverrideRoute,
    UseClassRoute,
    UseMethodRoute,
    OrderRoute,
    MethodMatrixRoute,
    ParamRoute,
    DenyAlwaysRoute,
    DenyWhenRoute,
    IpAllowRoute,
    IpDenyRoute,
    IpAllowMismatchRoute,
    IpEchoRoute,
    HeaderRequiredRoute,
    HeaderRulesRoute,
  );

  return app;
}
