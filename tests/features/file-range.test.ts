/**
 * `res.file()` transport and byte-range behaviour — verified against
 * rossa@0.1.6 (installed dist; Bun 1.4.5).
 *
 * What this suite pins (all observed at runtime, not inferred from the d.ts):
 *
 * - BunFile detection is structural (`"slice" in file && "type" in file`), so a
 *   real `Bun.file()` takes the range-capable path and a `Uint8Array` takes the
 *   range-less path unless `meta.ranges === true` opts it into ranges.
 * - A BunFile answers `Accept-Ranges: bytes`; a `Uint8Array` answers
 *   `Accept-Ranges: none` and ignores `Range` unless `meta.ranges === true`.
 * - Without `Range`, status is whatever `res.status()` last set (default 200),
 *   `Content-Length` is the framework's size value, and the body is handed to
 *   Bun as-is (a file handle), so Bun streams it. When an encoding is
 *   configured (the app default is `br`) the full response carries
 *   `Vary: Accept-Encoding` even when negotiation chose identity; without
 *   `accept-encoding` no `Content-Encoding` is sent.
 * - With `Range`, the status is always `206`, `Content-Range` is
 *   `bytes <start>-<end>/<size>`, `Content-Length` is the slice length, and
 *   `Content-Encoding` is always removed because the slice is identity bytes.
 *   `res.status()` is ignored on the range path.
 * - Range parsing accepts a token unit (case-insensitive `bytes`) followed by
 *   `=` and a comma-separated list. The first satisfiable entry is served as a
 *   normal `206` (no `multipart/byteranges`); `416` is reserved for a list with
 *   no satisfiable entry. Whitespace inside a spec is invalid.
 * - The `416` is built from the prepared representation headers, so
 *   `Content-Type` and `Accept-Ranges` survive (as do user headers); the body
 *   is empty.
 * - Missing BunFile → `404` with the framework JSON error envelope
 *   `{"success":false,"error":"File Not Found"}`.
 * - `encode()` buffers and compresses the whole file on the full-body path; a
 *   ranged response stays identity-encoded. There is no `ZlibError` round-trip.
 * - `meta.etag`/`meta.lastModified` emit validators and enable conditional GET
 *   (`If-None-Match`, `If-Modified-Since`) plus `If-Range`; without them no
 *   validators are emitted (source-compatible default).
 *
 * Every `// NOTE:` below marks a place where the framework's actual behaviour
 * is either surprising, inconsistent with sibling paths, or non-compliant; the
 * matching ledger records live in `.ai/frameworks/rossa-bug.md` (B1–B8),
 * `.ai/frameworks/rossa-feature.md` (F1–F7) and
 * `.ai/reports/REPORT-FILE-TRANSPORT-016.md`.
 *
 * Fixtures live in `tests/.tmp/file-transport-b/` (git-ignored) and are the only
 * directory this file deletes.
 */

import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { rm } from "node:fs/promises";
import { brotliDecompressSync, gunzipSync } from "node:zlib";
import { Methods, Rossa, ctx, route, type ContentEncodingType } from "rossa";
import { startServer, type TestServer } from "../helpers/server";

// ---------------------------------------------------------------------------
// Fixtures
// ---------------------------------------------------------------------------

const DIR = "tests/.tmp/file-transport-b";
const DIRECT_ORIGIN = "http://direct.local";

const SOURCE_SIZE = 1000;
/** 1000 bytes with every offset's value derived from its index, so slices are checkable. */
const SOURCE = new Uint8Array(SOURCE_SIZE);
for (let i = 0; i < SOURCE_SIZE; i += 1) SOURCE[i] = i % 256;

/** 16 bytes used for the `Uint8Array` (non-BunFile) path. */
const BYTES16 = new Uint8Array(16);
for (let i = 0; i < BYTES16.length; i += 1) BYTES16[i] = i;

const TEXT_FILE = new TextEncoder().encode("hello world\n");

const MEDIA_SIZE = 70_000;
/** Synthetic magic bytes + zero filler; only the extension drives `BunFile.type`. */
const MEDIA: Record<string, number[]> = {
  "clip.mp4": [0x00, 0x00, 0x00, 0x18, 0x66, 0x74, 0x79, 0x70, 0x6d, 0x70, 0x34, 0x32],
  "clip.mp3": [0x49, 0x44, 0x33, 0x04, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00],
  "clip.webm": [0x1a, 0x45, 0xdf, 0xa3],
  "mystery.qqq": [0xde, 0xad, 0xbe, 0xef],
};

const FIXTURES = new Set([
  "source.bin",
  "empty.bin",
  "sample.txt",
  ...Object.keys(MEDIA),
]);

function fixturePath(name: string | null): string {
  return `${DIR}/${name && FIXTURES.has(name) ? name : "source.bin"}`;
}

async function writeFixtures(): Promise<void> {
  await Bun.write(`${DIR}/source.bin`, SOURCE);
  await Bun.write(`${DIR}/empty.bin`, new Uint8Array(0));
  await Bun.write(`${DIR}/sample.txt`, TEXT_FILE);
  for (const [name, magic] of Object.entries(MEDIA)) {
    const bytes = new Uint8Array(MEDIA_SIZE);
    bytes.set(magic, 0);
    await Bun.write(`${DIR}/${name}`, bytes);
  }
}

// ---------------------------------------------------------------------------
// Fixture app
// ---------------------------------------------------------------------------

@route("/file")
class FileRoute extends Methods {
  get(c: ctx): Response {
    return c.res.file(Bun.file(fixturePath(c.req.url.searchParams.get("name"))));
  }

  // Rossa has no HEAD→GET fallback: a controller must declare `head` itself.
  head(c: ctx): Response {
    return c.res.file(Bun.file(fixturePath(c.req.url.searchParams.get("name"))));
  }
}

@route("/get-only")
class GetOnlyRoute extends Methods {
  get(_c: ctx): Response {
    return _c.res.file(Bun.file(`${DIR}/source.bin`));
  }
}

