# Changelog

All notable changes to `@xyrah/u` are documented here. The package follows
semantic versioning; while the major version is `0`, minor releases may include
behaviour changes. Patch releases fix defects and tighten documentation.

## 0.0.2 — 2026-12-01

### Added

- Package `README.md` and this changelog.
- `MaybePromise`, `Nullable` and `DeepPartial` types.
- `AsyncFunction` type and `Logger` class export.
- `retry` options `onRetry` and `shouldRetry`.
- `Refl.get.getter` / `Refl.get.setter` and exported decorator types.
- Dedicated tests for the package (`packages/u/test/u.test.ts`, 33 cases).

### Changed

- `encrypt` now derives its key with **PBKDF2-HMAC-SHA-256** (210 000 iterations,
  random 16-byte salt) and returns a versioned payload (`v2:base64(salt ‖ iv ‖
  ciphertext)`). `decrypt` still reads the 0.0.1 format.
- `uuid()` is generated from `crypto.getRandomValues` instead of
  `crypto.randomUUID`, so it works outside secure browser contexts.
- `generateToken` uses rejection sampling, removing modulo bias.
- `adjustDate` clamps month/quarter/year shifts: Jan 31 + 1 month is Feb 28/29,
  never Mar 3.
- `asNumber` now returns the fallback for `null`, `undefined`, empty strings,
  non-numeric strings and non-finite results.
- `asDate` now returns the fallback for `null`, `undefined` and `""`.
- `formatDuration` renders sub-second durations as milliseconds (`"500ms"`).
- `toSha256("")` now returns the SHA-256 of the empty string instead of `""`.
- `getByteRange` understands suffix ranges (`bytes=-500`), clamps the end to the
  file size, and returns the whole file for invalid or unsatisfiable input.
- `parseQueryString` handles full URLs and strips `#fragments`; `buildUrl`
  appends query parameters before the fragment.
- `joinPaths` preserves `https://` and root slashes without duplicate slashes.
- `isJsonContentType` accepts vendor `+json` and `text/json` types.
- `isShallowEqual` compares prototypes and supports `Date`, `RegExp`, `Map` and
  `Set`.
- `isUuid` accepts UUID versions 1–8 and the nil UUID.
- `mergeObject` only merges plain objects; `mergeMap` now deep-merges nested
  plain objects and concatenates arrays.
- `deepMerge` copies source arrays and skips `__proto__`, `prototype` and
  `constructor`.
- `compactObject` accepts `deep = true` for recursive compaction.
- `formatPhone` accepts Philippine local and international formats.
- `truncate` never exceeds the requested maximum length.
- `formatCurrency`, `formatNumber`, `formatPercent` validate inputs instead of
  letting `Intl` throw.
- `formatBytes` clamps the unit index (up to `EB`).
- `toDictionary` / `toGrouped` store `__proto__` as an ordinary own property.
- `Mapped`, `Logger`, and all JSDoc now use the current class/method names.

### Fixed

- `getByPath` no longer throws `TypeError` when a path traverses a primitive;
  it reads own properties only.
- `setByPath` and `deepMerge` are protected against prototype pollution.
- `randomInt` had an always-true branch that made the documented
  `randomInt(max, previous)` form unusable; overloads and validation are now
  explicit.
- `randomFloat` validates finite bounds and handles single-value ranges.
- `formatDuration` / `formatClock` no longer emit `Infinity`/`NaN` output.
- `getNested` / `getPick` use own-property checks.
- `Refl` throws a descriptive error when the metadata polyfill is missing, and
  rejects non-decorator invocation of `decorate` / `decorateArray`.
- `Dated` no longer exposes an empty `random()` method; `format` accepts a locale.
- JSON `ngify` returns `string | undefined` for non-JSON values instead of
  claiming `string`.
- Removed the stray template literal from `src/index.ts`, the unused import in
  `reflect.util.ts`, and the tracked `types/x.d.ts` build artefact.

### Removed

- `.npmignore` (redundant with the `files` allow-list).
- Broken `dirs` / `ts` / `init` scaffold scripts.

### Build / packaging

- Added `build`, `prepublishOnly`, `typecheck`, `test` and `clean` scripts.
- `@xyrah/u/reflect/polyfill` now has real JavaScript and declaration outputs.
- Package metadata now declares `exports`, `default` conditions,
  `./package.json`, `sideEffects` (polyfill only), `engines.node >= 20` and a
  repository directory.
