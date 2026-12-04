# @xyrah/u

Small, dependency-light utilities used across the XYRAH stack.

- Runs in **Node 20+**, **Bun** and modern browsers.
- One runtime dependency: [`reflect-metadata`](https://www.npmjs.com/package/reflect-metadata), imported only by the opt-in polyfill entry.
- Fully typed, ESM-only, no side effects on import (except the explicit polyfill entry).

```sh
bun add @xyrah/u
# or
npm install @xyrah/u
```

```ts
import { Dated, formatBytes, toResult, uuid } from "@xyrah/u";

const id = uuid();
const size = formatBytes(1_048_576); // "1 MB"
const date = Dated.n.adjust({ day: 7 }).format("YYYY-MM-DD");
const [error, user] = await toResult(fetchUser(id));
```

## Entry points

| Import | Purpose |
| --- | --- |
| `@xyrah/u` | Everything except the Reflect metadata polyfill. |
| `@xyrah/u/reflect/polyfill` | Imports `reflect-metadata` and installs `Reflect.getMetadata` / `defineMetadata`. Import this **before** using `Refl`. |
| `@xyrah/u/package.json` | Package metadata for tooling. |

```ts
import "@xyrah/u/reflect/polyfill";
import { Refl } from "@xyrah/u";
```

`@xyrah/u` never patches globals on its own. If `Refl` is used without the
polyfill, it throws a clear error describing the missing import.

## Modules

### Async — `src/async`

| Export | Description |
| --- | --- |
| `createDeferred<T>()` | Promise handle with externally callable `resolve` / `reject`. |
| `toResult(promise)` | Awaits a promise and returns `[error, null]` or `[null, value]`. |
| `retry(fn, options?)` | Retries with fixed delay or exponential backoff. `retries` counts retries, so `retries: 3` makes up to 4 attempts. Supports `onRetry` and `shouldRetry`. |
| `sleep(ms)` | Resolves after `ms` (negative values resolve immediately). |
| `withTimeout(promise, ms, message?)` | Rejects if the promise does not settle in time. The original promise is not cancelled. |

```ts
const [error, data] = await toResult(
  retry(() => fetch(url), { retries: 2, delayMs: 250, backoffFactor: 2 }),
);
```

### Crypto — `src/crypto`

| Export | Description |
| --- | --- |
| `toSha256(value)` | SHA-256 hex digest via Web Crypto. Hashes `""` correctly. |
| `fastHash(value)` | Non-cryptographic 32-bit hash for cache keys. |
| `uuid()` | RFC 4122 v4 UUID from `crypto.getRandomValues` (works outside secure browser contexts). |
| `generateToken(length?)` | Uniformly random alphanumeric token using rejection sampling. |
| `mask(value, visibleEndChars?, maskChar?)` | Masks all but the trailing characters. |
| `toBase64(value)` / `fromBase64(value)` | UTF-8 ↔ Base64. |
| `encrypt(text, passphrase)` / `decrypt(payload, passphrase)` | AES-256-GCM with a PBKDF2-derived key. |

`encrypt` returns `"v2:" + base64(salt ‖ iv ‖ ciphertext)`. The key is derived
with PBKDF2-HMAC-SHA-256 (210 000 iterations) and a fresh 16-byte salt; every
call also gets a fresh 12-byte GCM nonce. `decrypt` returns `null` on a wrong
passphrase or tampered payload and still reads payloads produced by 0.0.1
(SHA-256 passphrase key, no salt).

```ts
const sealed = await encrypt("secret", "correct horse battery staple");
const plain = await decrypt(sealed, "correct horse battery staple"); // "secret"
```

> Symmetric passphrase encryption cannot protect a secret from someone who can
> read both the payload and the passphrase. Prefer platform key stores for long
> lived credentials.

### Date — `src/date`

| Export | Description |
| --- | --- |
| `adjustDate(date, adjustments)` | Immutable relative shifts and month boundaries. Month/year/quarter shifts clamp the day (Jan 31 + 1 month → Feb 28/29). |
| `addDays(date, days)` / `subDays(date, days)` | Immutable day arithmetic. |
| `isExpired(date)` / `isBetween(target, start, end)` | Boundary checks; invalid dates are expired / not between. |
| `diffDate(start, end)` | Absolute duration split into days/hours/minutes/seconds/ms. |
| `dateDiffMs` / `dateDiffDays` / `dateDiffHours` / `dateDiffMinutes` / `dateDiffSeconds` | Raw differences, absolute by default. |
| `randomDate(start, end)` | Random date in an inclusive range. |
| `formatDate(date, pattern?, locale?)` | Token formatting. Returns `""` for invalid dates. |
| `timeAgo(date, locale?)` | Localized relative time via `Intl.RelativeTimeFormat`. |
| `toIsoDateString(date)` | UTC `YYYY-MM-DD`. |
| `Dated` | `Date` subclass with chainable `adjust()` and `format()`. |
| `tokenFns` / `registerToken` / `getFormatter` | Token registry and cached `Intl.DateTimeFormat` helpers. |

Available tokens: `YYYY`, `YY`, `MMMM`, `MMM`, `MM`, `M`, `dddd`, `ddd`, `DD`,
`D`, `HH`, `H`, `hh`, `h`, `mm`, `m`, `ss`, `s`, `SSS`, `A`, `a`, `Q`, `DoY`.

```ts
adjustDate(new Date(2026, 0, 31), { month: 1 });
// Feb 28, 2026 instead of Mar 3

Dated.from("2026-08-22").adjust({ week: 1 }).format("dddd, DD MMMM YYYY");
```

> Token matching is greedy and case-sensitive. Literal text containing a
> single-letter token (for example `a` or `m`) will be substituted. Prefer
> numeric patterns when embedding literal words.

### Formatters — `src/formatters`

| Export | Description |
| --- | --- |
| `formatDuration(ms)` | `"2h 15m 30s"`, `"500ms"`, `"0s"`. |
| `formatClock(ms)` | `"02:15:30"` or `"15:30"`. |
| `formatCurrency(amount, currency?, locale?)` | Defaults to `PHP` / `en-PH`; returns `""` for invalid currency codes. |
| `formatNumber(value, decimals?, locale?)` | Thousands separators with fixed precision. |
| `formatBytes(bytes, decimals?)` | Binary units through `EB`. |
| `formatCompactNumber(value, locale?)` | `"1.5M"`. |
| `formatPercent(ratio, decimals?, locale?)` | Ratio input (`0.85` → `"85%"`). |
| `capitalize`, `toTitleCase`, `truncate` | Text helpers. |
| `formatPhone(value, countryCode?)` | PH local and international numbers. |

### Guards — `src/guards`

- **`is.*`**: `isArray`, `isPlainObject`, `isRecord`, `isIterable`, `isMap`,
  `isSet`, `isDate`, `isPromise`, `isNullish`, `isNotEmpty`-style string checks,
  numeric bounds, module/browser detection, `isClass`, `isSubclassOf`, and more.
  `isObject` is broad (arrays and class instances pass); `isPlainObject` is
  strict.
- **`has.*`**: `hasKey`, `hasPath`, `hasValue`, `hasItem`, `hasAll`, `hasAny`,
  `hasDuplicates`.
- **`ensure.*`**: assertion helpers (`ensureDefined`, `ensureNonEmpty`,
  `ensureArray`, `ensureJson`, `ensureRange`, `ensureKey`) with TypeScript
  `asserts` narrowing where possible.
- **`match`**: `isOneOf`, `isShallowEqual` (prototype-aware, with `Date`,
  `RegExp`, `Map` and `Set` support).
- **`validate`**: `isEmail`, `isUrl`, `isUuid` (v1–v8 and nil), `isJson`.

### HTTP — `src/http`

| Export | Description |
| --- | --- |
| `parseHeaders(headers)` | Normalizes `Headers` or Node header objects to lowercase keys. |
| `isJsonContentType(value)` | Matches `application/json`, vendor `+json` and `text/json`. |
| `buildQueryString(params)` | Omits nullish/empty values; arrays repeat keys. |
| `parseQueryString(value)` | Accepts query strings, `?query` and full URLs (fragment-aware). |
| `buildUrl(base, params?)` | Appends query parameters before any `#fragment`. |
| `joinPaths(...parts)` | Joins path segments without duplicate slashes; keeps `https://`. |
| `isAbsoluteUrl(value)` | True for `http(s)://` URLs with a host. |

### Logging — `src/log`

```ts
import { log } from "@xyrah/u";

log.i = "info";                    // console.info
log.w = "careful";                 // console.warn
log.e = new Error("boom");         // console.error
log.f = "plain";                    // console.log with caller name
log.d = "value";                    // console.log with timestamp
log.d;                              // timestamp only

const logger = log.logger("auth");  // caller-prefixed Logger
logger.info("signed in");
logger.warn("slow request");
```

Assignment setters (`log.i = …`) are kept for backwards compatibility. They log
the whole array of values as separate arguments. `Logger` is exported for
typing.

### Math — `src/math`

| Export | Description |
| --- | --- |
| `clamp(value, min, max)` | Inclusive clamp. |
| `roundTo(value, decimals?)` | Floating-point-safe rounding. |
| `inRange(value, min, max)` | Inclusive range check. |
| `lerp(start, end, t)` | Interpolation with `t` clamped to 0–1. |
| `toPercentage` / `fromPercentage` | Percentage conversions. |
| `numSequence(length)` | `[0, 1, …, length - 1]`. |
| `chance(percent)` | Random boolean with clamped probability. |
| `randomInt(max)` / `randomInt(min, max[, previous])` | Inclusive random integer; optionally excludes `previous`. |
| `randomFloat(max)` / `randomFloat(min, max[, previous])` | Random float; optionally excludes `previous`. |

The random helpers use `Math.random` and are **not** cryptographically secure.
Use `generateToken` or `uuid` for secrets.

### Objects — `src/objects`

| Export | Description |
| --- | --- |
| `deepClone(value)` | `structuredClone` with a documented JSON fallback. |
| `ngify(value)` / `sparse(json)` | `JSON.stringify` alias and non-throwing parse. |
| `Mapped` | `Map` subclass with deep merge, `assign`, `init`, `filter`, `mapValues`, `toObject`, `toJson`, `fromGroup`. |
| `keyInMap` / `keyInMapArray` | Get-or-create nested `Mapped` / array values. |
| `getByPath` / `setByPath` | Safe dot-path access. Unsafe keys are blocked; reads use own properties. |

### Transformers — `src/transformers`

- **Arrays**: `chunk`, `shuffle`, `flatten`.
- **Coercion (`as.*`)**: `asArray`, `asNumber`, `asBool`, `asString`,
  `asTrimmedString`, `asLowerCase`, `asInt`, `asFloat`, `asBoundedNumber`,
  `asDate`, `asObject`, `asSet`, `asJson`. `asNumber`/`asDate` treat nullish and
  empty input as missing and return the fallback.
- **Binary/encoding**: `buffed`, `buffedArrayBuffer`, `buffer` (Base64 decode),
  `strDecode`.
- **Lookup**: `getNested`, `getOrThrow`, `getUnique`, `getFirst`, `getLast`,
  `getRandom`, `getPick`, `getOmit`, `getByteRange`.
- **Objects**: `compactObject` (shallow, or `deep = true`), `deepMerge`
  (prototype-pollution safe, copies arrays).
- **Strings**: `interpolate`, `unescapeHtml`, `camel`, `reCamel`, `strip`,
  `stripOnce`, `randomAZ`, `makeID`.
- **Conversions (`to.*`)**: `toSlug`, `toSnakeCase`, `toCamelCase`,
  `toDictionary`, `toGrouped`, `toMap`, `toSearchParams`. Dictionary/grouping
  helpers store `__proto__` as an ordinary own key.

### Reflect — `src/reflect`

`Refl` stores kind-scoped metadata arrays using `reflect-metadata`.

```ts
import "@xyrah/u/reflect/polyfill";
import { Refl } from "@xyrah/u";

const audited = Refl.decorate("audit", ["method"], () => true);

class Service {
  // @audited
  save() {}
}

Refl.get.method("audit", Service); // [true]
```

- `decorate(key, kinds, factory)` / `decorateArray(key, kinds, values)` support
  class, method, getter, setter, field and accessor decorators.
- `decorateClass` adds a class-only type check.
- `get.class` / `get.method` / `get.getter` / `get.setter` read metadata.
- Field/accessor metadata is attached to instances during initialization, so it
  is not readable from the constructor with `Refl.get`.

### Types — `src/types`

`Class`, `MaybePromise` (and the deprecated `maybePromise` alias), `Partially`,
`StaticOnly`, `PropertyOnly`, `Nullable`, `DeepPartial`.

## Requirements

- Node.js **20+**, Bun, or a modern browser.
- Globals used: `crypto.subtle`, `crypto.getRandomValues`, `TextEncoder`,
  `TextDecoder`, `btoa`/`atob`, `URL`, `URLSearchParams`, `structuredClone`
  (with a fallback), `Intl` and `Reflect` metadata (polyfill only when `Refl` is
  used).

## Development

```sh
cd packages/u
bun install
bun run typecheck
bun test
bun run build      # emits dist/ (JS + bundled d.ts) from src/
```

The build uses [`@xyrah/oven`](../oven): `Oven` bundles `index.ts` and
`reflect/polyfill.ts` as independent ESM entry points, `Roll` writes the
bundled declarations. `bun run build` is also the `prepublishOnly` hook.

Before publishing:

```sh
bun run build
npm pack --dry-run   # inspect the tarball (dist, README, LICENSE, package.json)
npm publish
```

## Versioning and changes

See [CHANGELOG.md](./CHANGELOG.md). This release is **0.0.2** (patch). Behaviour
changes are listed there, including PBKDF2 encryption, month clamping and the
stricter nullish handling in `asNumber`/`asDate`.

## License

MIT