@route("/bytes")
class BytesRoute extends Methods {
  get(c: ctx): Response {
    const params = c.req.url.searchParams;
    const meta = params.get("meta");
    const size = Number(params.get("size") ?? String(BYTES16.byteLength));
    const type = params.get("type") ?? "application/x-test";
    return c.res.file(
      BYTES16,
      meta === "1"
        ? { size, type, ranges: params.get("ranges") === "1" }
        : undefined,
    );
  }
}

@route("/validated")
class ValidatedRoute extends Methods {
  get(c: ctx): Response {
    return c.res.file(Bun.file(`${DIR}/source.bin`), {
      etag: 'W/"source-v1"',
      lastModified: Date.UTC(2023, 10, 14, 22, 13, 20),
    });
  }
}

@route("/missing")
class MissingRoute extends Methods {
  get(c: ctx): Response {
    return c.res.file(Bun.file(`${DIR}/does-not-exist.bin`));
  }
}

@route("/status")
class StatusRoute extends Methods {
  get(c: ctx): Response {
    const code = Number(c.req.url.searchParams.get("code") ?? "203");
    return c.res.status(code).file(Bun.file(`${DIR}/source.bin`));
  }
}

@route("/encoded")
class EncodedRoute extends Methods {
  get(c: ctx): Response {
    const encoding = (c.req.url.searchParams.get("enc") ?? "gzip") as ContentEncodingType;
    return c.res.encode(encoding).file(Bun.file(`${DIR}/source.bin`));
  }
}

@route("/extra")
class ExtraHeadersRoute extends Methods {
  get(c: ctx): Response {
    const params = c.req.url.searchParams;
    const extra: Record<string, string> = {
      "Cache-Control": "public, max-age=60",
      "Content-Disposition": 'attachment; filename="dl.bin"',
      "X-Extra": "1",
    };
    if (params.get("cl") === "1") extra["Content-Length"] = "7";
    if (params.get("accept-ranges") !== null) {
      extra["Accept-Ranges"] = String(params.get("accept-ranges"));
    }
    return c.res.file(Bun.file(`${DIR}/source.bin`), undefined, extra);
  }
}

@route("/chained")
class ChainedRoute extends Methods {
  get(c: ctx): Response {
    return c.res
      .header({ "X-Chain": "yes", "Cache-Control": "no-store" })
      .file(Bun.file(`${DIR}/source.bin`));
  }
}

@route("/content-type-override")
class ContentTypeOverrideRoute extends Methods {
  get(c: ctx): Response {
    return c.res
      .header({ "Content-Type": "application/x-override" })
      .file(Bun.file(`${DIR}/source.bin`));
  }
}

@route("/meta-ignored")
class MetaIgnoredRoute extends Methods {
  get(c: ctx): Response {
    return c.res.file(Bun.file(`${DIR}/source.bin`), {
      size: 1,
      type: "application/x-meta-should-be-ignored",
    });
  }
}

// ---------------------------------------------------------------------------
// Harness
// ---------------------------------------------------------------------------

let app: Rossa;
let server: TestServer;

beforeAll(async () => {
  await writeFixtures();
  app = new Rossa({ clientPath: "./client", dirPath: "./src" });
  app.register(
    FileRoute,
    GetOnlyRoute,
    BytesRoute,
    MissingRoute,
    StatusRoute,
    EncodedRoute,
    ExtraHeadersRoute,
    ChainedRoute,
    ContentTypeOverrideRoute,
    MetaIgnoredRoute,
    ValidatedRoute,
  );
  server = await startServer(app);
});

afterAll(async () => {
  if (server) await server.close();
  // Deliberately narrow: only this suite's own fixture directory.
  if (DIR === "tests/.tmp/file-transport-b") {
    await rm(DIR, { recursive: true, force: true });
  }
});

/** Framework-level response (no Bun HTTP server in the loop). */
function direct(path: string, init?: RequestInit): Promise<Response> {
  return app.test(new Request(DIRECT_ORIGIN + path, init));
}

/**
 * Wire-level request. `accept-encoding: identity` by default so Bun's transport
 * does not re-compress (the app's default `Encoding` is `"br"`, negotiated from
 * `Accept-Encoding`) and `Content-Length`/body assertions stay literal.
 */
function wire(path: string, init: RequestInit = {}): Promise<Response> {
  const headers = new Headers(init.headers);
  if (!headers.has("accept-encoding")) headers.set("accept-encoding", "identity");
  return fetch(server.url + path, { ...init, headers });
}

function headersOf(res: Response): Record<string, string> {
  const out: Record<string, string> = {};
  res.headers.forEach((value, key) => {
    out[key] = value;
  });
  return out;
}

async function bodyOf(res: Response): Promise<Uint8Array> {
  return new Uint8Array(await res.arrayBuffer());
}

function expectBytes(actual: Uint8Array, expected: Uint8Array): void {
  expect(actual.byteLength).toBe(expected.byteLength);
  const got = Buffer.from(actual);
  const want = Buffer.from(expected);
  if (!got.equals(want)) {
    let at = 0;
    while (at < got.length && got[at] === want[at]) at += 1;
    throw new Error(
      `byte mismatch at index ${at}: got ${got[at]}, expected ${want[at]} ` +
        `(length ${got.length}/${want.length})`,
    );
  }
}

function sourceSlice(start: number, end: number): Uint8Array {
  return SOURCE.slice(start, end + 1);
}

// ---------------------------------------------------------------------------
// 1. Single-range matrix on a 1000-byte BunFile
// ---------------------------------------------------------------------------

type RangeCase = { spec: string; start: number; end: number };

const VALID_RANGES: RangeCase[] = [
  { spec: "bytes=0-0", start: 0, end: 0 },
  { spec: "bytes=0-999", start: 0, end: 999 },
  // End past EOF is clamped to size-1 (RFC 9110 allows this for a single range).
  { spec: "bytes=0-100000", start: 0, end: 999 },
  { spec: "bytes=500-", start: 500, end: 999 },
  { spec: "bytes=999-999", start: 999, end: 999 },
  { spec: "bytes=-1", start: 999, end: 999 },
  { spec: "bytes=-1000", start: 0, end: 999 },
  // Suffix longer than the file: whole file, still as 206.
  { spec: "bytes=-1001", start: 0, end: 999 },
  // The framework trims before matching; Bun's Headers already trims the value.
  { spec: "  bytes=0-5  ", start: 0, end: 5 },
];

describe("single-range matrix (BunFile)", () => {
  for (const { spec, start, end } of VALID_RANGES) {
    test(`Range: ${JSON.stringify(spec)} → 206 ${start}-${end}/${SOURCE_SIZE}`, async () => {
      const res = await direct("/file", { headers: { range: spec } });
      const body = await bodyOf(res);

      expect(res.status).toBe(206);
      expect(headersOf(res)).toEqual({
        "accept-ranges": "bytes",
        "content-length": String(end - start + 1),
        "content-range": `bytes ${start}-${end}/${SOURCE_SIZE}`,
        "content-type": "application/octet-stream",
      });
      expectBytes(body, sourceSlice(start, end));
    });
  }

  test("no Range → 200, Content-Length is the whole file, Accept-Ranges: bytes", async () => {
    const res = await direct("/file");
    expect(res.status).toBe(200);
    // NOTE: B6 — the app's default `Encoding` ("br") makes the framework add
    // `Vary: Accept-Encoding` to full-body responses even though this request
    // negotiated identity (no `accept-encoding` header), so shared caches key
    // correctly on the negotiation.
    expect(headersOf(res)).toEqual({
      "accept-ranges": "bytes",
      "content-length": String(SOURCE_SIZE),
      "content-type": "application/octet-stream",
      "vary": "Accept-Encoding",
    });
    expectBytes(await bodyOf(res), SOURCE);
  });

  test("a full-file range (bytes=0-999) is 206, not 200", async () => {
    const res = await direct("/file", { headers: { range: "bytes=0-999" } });
    expect(res.status).toBe(206);
    expect(res.headers.get("content-range")).toBe("bytes 0-999/1000");
  });

  // NOTE: Bun's Headers normalizes an empty/blank header value, so the
  // framework's `if (!range)` branch sees "" and serves the full file (200).
  test("an empty Range header value is treated as no range → 200", async () => {
    const res = await direct("/file", { headers: { range: "" } });
    expect(res.status).toBe(200);
    expect(res.headers.get("content-range")).toBeNull();
    expectBytes(await bodyOf(res), SOURCE);
  });

  test("a whitespace-only Range header value is treated as no range → 200", async () => {
    const res = await direct("/file", { headers: { range: "   " } });
    expect(res.status).toBe(200);
    expect(res.headers.get("content-range")).toBeNull();
    expectBytes(await bodyOf(res), SOURCE);
  });

  test("empty file, no Range → 200 with Content-Length: 0", async () => {
    const res = await direct("/file?name=empty.bin");
    expect(res.status).toBe(200);
    expect(headersOf(res)).toEqual({
      "accept-ranges": "bytes",
      "content-length": "0",
      "content-type": "application/octet-stream",
      "vary": "Accept-Encoding",
    });
    expect((await bodyOf(res)).byteLength).toBe(0);
  });
});

const INVALID_RANGES = [
  ["bytes=5-2", "start > end"],
  ["bytes=1000-", "open range starting at EOF"],
  ["bytes=-0", "suffix of zero"],
  ["bytes=abc", "non-numeric"],
  ["items=0-5", "non-bytes unit"],
  ["bytes=-", "both bounds empty"],
  ["bytes=0 - 5", "whitespace inside the range"],
  ["bytes=-99999999999999999999", "suffix beyond a safe integer"],
] as const;

describe("invalid ranges → 416", () => {
  for (const [spec, why] of INVALID_RANGES) {
    test(`Range: ${JSON.stringify(spec)} (${why}) → 416 bytes */${SOURCE_SIZE}`, async () => {
      const res = await direct("/file", { headers: { range: spec } });
      expect(res.status).toBe(416);
      // NOTE: B2 fixed — the 416 copies the prepared representation headers,
      // so `Content-Type` and `Accept-Ranges` survive the error branch.
      expect(headersOf(res)).toEqual({
        "accept-ranges": "bytes",
        "content-range": `bytes */${SOURCE_SIZE}`,
        "content-type": "application/octet-stream",
      });
      expect((await bodyOf(res)).byteLength).toBe(0);
    });
  }

  test("any range on a zero-byte file → 416 bytes */0", async () => {
    for (const spec of ["bytes=0-0", "bytes=0-5", "bytes=-1", "bytes=0-"]) {
      const res = await direct("/file?name=empty.bin", { headers: { range: spec } });
      expect(res.status).toBe(416);
      expect(headersOf(res)).toEqual({
        "accept-ranges": "bytes",
        "content-range": "bytes */0",
        "content-type": "application/octet-stream",
      });
      expect((await bodyOf(res)).byteLength).toBe(0);
    }
  });

  test("416 keeps user headers and the prepared representation headers", async () => {
    const res = await direct("/chained", { headers: { range: "bytes=5-2" } });
    expect(res.status).toBe(416);
    expect(headersOf(res)).toEqual({
      "accept-ranges": "bytes",
      "cache-control": "no-store",
      "content-range": `bytes */${SOURCE_SIZE}`,
      "content-type": "application/octet-stream",
      "x-chain": "yes",
    });
  });
});

describe("range-unit casing and multi-range (B3/B4/F3)", () => {
  test('Range: "Bytes=0-0" is accepted — the unit is case-insensitive', async () => {
    const res = await direct("/file", { headers: { range: "Bytes=0-0" } });
    expect(res.status).toBe(206);
    expect(res.headers.get("content-range")).toBe("bytes 0-0/1000");
    expect(res.headers.get("content-length")).toBe("1");
    expectBytes(await bodyOf(res), sourceSlice(0, 0));
  });

  test("a multi-range serves its first satisfiable entry as a normal 206", async () => {
    const res = await direct("/file", { headers: { range: "bytes=0-1,5-6" } });
    expect(res.status).toBe(206);
    expect(res.headers.get("content-range")).toBe("bytes 0-1/1000");
    expect(res.headers.get("content-length")).toBe("2");
    // NOTE: F3 shipped as the documented single-range policy — no
    // `multipart/byteranges`, so the first satisfiable entry wins.
    expect(res.headers.get("content-type")).toBe("application/octet-stream");
    expectBytes(await bodyOf(res), sourceSlice(0, 1));
  });

  test("an unsatisfiable first entry falls through to the next satisfiable one", async () => {
    const res = await direct("/file", { headers: { range: "bytes=5-2,7-9" } });
    expect(res.status).toBe(206);
    expect(res.headers.get("content-range")).toBe("bytes 7-9/1000");
    expectBytes(await bodyOf(res), sourceSlice(7, 9));
  });

  test("a multi-range with no satisfiable entry is still 416", async () => {
    const res = await direct("/file", { headers: { range: "bytes=5-2,1000-1001" } });
    expect(res.status).toBe(416);
    expect(res.headers.get("content-range")).toBe("bytes */1000");
    expect((await bodyOf(res)).byteLength).toBe(0);
  });
});

// ---------------------------------------------------------------------------
// 2. No-Range response headers and MIME detection
// ---------------------------------------------------------------------------

describe("no-Range response metadata (BunFile)", () => {
  const MIME_CASES: Array<[string, string]> = [
    ["clip.mp4", "video/mp4"],
    ["clip.mp3", "audio/mpeg"],
    ["clip.webm", "video/webm"],
    // Bun's MIME database has no entry for `.qqq`.
    ["mystery.qqq", "application/octet-stream"],
  ];

  for (const [name, expectedType] of MIME_CASES) {
    test(`${name} → Content-Type ${expectedType} (from Bun's MIME db)`, async () => {
      const res = await direct(`/file?name=${name}`);
      const body = await bodyOf(res);

      expect(res.status).toBe(200);
      expect(res.headers.get("content-type")).toBe(expectedType);
      // Same value Bun reports for the handle itself.
      expect(res.headers.get("content-type")).toBe(Bun.file(`${DIR}/${name}`).type);
      expect(res.headers.get("accept-ranges")).toBe("bytes");
      expect(res.headers.get("content-length")).toBe(String(MEDIA_SIZE));
      expect(body.byteLength).toBe(MEDIA_SIZE);
      expectBytes(body.slice(0, MEDIA[name]!.length), new Uint8Array(MEDIA[name]!));
    });
  }

  // Bun's MIME db already carries a charset for `.txt`; the framework forwards
  // `BunFile.type` verbatim and adds nothing of its own.
  test(".txt carries exactly Bun's MIME type (charset comes from Bun)", async () => {
    const res = await direct("/file?name=sample.txt");
    expect(res.headers.get("content-type")).toBe("text/plain;charset=utf-8");
    expect(res.headers.get("content-type")).toBe(Bun.file(`${DIR}/sample.txt`).type);
    expectBytes(await bodyOf(res), TEXT_FILE);
  });

  // NOTE: `meta` is ignored for a BunFile (only the Uint8Array path reads it).
  test("meta.type does not override a BunFile's detected type", async () => {
    const res = await direct("/meta-ignored");
    expect(res.headers.get("content-type")).toBe("application/octet-stream");
    expect(res.headers.get("content-length")).toBe(String(SOURCE_SIZE));
  });

  test("a user Content-Type set via header() wins over the detected type", async () => {
    const res = await direct("/content-type-override");
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("application/x-override");
    expectBytes(await bodyOf(res), SOURCE);
  });
});

// ---------------------------------------------------------------------------
// 3. Uint8Array path
// ---------------------------------------------------------------------------

describe("Uint8Array (non-BunFile) path", () => {
  test("Range is silently ignored and Accept-Ranges is none", async () => {
    for (const path of ["/bytes", "/bytes?meta=1"]) {
      const res = await direct(path, { headers: { range: "bytes=0-3" } });
      expect(res.status).toBe(200);
      expect(res.headers.get("accept-ranges")).toBe("none");
      expect(res.headers.get("content-range")).toBeNull();
      expectBytes(await bodyOf(res), BYTES16);
    }
  });

  test("meta supplies type and Content-Length", async () => {
    const res = await direct("/bytes?meta=1");
    expect(res.status).toBe(200);
    expect(headersOf(res)).toEqual({
      "accept-ranges": "none",
      "content-length": "16",
      "content-type": "application/x-test",
      "vary": "Accept-Encoding",
    });
    expectBytes(await bodyOf(res), BYTES16);
  });

  // NOTE: B5 fixed — the framework now defaults `Content-Length` to the real
  // buffer length instead of 0, so direct/`app.test` callers no longer see a
  // header that disagrees with the body.
  test("without meta, Content-Length is the real buffer length", async () => {
    const res = await direct("/bytes");
    expect(res.status).toBe(200);
    expect(headersOf(res)).toEqual({
      "accept-ranges": "none",
      "content-length": "16",
      "content-type": "application/octet-stream",
      "vary": "Accept-Encoding",
    });
    expectBytes(await bodyOf(res), BYTES16);
  });

  // NOTE: B5 fixed — `meta.size` is honoured only when it is a non-negative
  // safe integer equal to `bytes.length`; any other value falls back to the
  // real length instead of being emitted verbatim (a negative header was
  // never legal).
  test("a supplied meta.size is ignored unless it equals the buffer length", async () => {
    for (const size of ["999", "4", "0", "-5", "15", "17"]) {
      const res = await direct(`/bytes?meta=1&size=${size}`);
      expect(res.status).toBe(200);
      expect(res.headers.get("content-length")).toBe("16");
      expectBytes(await bodyOf(res), BYTES16);
    }

    const matching = await direct("/bytes?meta=1&size=16");
    expect(matching.headers.get("content-length")).toBe("16");
    expectBytes(await bodyOf(matching), BYTES16);
  });

  test("on the wire the real body length is served for every meta.size", async () => {
    for (const query of ["", "?meta=1&size=999", "?meta=1&size=0"]) {
      const res = await wire(`/bytes${query}`);
      expect(res.status).toBe(200);
      expect(res.headers.get("content-length")).toBe("16");
      expect(res.headers.get("accept-ranges")).toBe("none");
      expectBytes(await bodyOf(res), BYTES16);
    }
  });

  // F4 — `meta.ranges: true` opts a raw buffer into the single-range matrix,
  // matching the BunFile behaviour byte-for-byte (including the 416 shape).
  test("meta.ranges enables the single-range matrix for a Uint8Array", async () => {
    const open = await direct("/bytes?meta=1&ranges=1", { headers: { range: "bytes=0-3" } });
    expect(open.status).toBe(206);
    expect(open.headers.get("accept-ranges")).toBe("bytes");
    expect(open.headers.get("content-range")).toBe("bytes 0-3/16");
    expect(open.headers.get("content-length")).toBe("4");
    expectBytes(await bodyOf(open), BYTES16.slice(0, 4));

    const suffix = await direct("/bytes?meta=1&ranges=1", { headers: { range: "bytes=-4" } });
    expect(suffix.status).toBe(206);
    expect(suffix.headers.get("content-range")).toBe("bytes 12-15/16");
    expectBytes(await bodyOf(suffix), BYTES16.slice(12));

    const clamped = await direct("/bytes?meta=1&ranges=1", { headers: { range: "bytes=0-99" } });
    expect(clamped.status).toBe(206);
    expect(clamped.headers.get("content-range")).toBe("bytes 0-15/16");
    expectBytes(await bodyOf(clamped), BYTES16);

    const invalid = await direct("/bytes?meta=1&ranges=1", { headers: { range: "bytes=5-2" } });
    expect(invalid.status).toBe(416);
    expect(invalid.headers.get("content-range")).toBe("bytes */16");
    expect(invalid.headers.get("content-type")).toBe("application/x-test");
    expect(invalid.headers.get("accept-ranges")).toBe("bytes");
    expect((await bodyOf(invalid)).byteLength).toBe(0);

    const multi = await direct("/bytes?meta=1&ranges=1", {
      headers: { range: "bytes=0-1,5-6" },
    });
    expect(multi.status).toBe(206);
    expect(multi.headers.get("content-range")).toBe("bytes 0-1/16");
    expectBytes(await bodyOf(multi), BYTES16.slice(0, 2));
  });

  test("meta.ranges still validates meta.size against the buffer", async () => {
    const res = await direct("/bytes?meta=1&ranges=1&size=999", {
      headers: { range: "bytes=0-3" },
    });
    expect(res.status).toBe(206);
    expect(res.headers.get("content-range")).toBe("bytes 0-3/16");
    expectBytes(await bodyOf(res), BYTES16.slice(0, 4));
  });
});

// ---------------------------------------------------------------------------
// 4. Missing file
// ---------------------------------------------------------------------------

describe("missing BunFile", () => {
  // NOTE: F5 shipped — the 404 now uses the framework JSON error envelope
  // (`{"success":false,"error":"File Not Found"}`) instead of a text/plain body.
  test("404 with the JSON error envelope and no Accept-Ranges", async () => {
    const res = await direct("/missing");
    expect(res.status).toBe(404);
    expect(headersOf(res)).toEqual({
      "content-length": "42",
      "content-type": "application/json; charset=utf-8",
    });
    expect(await res.text()).toBe('{"success":false,"error":"File Not Found"}');
  });

  test("the same 404 over the wire", async () => {
    const res = await wire("/missing");
    expect(res.status).toBe(404);
    expect(res.headers.get("content-type")).toBe("application/json; charset=utf-8");
    expect(res.headers.get("accept-ranges")).toBeNull();
    expect(await res.text()).toBe('{"success":false,"error":"File Not Found"}');
  });
});

// ---------------------------------------------------------------------------
// 5. Status chaining
// ---------------------------------------------------------------------------

describe("res.status() chaining", () => {
  test("a custom status is honoured when there is no Range", async () => {
    const res = await direct("/status?code=203");
    expect(res.status).toBe(203);
    expect(headersOf(res)).toEqual({
      "accept-ranges": "bytes",
      "content-length": String(SOURCE_SIZE),
      "content-type": "application/octet-stream",
      "vary": "Accept-Encoding",
    });
    expectBytes(await bodyOf(res), SOURCE);
  });

  test("a Range forces 206 and discards the custom status", async () => {
    const res = await direct("/status?code=203", { headers: { range: "bytes=0-1" } });
    expect(res.status).toBe(206);
    expect(res.headers.get("content-range")).toBe("bytes 0-1/1000");
    expectBytes(await bodyOf(res), sourceSlice(0, 1));
  });

  test("the custom status also survives the wire", async () => {
    const res = await wire("/status?code=203");
    expect(res.status).toBe(203);
    expect((await bodyOf(res)).byteLength).toBe(SOURCE_SIZE);
  });
});

// ---------------------------------------------------------------------------
// 6. extraHeaders merge and header() chaining
// ---------------------------------------------------------------------------

describe("header merging", () => {
  test("extraHeaders are applied on 200 and on 206", async () => {
    const full = await direct("/extra");
    expect(full.status).toBe(200);
    expect(full.headers.get("cache-control")).toBe("public, max-age=60");
    expect(full.headers.get("content-disposition")).toBe('attachment; filename="dl.bin"');
    expect(full.headers.get("x-extra")).toBe("1");
    expect(full.headers.get("content-type")).toBe("application/octet-stream");
    expect(full.headers.get("accept-ranges")).toBe("bytes");

    const partial = await direct("/extra", { headers: { range: "bytes=0-1" } });
    expect(partial.status).toBe(206);
    expect(partial.headers.get("content-disposition")).toBe('attachment; filename="dl.bin"');
    expect(partial.headers.get("content-range")).toBe("bytes 0-1/1000");
    expect(partial.headers.get("content-length")).toBe("2");
  });

  test("an extraHeaders Content-Length cannot win over the computed length", async () => {
    const res = await direct("/extra?cl=1");
    expect(res.headers.get("content-length")).toBe(String(SOURCE_SIZE));
    expect((await bodyOf(res)).byteLength).toBe(SOURCE_SIZE);
  });

  // NOTE: a caller-supplied Accept-Ranges is honoured even for a BunFile, so the
  // advertised value and the actual range support can disagree.
  test("an extraHeaders Accept-Ranges overrides the BunFile default", async () => {
    const res = await direct("/extra?accept-ranges=none", { headers: { range: "bytes=0-1" } });
    expect(res.status).toBe(206);
    expect(res.headers.get("accept-ranges")).toBe("none");
  });

  test("header() chaining is applied on 200 and on 206", async () => {
    const full = await direct("/chained");
    expect(full.headers.get("x-chain")).toBe("yes");
    expect(full.headers.get("cache-control")).toBe("no-store");

    const partial = await direct("/chained", { headers: { range: "bytes=0-1" } });
    expect(partial.status).toBe(206);
    expect(partial.headers.get("x-chain")).toBe("yes");
    expect(partial.headers.get("cache-control")).toBe("no-store");
    expect(partial.headers.get("content-range")).toBe("bytes 0-1/1000");
  });

  test("the wire keeps the merged headers intact", async () => {
    const res = await wire("/extra");
    expect(res.headers.get("cache-control")).toBe("public, max-age=60");
    expect(res.headers.get("content-disposition")).toBe('attachment; filename="dl.bin"');
    expect((await bodyOf(res)).byteLength).toBe(SOURCE_SIZE);
  });
});

// ---------------------------------------------------------------------------
// 7. encode() + file()
// ---------------------------------------------------------------------------

describe("encode() + file()", () => {
  test("gzip without Range buffers and compresses the whole file", async () => {
    const res = await direct("/encoded?enc=gzip");
    const body = await bodyOf(res);

    expect(res.status).toBe(200);
    expect(res.headers.get("content-encoding")).toBe("gzip");
    expect(res.headers.get("accept-ranges")).toBe("bytes");
    expect(res.headers.get("content-length")).toBe(String(body.byteLength));
    expect(body.byteLength).toBeLessThan(SOURCE_SIZE);
    expectBytes(new Uint8Array(gunzipSync(body)), SOURCE);
  });

  test("br without Range buffers and compresses the whole file", async () => {
    const res = await direct("/encoded?enc=br");
    const body = await bodyOf(res);

    expect(res.status).toBe(200);
    expect(res.headers.get("content-encoding")).toBe("br");
    expect(res.headers.get("content-length")).toBe(String(body.byteLength));
    expectBytes(new Uint8Array(brotliDecompressSync(body)), SOURCE);
  });

  test("encode('none') behaves like an unencoded response", async () => {
    const res = await direct("/encoded?enc=none");
    expect(res.headers.get("content-encoding")).toBeNull();
    expect(res.headers.get("content-length")).toBe(String(SOURCE_SIZE));
    expectBytes(await bodyOf(res), SOURCE);
  });

  // NOTE: B1 fixed — the range branch always removes `Content-Encoding`, since
  // the 206 body is the raw (identity) slice. `encode()` still applies to the
  // full-body branch above.
  test("Range + encode('gzip') serves an identity slice with no Content-Encoding", async () => {
    const res = await direct("/encoded?enc=gzip", { headers: { range: "bytes=0-9" } });
    const body = await bodyOf(res);

    expect(res.status).toBe(206);
    expect(res.headers.get("content-encoding")).toBeNull();
    expect(res.headers.get("content-length")).toBe("10");
    expect(res.headers.get("content-range")).toBe("bytes 0-9/1000");
    expectBytes(body, sourceSlice(0, 9));
    // The slice is plain bytes, not a gzip member.
    expect(() => gunzipSync(body)).toThrow();
  });

  test("on the wire that 206 round-trips without a decompression error", async () => {
    const res = await wire("/encoded?enc=gzip", { headers: { range: "bytes=0-9" } });
    expect(res.status).toBe(206);
    expect(res.headers.get("content-encoding")).toBeNull();
    expectBytes(await bodyOf(res), sourceSlice(0, 9));
  });

  // NOTE: B1 fixed — the response builder still negotiates the app's default
  // encoding for full bodies, but the range path strips `Content-Encoding`, so
  // any compression-capable client (i.e. every browser) can seek media.
  test("default app encoding + Range serves a clean identity 206", async () => {
    const res = await fetch(server.url + "/file", {
      headers: { "accept-encoding": "gzip", range: "bytes=0-4" },
    });
    expect(res.status).toBe(206);
    expect(res.headers.get("content-encoding")).toBeNull();
    expect(res.headers.get("content-range")).toBe("bytes 0-4/1000");
    expectBytes(await bodyOf(res), sourceSlice(0, 4));

    // The identical request with compression declined matches byte-for-byte.
    const ok = await wire("/file", { headers: { range: "bytes=0-4" } });
    expect(ok.status).toBe(206);
    expect(ok.headers.get("content-encoding")).toBeNull();
    expectBytes(await bodyOf(ok), sourceSlice(0, 4));
  });

  test("a non-Range request with the app default encoding still round-trips", async () => {
    // Rossa's default Encoding is "br", negotiated from Accept-Encoding. Bun's
    // fetch decodes the body, so the client sees the original 1000 bytes while
    // Content-Length reflects the compressed size.
    const res = await fetch(server.url + "/file", {
      headers: { "accept-encoding": "gzip, br" },
    });
    const body = await bodyOf(res);
    expect(res.headers.get("content-encoding")).toBe("br");
    expect(res.headers.get("vary")).toBe("Accept-Encoding");
    expect(Number(res.headers.get("content-length"))).toBeLessThan(SOURCE_SIZE);
    expectBytes(body, SOURCE);
  });
});

// ---------------------------------------------------------------------------
// 8. HEAD
// ---------------------------------------------------------------------------

describe("HEAD", () => {
  test("HEAD is 404 without an explicit head() handler (no GET fallback)", async () => {
    const res = await wire("/get-only", { method: "HEAD" });
    expect(res.status).toBe(404);
    expect(res.headers.get("accept-ranges")).toBeNull();
    expect((await bodyOf(res)).byteLength).toBe(0);
  });

  test("head() + res.file() returns the same headers as GET over the wire, with no body", async () => {
    const res = await wire("/file", { method: "HEAD" });
    expect(res.status).toBe(200);
    expect(res.headers.get("accept-ranges")).toBe("bytes");
    expect(res.headers.get("content-length")).toBe(String(SOURCE_SIZE));
    expect(res.headers.get("content-type")).toBe("application/octet-stream");
    expect((await bodyOf(res)).byteLength).toBe(0);
  });

  test("HEAD + Range is 206 with Content-Range and an empty body", async () => {
    const res = await wire("/file", { method: "HEAD", headers: { range: "bytes=0-4" } });
    expect(res.status).toBe(206);
    expect(res.headers.get("content-range")).toBe("bytes 0-4/1000");
    expect(res.headers.get("content-length")).toBe("5");
    expect((await bodyOf(res)).byteLength).toBe(0);
  });

  // NOTE: the framework itself does not strip bodies for HEAD; Bun's server does.
  test("app.test() shows the HEAD body that Bun would strip", async () => {
    const res = await direct("/file", { method: "HEAD" });
    expect(res.status).toBe(200);
    expect((await bodyOf(res)).byteLength).toBe(SOURCE_SIZE);
  });
});

// ---------------------------------------------------------------------------
// 9. Wire-level range transport and concurrency
// ---------------------------------------------------------------------------

describe("wire transport", () => {
  test("a 206 arrives byte-exact with matching headers", async () => {
    const res = await wire("/file", { headers: { range: "bytes=500-" } });
    expect(res.status).toBe(206);
    expect(res.headers.get("content-range")).toBe("bytes 500-999/1000");
    expect(res.headers.get("content-length")).toBe("500");
    expectBytes(await bodyOf(res), sourceSlice(500, 999));
  });

  test("a 416 keeps the representation headers and has an empty body", async () => {
    const res = await wire("/file", { headers: { range: "bytes=5-2" } });
    expect(res.status).toBe(416);
    expect(res.headers.get("content-range")).toBe("bytes */1000");
    // B2 fixed: the error response keeps the 200/206 representation metadata.
    expect(res.headers.get("content-type")).toBe("application/octet-stream");
    expect(res.headers.get("accept-ranges")).toBe("bytes");
    // Bun adds Content-Length: 0 for the null body.
    expect(res.headers.get("content-length")).toBe("0");
    expect((await bodyOf(res)).byteLength).toBe(0);
  });

  test("a multi-range 206 serves the first range over the wire", async () => {
    const res = await wire("/file", { headers: { range: "bytes=0-1,5-6" } });
    expect(res.status).toBe(206);
    expect(res.headers.get("content-range")).toBe("bytes 0-1/1000");
    expect(res.headers.get("content-length")).toBe("2");
    expectBytes(await bodyOf(res), sourceSlice(0, 1));
  });

  test("30 concurrent mixed requests return independent, uncorrupted slices", async () => {
    const CONCURRENT_RANGES: Array<[number, number]> = [];
    for (let i = 0; i < 20; i += 1) {
      const start = i * 50;
      CONCURRENT_RANGES.push([start, Math.min(start + 49, SOURCE_SIZE - 1)]);
    }

    const rangeJobs = CONCURRENT_RANGES.map(async ([start, end]) => {
      const res = await wire("/file", { headers: { range: `bytes=${start}-${end}` } });
      expect(res.status).toBe(206);
      expect(res.headers.get("content-range")).toBe(`bytes ${start}-${end}/${SOURCE_SIZE}`);
      expect(res.headers.get("content-length")).toBe(String(end - start + 1));
      expectBytes(await bodyOf(res), sourceSlice(start, end));
    });

    const fullJobs = Array.from({ length: 10 }, async () => {
      const res = await wire("/file");
      expect(res.status).toBe(200);
      expectHeadersLength(res, SOURCE_SIZE);
      expectBytes(await bodyOf(res), SOURCE);
    });

    function expectHeadersLength(res: Response, size: number): void {
      expect(res.headers.get("content-length")).toBe(String(size));
    }

    await Promise.all([...rangeJobs, ...fullJobs]);
  });
});

// ---------------------------------------------------------------------------
// 10. Probes: conditional / multi-range behaviours that are not implemented
// ---------------------------------------------------------------------------

describe("probes (validators and conditional ranges)", () => {
  // NOTE: without `meta.etag`/`meta.lastModified` no validators are emitted, so
  // `If-Range` has nothing to compare and the 206 is served (RFC 9110 says an
  // unavailable validator is ignored). The F1 tests below cover the honoured
  // path when validators are supplied.
  test("If-Range with a non-matching validator is ignored when no validators exist → 206", async () => {
    const res = await direct("/file", {
      headers: { range: "bytes=0-4", "if-range": 'W/"stale-validator"' },
    });
    expect(res.status).toBe(206);
    expect(res.headers.get("content-range")).toBe("bytes 0-4/1000");
    expect(res.headers.get("etag")).toBeNull();
  });

  // NOTE: F2 is opt-in (source-compatible): without meta validators the BunFile
  // path emits no ETag/Last-Modified, so conditional headers are ignored.
  test("If-None-Match is ignored on the BunFile path without meta validators → 200", async () => {
    for (const value of ["*", 'W/"whatever"']) {
      const res = await direct("/file", { headers: { "if-none-match": value } });
      expect(res.status).toBe(200);
      expect(res.headers.get("etag")).toBeNull();
      expectBytes(await bodyOf(res), SOURCE);
    }
  });

  // NOTE: F3 shipped as the documented first-range policy; RFC 9110 reserves
  // `416` for a list with no satisfiable range, and there is no
  // `multipart/byteranges` support.
  test("multi-range serves the first satisfiable range instead of 416", async () => {
    const res = await direct("/file", { headers: { range: "bytes=0-1,3-4" } });
    expect(res.status).toBe(206);
    expect(res.headers.get("content-range")).toBe("bytes 0-1/1000");
    expect(res.headers.get("content-type")).toBe("application/octet-stream");
    expectBytes(await bodyOf(res), sourceSlice(0, 1));
  });

  test("Range is never honoured for Uint8Array bodies without ranges: true", async () => {
    const res = await direct("/bytes?meta=1", { headers: { range: "bytes=0-1" } });
    expect(res.status).toBe(200);
    expect(res.headers.get("accept-ranges")).toBe("none");
    expect(res.headers.get("content-range")).toBeNull();
    expect((await bodyOf(res)).byteLength).toBe(BYTES16.byteLength);
  });
});

// ---------------------------------------------------------------------------
// 11. F1/F2 — validators, conditional GET and If-Range on res.file()
// ---------------------------------------------------------------------------

describe("meta validators and conditional ranges (F1/F2)", () => {
  const LAST_MODIFIED = Date.UTC(2023, 10, 14, 22, 13, 20);
  const LM_HTTP = "Tue, 14 Nov 2023 22:13:20 GMT";

  test("meta.etag/meta.lastModified emit validators on the full response", async () => {
    const res = await direct("/validated");
    expect(res.status).toBe(200);
    expect(res.headers.get("etag")).toBe('W/"source-v1"');
    expect(res.headers.get("last-modified")).toBe(LM_HTTP);
    expect(res.headers.get("accept-ranges")).toBe("bytes");
    expect(res.headers.get("content-length")).toBe(String(SOURCE_SIZE));
    expect(res.headers.get("vary")).toBe("Accept-Encoding");
    expectBytes(await bodyOf(res), SOURCE);
  });

  test("If-None-Match matches exactly, with a wildcard, and in a list → 304", async () => {
    for (const value of ['W/"source-v1"', "*", '"other", W/"source-v1"']) {
      const res = await direct("/validated", { headers: { "if-none-match": value } });
      expect(res.status, value).toBe(304);
      expect(res.headers.get("etag")).toBe('W/"source-v1"');
      expect(res.headers.get("last-modified")).toBe(LM_HTTP);
      expect((await bodyOf(res)).byteLength).toBe(0);
    }
  });

  test("If-None-Match uses weak comparison, so a strong form of the tag matches", async () => {
    const res = await direct("/validated", { headers: { "if-none-match": '"source-v1"' } });
    expect(res.status).toBe(304);
    expect((await bodyOf(res)).byteLength).toBe(0);
  });

  // NOTE: candidate B9 — the 304 from `res.file()` includes the representation
  // headers but omits `Vary: Accept-Encoding`, which the 200 emits because an
  // encoding is configured (RFC 9110 §15.4.5 requires the same Vary).
  test("a res.file() 304 omits the Vary the 200 emits (recorded, not required)", async () => {
    const res = await direct("/validated", { headers: { "if-none-match": 'W/"source-v1"' } });
    expect(res.status).toBe(304);
    expect(res.headers.get("vary")).toBeNull();
    expect(res.headers.get("content-length")).toBeNull();
  });

  test("If-Modified-Since is honoured when no ETag matches", async () => {
    const fresh = await direct("/validated", { headers: { "if-modified-since": LM_HTTP } });
    expect(fresh.status).toBe(304);
    expect((await bodyOf(fresh)).byteLength).toBe(0);

    const stale = await direct("/validated", {
      headers: { "if-modified-since": "Wed, 21 Oct 2015 07:28:00 GMT" },
    });
    expect(stale.status).toBe(200);
    expectBytes(await bodyOf(stale), SOURCE);

    // A mismatching If-None-Match wins over If-Modified-Since (no 304).
    const mismatch = await direct("/validated", {
      headers: { "if-none-match": 'W/"nope"', "if-modified-since": LM_HTTP },
    });
    expect(mismatch.status).toBe(200);
  });

  test("If-Range with the current ETag or date → 206", async () => {
    for (const value of ['W/"source-v1"', LM_HTTP]) {
      const res = await direct("/validated", {
        headers: { range: "bytes=10-19", "if-range": value },
      });
      expect(res.status, value).toBe(206);
      expect(res.headers.get("content-range")).toBe("bytes 10-19/1000");
      expect(res.headers.get("etag")).toBe('W/"source-v1"');
      expectBytes(await bodyOf(res), sourceSlice(10, 19));
    }
  });

  test("If-Range with a stale ETag or date serves the full 200", async () => {
    for (const value of ['W/"stale"', "Wed, 21 Oct 2015 07:28:00 GMT"]) {
      const res = await direct("/validated", {
        headers: { range: "bytes=10-19", "if-range": value },
      });
      expect(res.status, value).toBe(200);
      expect(res.headers.get("content-range")).toBeNull();
      expect(res.headers.get("content-length")).toBe(String(SOURCE_SIZE));
      expectBytes(await bodyOf(res), SOURCE);
    }
  });

  test("If-None-Match beats Range on a validated BunFile → 304", async () => {
    const res = await direct("/validated", {
      headers: { range: "bytes=0-9", "if-none-match": 'W/"source-v1"' },
    });
    expect(res.status).toBe(304);
    expect((await bodyOf(res)).byteLength).toBe(0);
  });
});
