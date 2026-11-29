/**
 * Rossa static-file transports — runtime pin for **rossa 0.1.6**.
 *
 * Scope: the whole static path, exercised over real HTTP against in-process
 * fixture apps — `res.fileServer()`, the `staticFiles()` guard (global and
 * `{ prefix, root, extensions }` mounts), `StaticFileServer.isFile()`, MIME
 * types for media, the 51200-byte small/large split, caching/conditional
 * requests, `Range` handling, HEAD, error shapes and concurrency.
 *
 * Framework version under test: `rossa@0.1.6` (`node_modules/rossa/package.json`).
 * Source read: `node_modules/rossa/dist/index.js` (`class ae` static server with
 * `SMALL_FILE_THRESHOLD=51200` / `CACHE_TTL=900000`, the `static-files` guard,
 * and `res.file`). Types: `node_modules/rossa/dist/index.d.ts`.
 *
 * Fixtures are generated at runtime under `tests/.tmp/file-transport-a/` and
 * removed in `afterAll`; nothing outside that directory is touched.
 *
 * ## What 0.1.6 changed (pins below assert the fixed behaviour)
 * - B1: `206` responses are always identity-encoded; `Content-Encoding` is
 *   removed from the range branch on every static path.
 * - B2: `416` keeps `Content-Type` + `Accept-Ranges` (and the validators).
 * - B3/F3: a multi-range serves its first satisfiable entry as a `206`; `416`
 *   only when no entry is satisfiable. No `multipart/byteranges`.
 * - B4: the `bytes` range unit is matched case-insensitively.
 * - B6: full responses on an encoding-configured app carry
 *   `Vary: Accept-Encoding` (even when negotiation chose identity); `206` and
 *   `416` do not vary.
 * - B7/F6: the ≤ 50 KB cache revalidates `mtime + size` per request, and
 *   `staticFiles({ root, dev: true })` bypasses the cache entirely.
 * - B8: `If-None-Match` implements RFC 9110 matching (`*`, lists, weak compare)
 *   on the cached and large-file paths.
 * - Large files now emit size+mtime validators (`ETag`, `Last-Modified`,
 *   `Cache-Control`) and answer `304`, so the old "no validator" contract is
 *   gone; `Last-Modified` is only omitted on the cached Uint8Array path.
 *
 * ## Why `Encoding: "none"` on the transport fixtures
 * The three transport apps pass the documented `Encoding: "none"` option, so
 * bodies and `Content-Length` describe the file itself and no `Vary` is added.
 * The default-encoding interaction is covered separately (see "default
 * Encoding (br)") with raw-socket probes.
 *
 * ## Fixture apps
 * | app          | root          | config                                        | purpose |
 * | ------------ | ------------- | --------------------------------------------- | ------- |
 * | `DEFAULT`    | `site/`       | `Encoding: "none"`                            | default extension gate, threshold, caching, errors, HEAD |
 * | `EXTENDED`   | `media/`      | `fileExtensions: MEDIA_EXTENSIONS`            | app-wide extension config serving media |
 * | `DEFAULT_ENC`| `media/`      | default `Encoding` (`"br"`)                   | compression vs `Range` interaction |
 * | `GLOBAL`     | `site/`       | `staticFiles()` with no options               | default global mount |
 * | `DEV`        | `site/`       | `staticFiles({ root, dev: true })`            | cache-bypass flag (F6) |
 * The `DEFAULT` app also carries a `staticFiles({ prefix: "/mnt", root: "media/",
 * extensions: MEDIA_EXTENSIONS })` mount for the same media files.
 */

import { mkdir, rm, utimes, writeFile } from "node:fs/promises";
import net from "node:net";
import { join, resolve } from "node:path";
import { brotliDecompressSync, gunzipSync } from "node:zlib";
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { Methods, Rossa, ctx, route, staticFiles } from "rossa";
import { startServer, type TestServer } from "../helpers/server";

const ROOT = resolve(import.meta.dir, "../.tmp/file-transport-a");
const SITE = join(ROOT, "site");
const MEDIA = join(ROOT, "media");

const SMALL_FILE_THRESHOLD = 51200;
const CACHE_CONTROL_SMALL = "public, max-age=900, must-revalidate";
const MEDIA_EXTENSIONS = ["mp4", "mp3", "webm", "ogg", "wav", "wasm", "pdf"];

// ---------------------------------------------------------------------------
// Fixture bytes
// ---------------------------------------------------------------------------

/** Deterministic filler so every byte in every fixture is predictable. */
function fill(size: number, seed: number): Uint8Array {
  const out = new Uint8Array(size);
  for (let i = 0; i < size; i++) out[i] = (seed + i * 7) % 251;
  return out;
}

/** Filler body whose first bytes are a real magic header for the container. */
function withMagic(magic: number[], size: number, seed: number): Uint8Array {
  const out = fill(size, seed);
  out.set(Uint8Array.from(magic.slice(0, Math.min(magic.length, size))), 0);
  return out;
}

const MAGIC = {
  mp4: [0x00, 0x00, 0x00, 0x18, 0x66, 0x74, 0x79, 0x70, 0x69, 0x73, 0x6f, 0x6d], // ftyp/isom
  mp3: [0x49, 0x44, 0x33, 0x04, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00], // ID3v2.4
  webm: [0x1a, 0x45, 0xdf, 0xa3, 0x93, 0x42, 0x82, 0x88], // EBML
  ogg: [0x4f, 0x67, 0x67, 0x53, 0x00, 0x02, 0x00, 0x00], // OggS
  wav: [0x52, 0x49, 0x46, 0x46, 0x00, 0x00, 0x00, 0x00, 0x57, 0x41, 0x56, 0x45], // RIFF....WAVE
  wasm: [0x00, 0x61, 0x73, 0x6d, 0x01, 0x00, 0x00, 0x00], // \0asm v1
  pdf: [0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x37, 0x0a], // %PDF-1.7
  woff2: [0x77, 0x4f, 0x46, 0x32, 0x00, 0x01, 0x00, 0x00], // wOF2
};

function svg(fillByte: number): Uint8Array {
  return new TextEncoder().encode(
    `<svg xmlns="http://www.w3.org/2000/svg" width="1" height="1"><rect width="1" height="1" fill="#${fillByte
      .toString(16)
      .padStart(6, "0")}"/></svg>`,
  );
}

/** Bytes written per fixture: `content.site[name]` / `content.media[name]`. */
const content: { site: Record<string, Uint8Array>; media: Record<string, Uint8Array> } = {
  site: {},
  media: {},
};

type Fixture = [root: string, kind: "site" | "media", name: string, bytes: Uint8Array];

const FIXTURES: Fixture[] = [
  // --- threshold / catch-all transport -----------------------------------
  [SITE, "site", "exact.css", fill(SMALL_FILE_THRESHOLD, 12)],
  [SITE, "site", "over.css", fill(SMALL_FILE_THRESHOLD + 1, 13)],
  [SITE, "site", "site-only.css", fill(40, 1)],
  [SITE, "site", "pic.svg", svg(0x020304)],
  [SITE, "site", "sp ace.css", fill(30, 22)],
  [SITE, "site", "héllo 世界.css", fill(30, 23)],
  [SITE, "site", "100%.css", fill(30, 24)],
  [SITE, "site", "empty.txt", new Uint8Array(0)],
  // Media files that exist inside `site/` but are not in the default extension
  // set: the catch-all must 404 them even though the file is present.
  [SITE, "site", "gap.mp4", withMagic(MAGIC.mp4, 500, 30)],
  [SITE, "site", "gap.pdf", withMagic(MAGIC.pdf, 500, 31)],
  [SITE, "site", "gap.wasm", withMagic(MAGIC.wasm, 500, 32)],
  // Prefix boundary: the mount at /mnt must not intercept /mediafoo/*.
  [SITE, "site", "mediafoo/pic.svg", svg(0x0a0b0c)],
  // ETag is a content hash: identical bytes in two paths share one ETag.
  [SITE, "site", "copy-a.css", fill(64, 40)],
  [SITE, "site", "copy-b.css", fill(64, 40)],
  // Cache staleness probes (unique names, mutated only by their own test).
  [SITE, "site", "stale-probe.css", fill(1000, 1)],
  [SITE, "site", "fresh-dev.css", fill(1000, 77)],
  [SITE, "site", "fresh-probe.css", fill(60000, 1)],
  // --- media root --------------------------------------------------------
  [MEDIA, "media", "big.mp4", withMagic(MAGIC.mp4, 51201, 10)],
  [MEDIA, "media", "song.mp3", withMagic(MAGIC.mp3, 60000, 16)],
  [MEDIA, "media", "clip.webm", withMagic(MAGIC.webm, 60000, 17)],
  [MEDIA, "media", "clip.ogg", withMagic(MAGIC.ogg, 60000, 18)],
  [MEDIA, "media", "clip.wav", withMagic(MAGIC.wav, 60000, 19)],
  [MEDIA, "media", "mod.wasm", withMagic(MAGIC.wasm, 60000, 20)],
  [MEDIA, "media", "doc.pdf", withMagic(MAGIC.pdf, 60000, 21)],
  [MEDIA, "media", "small.mp4", withMagic(MAGIC.mp4, 300, 11)],
  [MEDIA, "media", "pic.svg", svg(0x030405)],
  [MEDIA, "media", "font.woff2", withMagic(MAGIC.woff2, 60, 15)],
  [MEDIA, "media", "over.css", fill(SMALL_FILE_THRESHOLD + 1, 50)],
  [MEDIA, "media", "empty.txt", new Uint8Array(0)],
];

// ---------------------------------------------------------------------------
// Route fixtures
// ---------------------------------------------------------------------------

@route("/health")
class HealthRoute extends Methods {
  get(c: ctx): Response {
    return c.res.json({ ok: true });
  }
}

/** Lives under the `/mnt` mount prefix but is not file-like: must fall through. */
@route("/mnt/info")
class MountInfoRoute extends Methods {
  get(c: ctx): Response {
    return c.res.json({ mount: "info" });
  }
}

/** The production-shaped catch-all, registered last. */
@route("/:file")
@route("/:dir/:file")
@route("/:a/:b/:c")
@route("/:a/:b/:c/:d")
class AssetsRoute extends Methods {
  async get({ req, res }: ctx): Promise<Response> {
    if (req.isFile) return res.fileServer();
    return res.null(404);
  }
}

// ---------------------------------------------------------------------------
// Servers
// ---------------------------------------------------------------------------

let defaultApp: Rossa;
let extendedApp: Rossa;
let defaultEncodingApp: Rossa;
let globalMountApp: Rossa;
let devApp: Rossa;
let sDefault: TestServer;
let sExtended: TestServer;
let sDefaultEncoding: TestServer;
let sGlobal: TestServer;
let sDev: TestServer;

beforeAll(async () => {
  await rm(ROOT, { recursive: true, force: true });
  await mkdir(join(SITE, "mediafoo"), { recursive: true });
  await mkdir(join(SITE, "dir.css"), { recursive: true });
  await mkdir(MEDIA, { recursive: true });

  for (const [dir, kind, name, bytes] of FIXTURES) {
    await writeFile(join(dir, name), bytes);
    content[kind][name] = bytes;
  }

  // DEFAULT — no fileExtensions, no compression.
  defaultApp = new Rossa({ clientPath: SITE, Encoding: "none" });
  defaultApp.use(
    staticFiles({ prefix: "/mnt", root: MEDIA, extensions: MEDIA_EXTENSIONS }),
  );
  defaultApp.register(HealthRoute, MountInfoRoute, AssetsRoute);

  // EXTENDED — media extensions configured app-wide, so req.isFile accepts them.
  extendedApp = new Rossa({
    clientPath: MEDIA,
    Encoding: "none",
    fileExtensions: MEDIA_EXTENSIONS,
  });
  extendedApp.register(HealthRoute, AssetsRoute);

  // DEFAULT_ENC — default Encoding ("br"): compression/Range interaction only.
  // Media extensions are configured so the catch-all reaches the static server
  // for `big.mp4`; a `/mnt` mount is added so both static paths prove the B1
  // fix (identity 206) and the B6 Vary policy.
  defaultEncodingApp = new Rossa({ clientPath: MEDIA, fileExtensions: MEDIA_EXTENSIONS });
  defaultEncodingApp.use(
    staticFiles({ prefix: "/mnt", root: MEDIA, extensions: MEDIA_EXTENSIONS }),
  );
  defaultEncodingApp.register(HealthRoute, AssetsRoute);

  // GLOBAL — `staticFiles()` with no options intercepts every file-like path.
  globalMountApp = new Rossa({ clientPath: SITE, Encoding: "none" });
  globalMountApp.use(staticFiles());
  globalMountApp.register(HealthRoute);

  // DEV — `dev: true` bypasses the ≤ 50 KB in-memory cache (F6).
  devApp = new Rossa({ clientPath: SITE, Encoding: "none" });
  devApp.use(staticFiles({ root: SITE, dev: true }));
  devApp.register(HealthRoute);

  sDefault = await startServer(defaultApp);
  sExtended = await startServer(extendedApp);
  sDefaultEncoding = await startServer(defaultEncodingApp);
  sGlobal = await startServer(globalMountApp);
  sDev = await startServer(devApp);
});

afterAll(async () => {
  for (const server of [sDefault, sExtended, sDefaultEncoding, sGlobal, sDev]) {
    if (server) await server.close();
  }
  // Only this task's directory: never a shared tests/.tmp sweep.
  await rm(ROOT, { recursive: true, force: true });
});

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

interface Fetched {
  res: Response;
  body: Uint8Array;
  text: string;
}

async function get(url: string, init?: RequestInit): Promise<Fetched> {
  const res = await fetch(url, init);
  const body = new Uint8Array(await res.arrayBuffer());
  return { res, body, text: new TextDecoder().decode(body) };
}

function expectBytes(actual: Uint8Array, expected: Uint8Array, label: string): void {
  expect(actual.length, `${label}: body length`).toBe(expected.length);
  expect(Buffer.compare(Buffer.from(actual), Buffer.from(expected)), `${label}: body bytes`).toBe(0);
}

const ETAG_SHAPE = /^W\/"[0-9a-f]+"$/;

/**
 * Minimal HTTP/1.1 client that returns the bytes exactly as sent (no
 * `fetch` decompression), for the default-encoding probes.
 */
function rawRequest(
  port: number,
  path: string,
  headers: Record<string, string>,
): Promise<{ status: number; headers: Record<string, string>; body: Buffer }> {
  return new Promise((resolvePromise, reject) => {
    const socket = net.connect({ port, host: "127.0.0.1" }, () => {
      const lines = [`GET ${path} HTTP/1.1`, "Host: 127.0.0.1", "Connection: close"];
      for (const [name, value] of Object.entries(headers)) lines.push(`${name}: ${value}`);
      socket.write(`${lines.join("\r\n")}\r\n\r\n`);
    });
    const chunks: Buffer[] = [];
    socket.setTimeout(5000, () => {
      socket.destroy();
      reject(new Error(`rawRequest timed out for ${path}`));
    });
    socket.on("data", (chunk) => chunks.push(Buffer.from(chunk)));
    socket.on("end", () => {
      const all = Buffer.concat(chunks);
      const split = all.indexOf("\r\n\r\n");
      if (split < 0) {
        reject(new Error(`rawRequest: no header terminator for ${path}`));
        return;
      }
      const head = all.subarray(0, split).toString("latin1").split("\r\n");
      const status = Number(head[0]?.split(" ")[1]);
      const parsed: Record<string, string> = {};
      for (const line of head.slice(1)) {
        const colon = line.indexOf(":");
        if (colon < 0) continue;
        parsed[line.slice(0, colon).toLowerCase()] = line.slice(colon + 1).trim();
      }
      resolvePromise({ status, headers: parsed, body: all.subarray(split + 4) });
    });
    socket.on("error", reject);
  });
}

// ---------------------------------------------------------------------------
// 1. StaticFileServer.isFile() — the extension gate
// ---------------------------------------------------------------------------

describe("StaticFileServer.isFile() extension matrix", () => {
  const DEFAULT_EXTENSIONS = [
    "js",
    "css",
    "html",
    "htm",
    "mjs",
    "cjs",
    "jsx",
    "tsx",
    "xml",
    "xhtml",
    "jpg",
    "jpeg",
    "png",
    "gif",
    "webp",
    "avif",
    "bmp",
    "tiff",
    "svg",
    "txt",
    "ico",
    "woff",
    "woff2",
    "json",
  ];

  for (const ext of DEFAULT_EXTENSIONS) {
    test(`recognizes the built-in .${ext} extension`, () => {
      expect(defaultApp.fileServer.isFile(`asset.${ext}`)).toBe(true);
    });
  }

  // These are intentionally outside the built-in set; rossa documents
  // `RossaOptions.fileExtensions` as the way to add them (see next describe).
  const NOT_DEFAULT = ["mp4", "mp3", "webm", "ogg", "wav", "wasm", "pdf", "m4a"];
  for (const ext of NOT_DEFAULT) {
    test(`does not recognize .${ext} without configuration`, () => {
      expect(defaultApp.fileServer.isFile(`asset.${ext}`)).toBe(false);
    });
  }

  test("matches case-insensitively on the basename", () => {
    expect(defaultApp.fileServer.isFile("asset.JS")).toBe(true);
    expect(defaultApp.fileServer.isFile("asset.CSS")).toBe(true);
    expect(defaultApp.fileServer.isFile("dir/asset.SVG")).toBe(true);
  });

  test("matches by suffix only, so longer extensions that merely end in a known one do not pass", () => {
    expect(defaultApp.fileServer.isFile("asset.css.map")).toBe(false);
    expect(defaultApp.fileServer.isFile("asset.webp2")).toBe(false);
    expect(defaultApp.fileServer.isFile("asset")).toBe(false);
    expect(defaultApp.fileServer.isFile("")).toBe(false);
  });

  test("uses the last path segment and does not treat a query string as a path", () => {
    expect(defaultApp.fileServer.isFile("/a/b/c/deep.css")).toBe(true);
    // Rossa feeds req.path (pathname only) to this function; a literal query
    // suffix is not part of the basename and therefore fails the suffix test.
    expect(defaultApp.fileServer.isFile("asset.css?v=1")).toBe(false);
  });

  test("app-wide fileExtensions extends the default set without replacing it", () => {
    for (const ext of MEDIA_EXTENSIONS) {
      expect(extendedApp.fileServer.isFile(`asset.${ext}`), `.${ext}`).toBe(true);
    }
    // Defaults still work.
    expect(extendedApp.fileServer.isFile("asset.css")).toBe(true);
    expect(extendedApp.fileServer.isFile("asset.json")).toBe(true);
    // Extensions that were never configured stay out.
    expect(extendedApp.fileServer.isFile("asset.m4a")).toBe(false);
  });

  test("fileExtensions accepts dotted, undotted, and mixed-case forms", () => {
    const dotted = new Rossa({
      clientPath: MEDIA,
      fileExtensions: [".mp4", "MP3", " WebM ", ".PDF"],
    });
    expect(dotted.fileServer.isFile("a.mp4")).toBe(true);
    expect(dotted.fileServer.isFile("a.mp3")).toBe(true);
    expect(dotted.fileServer.isFile("a.WEBM")).toBe(true);
    expect(dotted.fileServer.isFile("a.pdf")).toBe(true);
    expect(dotted.fileServer.isFile("a.css")).toBe(true);
    expect(dotted.fileServer.isFile("a.m4a")).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// 2. req.isFile gate on the production-shaped catch-all
// ---------------------------------------------------------------------------

describe("req.isFile gate on the catch-all route", () => {
  test("default extensions serve through res.fileServer()", async () => {
    const { res, body } = await get(`${sDefault.url}/site-only.css`);
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("text/css;charset=utf-8");
    expectBytes(body, content.site["site-only.css"]!, "site-only.css");

    const svg = await get(`${sDefault.url}/pic.svg`);
    expect(svg.res.status).toBe(200);
    expect(svg.res.headers.get("content-type")).toBe("image/svg+xml");
    expectBytes(svg.body, content.site["pic.svg"]!, "pic.svg");
  });

  // NOTE: media extensions are not in the built-in set. The files exist in the
  // served root, but `req.isFile` is false, so the route answers `res.null(404)`
  // and never reaches the static server. This is the documented configuration
  // point, not a serving failure: see the `fileExtensions` app below.
  for (const name of ["gap.mp4", "gap.pdf", "gap.wasm"]) {
    test(`configured-out media file ${name} is rejected by the isFile gate`, async () => {
      const { res, body, text } = await get(`${sDefault.url}/${name}`);
      expect(res.status).toBe(404);
      expect(body.length).toBe(0);
      expect(text).toBe("");
      expect(res.headers.get("content-type")).toBeNull();
      expect(res.headers.get("content-length")).toBe("0");
    });
  }

  test("app-wide fileExtensions closes the gate for media through res.fileServer()", async () => {
    const { res, body } = await get(`${sExtended.url}/small.mp4`);
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("video/mp4");
    expectBytes(body, content.media["small.mp4"]!, "small.mp4");
  });

  test("the staticFiles mount serves media without changing the app-wide config", async () => {
    const { res, body } = await get(`${sDefault.url}/mnt/big.mp4`);
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("video/mp4");
    expectBytes(body, content.media["big.mp4"]!, "big.mp4");

    // The same file type through the app-wide catch-all still 404s on this app.
    const gated = await get(`${sDefault.url}/gap.mp4`);
    expect(gated.res.status).toBe(404);
  });

  test("POST is not served by the GET-only catch-all route", async () => {
    const { res, body } = await get(`${sDefault.url}/site-only.css`, { method: "POST" });
    expect(res.status).toBe(404);
    expect(body.length).toBe(0);
    expect(res.headers.get("content-type")).toBeNull();
  });
});

// ---------------------------------------------------------------------------
// 3. MIME types for media through res.fileServer()
// ---------------------------------------------------------------------------

describe("media MIME types through res.fileServer()", () => {
  const LARGE: Array<[file: string, type: string]> = [
    ["big.mp4", "video/mp4"],
    ["song.mp3", "audio/mpeg"],
    ["clip.webm", "video/webm"],
    ["clip.ogg", "audio/ogg"],
    ["clip.wav", "audio/x-wav"],
    ["mod.wasm", "application/wasm"],
    ["doc.pdf", "application/pdf"],
  ];

  for (const [file, type] of LARGE) {
    test(`${file} (>50 KB) is ${type} on the large-file path`, async () => {
      const { res, body } = await get(`${sExtended.url}/${file}`);
      expect(res.status).toBe(200);
      // NOTE: types come from Bun's MIME database (`Bun.file().type`); rossa
      // does not maintain its own table. `audio/x-wav` (not `audio/wav`) is
      // what Bun resolves for .wav.
      expect(res.headers.get("content-type")).toBe(type);
      expect(res.headers.get("content-length")).toBe(String(content.media[file]!.length));
      expect(res.headers.get("accept-ranges")).toBe("bytes");
      expectBytes(body, content.media[file]!, file);
    });
  }

  test("small .mp4, .svg and .woff2 keep their type on the cached path", async () => {
    const cases: Array<[string, string]> = [
      ["small.mp4", "video/mp4"],
      ["pic.svg", "image/svg+xml"],
      ["font.woff2", "font/woff2"],
    ];
    for (const [file, type] of cases) {
      const { res, body } = await get(`${sExtended.url}/${file}`);
      expect(res.status, file).toBe(200);
      expect(res.headers.get("content-type"), file).toBe(type);
      expect(res.headers.get("accept-ranges"), file).toBe("none");
      expectBytes(body, content.media[file]!, file);
    }
  });

  test("the same media types are produced by a dedicated staticFiles mount", async () => {
    const cases: Array<[string, string]> = [
      ["big.mp4", "video/mp4"],
      ["song.mp3", "audio/mpeg"],
      ["clip.webm", "video/webm"],
      ["clip.ogg", "audio/ogg"],
      ["clip.wav", "audio/x-wav"],
      ["mod.wasm", "application/wasm"],
      ["doc.pdf", "application/pdf"],
    ];
    for (const [file, type] of cases) {
      const { res } = await get(`${sDefault.url}/mnt/${file}`);
      expect(res.status, file).toBe(200);
      expect(res.headers.get("content-type"), file).toBe(type);
    }
    const small = await get(`${sDefault.url}/mnt/small.mp4`);
    expect(small.res.status).toBe(200);
    expect(small.res.headers.get("content-type")).toBe("video/mp4");
    expect(small.res.headers.get("etag")).toMatch(ETAG_SHAPE);
  });
});

// ---------------------------------------------------------------------------
// 4. 51200-byte threshold boundary
// ---------------------------------------------------------------------------

describe("small/large file threshold (51200 bytes)", () => {
  test("exactly 51200 bytes takes the cached path (ETag + Cache-Control)", async () => {
    const { res, body } = await get(`${sDefault.url}/exact.css`);
    expect(res.status).toBe(200);
    expect(res.headers.get("content-length")).toBe("51200");
    expect(res.headers.get("content-type")).toBe("text/css;charset=utf-8");
    expect(res.headers.get("etag")).toMatch(ETAG_SHAPE);
    expect(res.headers.get("cache-control")).toBe(CACHE_CONTROL_SMALL);
    // NOTE: the in-memory path always advertises `Accept-Ranges: none`.
    expect(res.headers.get("accept-ranges")).toBe("none");
    expect(res.headers.get("last-modified")).toBeNull();
    expectBytes(body, content.site["exact.css"]!, "exact.css");
  });

  test("51201 bytes takes the BunFile path with size+mtime validators", async () => {
    const { res, body } = await get(`${sDefault.url}/over.css`);
    expect(res.status).toBe(200);
    expect(res.headers.get("content-length")).toBe("51201");
    expect(res.headers.get("content-type")).toBe("text/css;charset=utf-8");
    // 0.1.6 emits validators on the large-file path too: a weak ETag derived
    // from `size-mtime`, the same Cache-Control policy and Last-Modified.
    expect(res.headers.get("etag")).toMatch(ETAG_SHAPE);
    expect(res.headers.get("cache-control")).toBe(CACHE_CONTROL_SMALL);
    const lastModified = res.headers.get("last-modified");
    expect(lastModified).not.toBeNull();
    expect(Number.isFinite(Date.parse(lastModified!))).toBe(true);
    expect(res.headers.get("accept-ranges")).toBe("bytes");
    expectBytes(body, content.site["over.css"]!, "over.css");
  });

  test("Range is ignored at exactly 51200 bytes (200, full body)", async () => {
    const { res, body } = await get(`${sDefault.url}/exact.css`, {
      headers: { range: "bytes=0-99" },
    });
    // NOTE: the cached path passes a Uint8Array to res.file(), which only
    // honors Range for BunFile bodies. The response is still the full file,
    // consistent with `Accept-Ranges: none`.
    expect(res.status).toBe(200);
    expect(res.headers.get("content-length")).toBe("51200");
    expect(res.headers.get("content-range")).toBeNull();
    expectBytes(body, content.site["exact.css"]!, "exact.css");
  });

  test("Range is honored at 51201 bytes (206, partial body)", async () => {
    const { res, body } = await get(`${sDefault.url}/over.css`, {
      headers: { range: "bytes=0-99" },
    });
    expect(res.status).toBe(206);
    expect(res.headers.get("content-range")).toBe("bytes 0-99/51201");
    expect(res.headers.get("content-length")).toBe("100");
    expect(res.headers.get("accept-ranges")).toBe("bytes");
    expectBytes(body, content.site["over.css"]!.slice(0, 100), "range 0-99");
  });
});

// ---------------------------------------------------------------------------
// 5. Range through the static server on a large media file
// ---------------------------------------------------------------------------

describe("Range on a large media file", () => {
  const source = () => content.media["big.mp4"]!;
  const SIZE = 51201;

  test("bytes=0-99 → 206 with an exact slice", async () => {
    const { res, body } = await get(`${sDefault.url}/mnt/big.mp4`, {
      headers: { range: "bytes=0-99" },
    });
    expect(res.status).toBe(206);
    expect(res.headers.get("content-range")).toBe(`bytes 0-99/${SIZE}`);
    expect(res.headers.get("content-length")).toBe("100");
    expect(res.headers.get("accept-ranges")).toBe("bytes");
    expect(res.headers.get("content-type")).toBe("video/mp4");
    expectBytes(body, source().slice(0, 100), "range 0-99");
  });

  test("bytes=100- → 206 to the end", async () => {
    const { res, body } = await get(`${sDefault.url}/mnt/big.mp4`, {
      headers: { range: "bytes=100-" },
    });
    expect(res.status).toBe(206);
    expect(res.headers.get("content-range")).toBe(`bytes 100-${SIZE - 1}/${SIZE}`);
    expect(res.headers.get("content-length")).toBe(String(SIZE - 100));
    expectBytes(body, source().slice(100), "range 100-");
  });

  test("bytes=-50 → 206 with the last 50 bytes", async () => {
    const { res, body } = await get(`${sDefault.url}/mnt/big.mp4`, {
      headers: { range: "bytes=-50" },
    });
    expect(res.status).toBe(206);
    expect(res.headers.get("content-range")).toBe(`bytes ${SIZE - 50}-${SIZE - 1}/${SIZE}`);
    expect(res.headers.get("content-length")).toBe("50");
    expectBytes(body, source().slice(SIZE - 50), "range -50");
  });

  test("a suffix larger than the file clamps to the whole file", async () => {
    const { res, body } = await get(`${sDefault.url}/mnt/big.mp4`, {
      headers: { range: "bytes=-999999" },
    });
    expect(res.status).toBe(206);
    expect(res.headers.get("content-range")).toBe(`bytes 0-${SIZE - 1}/${SIZE}`);
    expect(res.headers.get("content-length")).toBe(String(SIZE));
    expectBytes(body, source(), "range -999999");
  });

  test("bytes=0-0 → 206 with one byte", async () => {
    const { res, body } = await get(`${sDefault.url}/mnt/big.mp4`, {
      headers: { range: "bytes=0-0" },
    });
    expect(res.status).toBe(206);
    expect(res.headers.get("content-range")).toBe(`bytes 0-0/${SIZE}`);
    expect(res.headers.get("content-length")).toBe("1");
    expect(body.length).toBe(1);
    expect(body[0]).toBe(source()[0]!);
  });

  // unsatisfiable/invalid ranges all collapse to the same 416 shape
  const REJECTED = [
    "bytes=999999-",
    "bytes=abc",
    "bytes=5-2",
    "items=0-9",
    "bytes=5-2,999999-1000000", // multi-range with no satisfiable entry
  ];
  for (const range of REJECTED) {
    test(`${JSON.stringify(range)} → 416 with Content-Range: bytes */${SIZE}`, async () => {
      const { res, body } = await get(`${sDefault.url}/mnt/big.mp4`, {
        headers: { range },
      });
      expect(res.status).toBe(416);
      expect(res.headers.get("content-range")).toBe(`bytes */${SIZE}`);
      expect(res.headers.get("content-length")).toBe("0");
      expect(body.length).toBe(0);
      // B2 fixed: the 416 keeps the representation metadata prepared for the
      // 200/206 responses (Content-Type + Accept-Ranges, here also validators).
      expect(res.headers.get("accept-ranges")).toBe("bytes");
      expect(res.headers.get("content-type")).toBe("video/mp4");
    });
  }

  test("multipart-less multi-range serves the first satisfiable range", async () => {
    // F3 shipped as the documented single-range policy: RFC 9110 reserves 416
    // for a list with no satisfiable range, so `bytes=0-1,5-6` is a 206 for
    // 0-1 and no `multipart/byteranges` body is produced.
    const { res, body } = await get(`${sDefault.url}/mnt/big.mp4`, {
      headers: { range: "bytes=0-1,5-6" },
    });
    expect(res.status).toBe(206);
    expect(res.headers.get("content-range")).toBe(`bytes 0-1/${SIZE}`);
    expect(res.headers.get("content-length")).toBe("2");
    expect(res.headers.get("content-type")).toBe("video/mp4");
    expectBytes(body, source().slice(0, 2), "multi-range first entry");
  });

  test('Range: "Bytes=0-0" is accepted — the unit is case-insensitive', async () => {
    const { res, body } = await get(`${sDefault.url}/mnt/big.mp4`, {
      headers: { range: "Bytes=0-0" },
    });
    expect(res.status).toBe(206);
    expect(res.headers.get("content-range")).toBe(`bytes 0-0/${SIZE}`);
    expect(res.headers.get("content-length")).toBe("1");
    expect(body.length).toBe(1);
    expect(body[0]).toBe(source()[0]!);
  });

  test("If-Range with a stale validator serves the full 200", async () => {
    // 0.1.6 emits size+mtime validators on the large-file path, so If-Range is
    // now honoured: a mismatch answers the current representation in full.
    const { res, body } = await get(`${sDefault.url}/mnt/big.mp4`, {
      headers: { range: "bytes=0-9", "if-range": 'W/"deadbeef"' },
    });
    expect(res.status).toBe(200);
    expect(res.headers.get("content-range")).toBeNull();
    expect(res.headers.get("content-length")).toBe(String(SIZE));
    expectBytes(body, source(), "If-Range stale full body");
  });

  test("If-Range with the current ETag still yields 206", async () => {
    const etag = (await get(`${sDefault.url}/mnt/big.mp4`)).res.headers.get("etag")!;
    expect(etag).toMatch(ETAG_SHAPE);
    const { res, body } = await get(`${sDefault.url}/mnt/big.mp4`, {
      headers: { range: "bytes=0-9", "if-range": etag },
    });
    expect(res.status).toBe(206);
    expect(res.headers.get("content-range")).toBe(`bytes 0-9/${SIZE}`);
    expectBytes(body, source().slice(0, 10), "If-Range match slice");
  });

  test("Range works on the same large file through the catch-all as well", async () => {
    const { res, body } = await get(`${sDefault.url}/over.css`, {
      headers: { range: "bytes=10-19" },
    });
    expect(res.status).toBe(206);
    expect(res.headers.get("content-range")).toBe("bytes 10-19/51201");
    expectBytes(body, content.site["over.css"]!.slice(10, 20), "range 10-19");
  });
});

// ---------------------------------------------------------------------------
// 6. Caching and conditional requests
// ---------------------------------------------------------------------------

describe("caching and conditional requests", () => {
  test("ETag is a weak content hash and is stable across requests", async () => {
    const first = await get(`${sDefault.url}/mnt/pic.svg`);
    const etag = first.res.headers.get("etag");
    expect(etag).toMatch(ETAG_SHAPE);
    expect(etag!.startsWith('W/"')).toBe(true);

    const second = await get(`${sDefault.url}/mnt/pic.svg`);
    expect(second.res.headers.get("etag")).toBe(etag);
  });

  test("identical bytes in different files share the content-derived ETag", async () => {
    const a = await get(`${sDefault.url}/copy-a.css`);
    const b = await get(`${sDefault.url}/copy-b.css`);
    expect(a.res.headers.get("etag")).toMatch(ETAG_SHAPE);
    expect(b.res.headers.get("etag")).toBe(a.res.headers.get("etag"));
  });

  test("identical If-None-Match → 304 with validators kept and no body", async () => {
    const original = await get(`${sDefault.url}/exact.css`);
    const etag = original.res.headers.get("etag")!;
    const { res, body } = await get(`${sDefault.url}/exact.css`, {
      headers: { "if-none-match": etag },
    });
    expect(res.status).toBe(304);
    expect(body.length).toBe(0);
    expect(res.headers.get("etag")).toBe(etag);
    expect(res.headers.get("cache-control")).toBe(CACHE_CONTROL_SMALL);
    // NOTE: the 304 branch returns only ETag + Cache-Control, so representation
    // headers (`Content-Type`, `Content-Length`, `Accept-Ranges`) are dropped.
    expect(res.headers.get("content-type")).toBeNull();
    expect(res.headers.get("content-length")).toBeNull();
    expect(res.headers.get("accept-ranges")).toBeNull();
  });

  test("mismatched If-None-Match → 200 with the full body", async () => {
    const { res, body } = await get(`${sDefault.url}/exact.css`, {
      headers: { "if-none-match": 'W/"0000000000000000"' },
    });
    expect(res.status).toBe(200);
    expect(res.headers.get("content-length")).toBe("51200");
    expectBytes(body, content.site["exact.css"]!, "exact.css");
  });

  test("If-None-Match implements RFC 9110 matching (wildcard, list, weak compare)", async () => {
    const etag = (await get(`${sDefault.url}/exact.css`)).res.headers.get("etag")!;

    const wildcard = await get(`${sDefault.url}/exact.css`, {
      headers: { "if-none-match": "*" },
    });
    // B8 fixed — `*` matches any current representation.
    expect(wildcard.res.status).toBe(304);
    expect(wildcard.body.length).toBe(0);

    const list = await get(`${sDefault.url}/exact.css`, {
      headers: { "if-none-match": `"other", ${etag}` },
    });
    // B8 fixed — comma lists are parsed and any match wins.
    expect(list.res.status).toBe(304);
    expect(list.body.length).toBe(0);

    const strong = await get(`${sDefault.url}/exact.css`, {
      // Weak comparison ignores the `W/` prefix on the stored validator.
      headers: { "if-none-match": etag.replace(/^W\//, "") },
    });
    expect(strong.res.status).toBe(304);
    expect(strong.body.length).toBe(0);
  });

  test("large files emit size+mtime validators and answer 304", async () => {
    const large = await get(`${sDefault.url}/over.css`);
    const etag = large.res.headers.get("etag");
    expect(etag).toMatch(ETAG_SHAPE);
    expect(large.res.headers.get("cache-control")).toBe(CACHE_CONTROL_SMALL);

    const conditional = await get(`${sDefault.url}/over.css`, {
      headers: { "if-none-match": etag! },
    });
    expect(conditional.res.status).toBe(304);
    expect(conditional.body.length).toBe(0);
    expect(conditional.res.headers.get("etag")).toBe(etag);

    // A validator from a different representation does not match.
    const small = await get(`${sDefault.url}/exact.css`);
    const mismatch = await get(`${sDefault.url}/over.css`, {
      headers: { "if-none-match": small.res.headers.get("etag")! },
    });
    expect(mismatch.res.status).toBe(200);
    expect(mismatch.res.headers.get("etag")).toBe(etag);
  });

  test("If-Modified-Since is ignored: the static server is ETag-only", async () => {
    const { res } = await get(`${sDefault.url}/exact.css`, {
      headers: { "if-modified-since": "Wed, 21 Oct 2015 07:28:00 GMT" },
    });
    expect(res.status).toBe(200);
    // The cached Uint8Array path stores no mtime, so it emits no Last-Modified.
    expect(res.headers.get("last-modified")).toBeNull();

    // The large-file path does emit Last-Modified, but still does not evaluate
    // If-Modified-Since (only If-None-Match short-circuits).
    const large = await get(`${sDefault.url}/over.css`, {
      headers: { "if-modified-since": new Date().toUTCString() },
    });
    expect(large.res.status).toBe(200);
    expect(large.res.headers.get("last-modified")).not.toBeNull();
  });

  test("If-None-Match wins over Range on a small file (304, not 206)", async () => {
    const etag = (await get(`${sDefault.url}/exact.css`)).res.headers.get("etag")!;
    const { res, body } = await get(`${sDefault.url}/exact.css`, {
      headers: { "if-none-match": etag, range: "bytes=0-99" },
    });
    // RFC 9110 §13.1.3: If-None-Match is evaluated before Range.
    expect(res.status).toBe(304);
    expect(body.length).toBe(0);
  });

  test("If-None-Match with Range on a large file → 304 on a match, 206 otherwise", async () => {
    const etag = (await get(`${sDefault.url}/over.css`)).res.headers.get("etag")!;

    const match = await get(`${sDefault.url}/over.css`, {
      headers: { "if-none-match": etag, range: "bytes=0-99" },
    });
    expect(match.res.status).toBe(304);
    expect(match.body.length).toBe(0);

    const mismatch = await get(`${sDefault.url}/over.css`, {
      headers: { "if-none-match": 'W/"deadbeef"', range: "bytes=0-99" },
    });
    expect(mismatch.res.status).toBe(206);
    expect(mismatch.res.headers.get("content-range")).toBe("bytes 0-99/51201");
  });

  test("the 50 KB cache revalidates mtime+size and serves the edited bytes", async () => {
    const first = await get(`${sDefault.url}/stale-probe.css`);
    expect(first.res.status).toBe(200);
    const originalEtag = first.res.headers.get("etag");
    expectBytes(first.body, content.site["stale-probe.css"]!, "stale-probe first read");

    // Rewrite the file with different bytes of the same size and force a
    // distinct mtime so the size+mtime revalidation is deterministic.
    const rewritten = fill(1000, 200);
    await writeFile(join(SITE, "stale-probe.css"), rewritten);
    const bumped = new Date(Date.now() + 5_000);
    await utimes(join(SITE, "stale-probe.css"), bumped, bumped);

    const second = await get(`${sDefault.url}/stale-probe.css`);
    // B7 fixed — one cheap stat() per request detects the change, so the new
    // bytes and a fresh content-hash ETag are served immediately.
    expect(second.res.status).toBe(200);
    expect(second.res.headers.get("etag")).not.toBe(originalEtag!);
    expectBytes(second.body, rewritten, "stale-probe second read (fresh)");

    // The stale validator no longer matches: it falls through to a 200.
    const stale = await get(`${sDefault.url}/stale-probe.css`, {
      headers: { "if-none-match": originalEtag! },
    });
    expect(stale.res.status).toBe(200);
    expectBytes(stale.body, rewritten, "stale-probe stale validator");

    // Keep the shared fixture bytes in sync for any later assertion.
    content.site["stale-probe.css"] = rewritten;
  });

  test("staticFiles({ dev: true }) bypasses the 50 KB cache entirely", async () => {
    const before = await get(`${sDev.url}/fresh-dev.css`);
    expect(before.res.status).toBe(200);
    const first = fill(1000, 77);
    expectBytes(before.body, first, "dev first read");

    const rewritten = fill(1000, 12);
    await writeFile(join(SITE, "fresh-dev.css"), rewritten);
    const bumped = new Date(Date.now() + 10_000);
    await utimes(join(SITE, "fresh-dev.css"), bumped, bumped);

    const after = await get(`${sDev.url}/fresh-dev.css`);
    expect(after.res.status).toBe(200);
    expectBytes(after.body, rewritten, "dev second read (uncached)");
    expect(after.res.headers.get("etag")).not.toBe(before.res.headers.get("etag"));
  });

  test("large files are re-read from disk on every request", async () => {
    const first = await get(`${sDefault.url}/fresh-probe.css`);
    expectBytes(first.body, content.site["fresh-probe.css"]!, "fresh-probe first read");
    const firstEtag = first.res.headers.get("etag");

    const updated = fill(60000, 200);
    await writeFile(join(SITE, "fresh-probe.css"), updated);
    const bumped = new Date(Date.now() + 5_000);
    await utimes(join(SITE, "fresh-probe.css"), bumped, bumped);

    const second = await get(`${sDefault.url}/fresh-probe.css`);
    expect(second.res.headers.get("content-length")).toBe("60000");
    expectBytes(second.body, updated, "fresh-probe second read (fresh)");
    // The size+mtime ETag tracks the rewrite.
    expect(second.res.headers.get("etag")).not.toBe(firstEtag!);
    content.site["fresh-probe.css"] = updated;
  });
});

// ---------------------------------------------------------------------------
// 7. HEAD
// ---------------------------------------------------------------------------

describe("HEAD through staticFiles mounts", () => {
  test("HEAD on a large file keeps headers and drops the body", async () => {
    const { res, body } = await get(`${sDefault.url}/mnt/big.mp4`, { method: "HEAD" });
    expect(res.status).toBe(200);
    expect(body.length).toBe(0);
    expect(res.headers.get("content-length")).toBe("51201");
    expect(res.headers.get("content-type")).toBe("video/mp4");
    expect(res.headers.get("accept-ranges")).toBe("bytes");
  });

  test("HEAD on a cached small file keeps ETag and Cache-Control", async () => {
    const get1 = await get(`${sDefault.url}/mnt/pic.svg`);
    const { res, body } = await get(`${sDefault.url}/mnt/pic.svg`, { method: "HEAD" });
    expect(res.status).toBe(200);
    expect(body.length).toBe(0);
    expect(res.headers.get("content-length")).toBe(String(content.media["pic.svg"]!.length));
    expect(res.headers.get("content-type")).toBe("image/svg+xml");
    expect(res.headers.get("etag")).toBe(get1.res.headers.get("etag")!);
    expect(res.headers.get("cache-control")).toBe(CACHE_CONTROL_SMALL);
    expect(res.headers.get("accept-ranges")).toBe("none");
  });

  test("HEAD with Range returns the 206 headers and no body", async () => {
    const { res, body } = await get(`${sDefault.url}/mnt/big.mp4`, {
      method: "HEAD",
      headers: { range: "bytes=0-9" },
    });
    expect(res.status).toBe(206);
    expect(res.headers.get("content-range")).toBe("bytes 0-9/51201");
    expect(res.headers.get("content-length")).toBe("10");
    expect(body.length).toBe(0);
  });

  test("HEAD on a missing file → 404 with no body", async () => {
    const { res, body } = await get(`${sDefault.url}/mnt/missing.mp4`, { method: "HEAD" });
    expect(res.status).toBe(404);
    expect(body.length).toBe(0);
  });

  test("the GET-only catch-all route answers HEAD with 404", async () => {
    for (const path of ["/exact.css", "/over.css", "/health"]) {
      const { res, body } = await get(`${sDefault.url}${path}`, { method: "HEAD" });
      // NOTE: Rossa requires an explicit `head()` method; `get()` alone does
      // not answer HEAD, so a file route pair registered only for GET returns
      // res.null(404) before the static server ever runs.
      expect(res.status, path).toBe(404);
      expect(body.length, path).toBe(0);
      expect(res.headers.get("content-length"), path).toBe("0");
    }
  });

  test("the global staticFiles() mount answers HEAD with 200 and file headers", async () => {
    const { res, body } = await get(`${sGlobal.url}/site-only.css`, { method: "HEAD" });
    expect(res.status).toBe(200);
    expect(body.length).toBe(0);
    expect(res.headers.get("content-length")).toBe(String(content.site["site-only.css"]!.length));
    expect(res.headers.get("content-type")).toBe("text/css;charset=utf-8");
    expect(res.headers.get("etag")).toMatch(ETAG_SHAPE);
  });
});

// ---------------------------------------------------------------------------
// 8. Security / error shapes not already pinned by traversal.test.ts
// ---------------------------------------------------------------------------

describe("encoded names, error shapes and empty files", () => {
  test("percent-encoded space serves the file with that literal name", async () => {
    const { res, body } = await get(`${sDefault.url}/sp%20ace.css`);
    expect(res.status).toBe(200);
    expectBytes(body, content.site["sp ace.css"]!, "sp ace.css");
  });

  test("unicode filenames serve after URL decoding", async () => {
    const { res, body } = await get(`${sDefault.url}/h%C3%A9llo%20%E4%B8%96%E7%95%8C.css`);
    expect(res.status).toBe(200);
    expectBytes(body, content.site["héllo 世界.css"]!, "héllo 世界.css");
  });

  test("an encoded percent sign resolves once (100%25.css → 100%.css)", async () => {
    const { res, body } = await get(`${sDefault.url}/100%25.css`);
    expect(res.status).toBe(200);
    expectBytes(body, content.site["100%.css"]!, "100%.css");
  });

  test("malformed percent-encoding → 400 text/plain 'Bad Request'", async () => {
    const { res, text } = await get(`${sDefault.url}/%E0%A4%A.css`);
    expect(res.status).toBe(400);
    expect(res.headers.get("content-type")).toBe("text/plain; charset=utf-8");
    expect(res.headers.get("content-length")).toBe("11");
    expect(text).toBe("Bad Request");
  });

  test("a NUL byte in the decoded path → 400", async () => {
    const { res, text } = await get(`${sDefault.url}/a.css%00.png`);
    expect(res.status).toBe(400);
    expect(text).toBe("Bad Request");
  });

  test("malformed percent-encoding under a mount prefix falls through to routing", async () => {
    const { res, body } = await get(`${sDefault.url}/mnt/%E0%A4%A.mp4`);
    // NOTE: the guard decodes the whole pathname to test its prefix; when that
    // decode throws it calls the next handler instead of answering 400. The
    // catch-all then rejects the unconfigured `.mp4` with a 404.
    expect(res.status).toBe(404);
    expect(body.length).toBe(0);
  });

  test("a directory whose name looks like a file → 404, not an error", async () => {
    const { res, body, text } = await get(`${sDefault.url}/dir.css`);
    expect(res.status).toBe(404);
    expect(body.length).toBe(0);
    expect(text).toBe("");
  });

  test("missing files → 404 with an empty body and no representation headers", async () => {
    for (const path of ["/missing.css", "/mnt/missing.mp4", "/nope/here.css"]) {
      const { res, body } = await get(`${sDefault.url}${path}`);
      expect(res.status, path).toBe(404);
      expect(body.length, path).toBe(0);
      expect(res.headers.get("content-type"), path).toBeNull();
      expect(res.headers.get("content-length"), path).toBe("0");
      expect(res.headers.get("etag"), path).toBeNull();
    }
  });

  test("an empty file → 200, ETag present, Content-Length 0", async () => {
    const { res, body } = await get(`${sDefault.url}/empty.txt`);
    expect(res.status).toBe(200);
    expect(res.headers.get("content-length")).toBe("0");
    expect(res.headers.get("content-type")).toBe("text/plain;charset=utf-8");
    expect(res.headers.get("etag")).toMatch(ETAG_SHAPE);
    expect(res.headers.get("cache-control")).toBe(CACHE_CONTROL_SMALL);
    expect(body.length).toBe(0);

    const mounted = await get(`${sDefault.url}/mnt/empty.txt`);
    expect(mounted.res.status).toBe(200);
    expect(mounted.res.headers.get("content-length")).toBe("0");
  });

  test("a root escape → 403 text/plain 'Forbidden' (not JSON)", async () => {
    const { res, text } = await get(`${sDefault.url}/..%2fprobe-secret.css`);
    expect(res.status).toBe(403);
    // NOTE: the brief for this suite assumed a JSON error body; the shipped
    // code calls res.error(403, "Forbidden"), which renders text/plain.
    expect(res.headers.get("content-type")).toBe("text/plain; charset=utf-8");
    expect(res.headers.get("content-length")).toBe("9");
    expect(text).toBe("Forbidden");
  });

  test("a root escape under a mount prefix is also 403 'Forbidden'", async () => {
    const { res, text } = await get(`${sDefault.url}/mnt/..%2fprobe-secret.txt`);
    expect(res.status).toBe(403);
    expect(text).toBe("Forbidden");
  });

  test("POST under a mount prefix is not intercepted by the guard", async () => {
    const { res, body } = await get(`${sDefault.url}/mnt/over.css`, { method: "POST" });
    expect(res.status).toBe(404);
    expect(body.length).toBe(0);
    expect(res.headers.get("accept-ranges")).toBeNull();
  });

  test("the mount prefix is segment-aware and does not swallow lookalike paths", async () => {
    // /mediafoo/* is outside the /mnt prefix, so the catch-all serves it from
    // the app root — proven by serving a file that exists only in `site/`.
    const lookalike = await get(`${sDefault.url}/mediafoo/pic.svg`);
    expect(lookalike.res.status).toBe(200);
    expectBytes(lookalike.body, content.site["mediafoo/pic.svg"]!, "site mediafoo/pic.svg");

    // /mediafoo/big.mp4 only exists under media/, which the mount does not
    // reach: the catch-all cannot serve `.mp4` on this app → 404.
    const gated = await get(`${sDefault.url}/mediafoo/big.mp4`);
    expect(gated.res.status).toBe(404);
  });

  test("non-file paths under the mount prefix fall through to routes", async () => {
    const { res, text } = await get(`${sDefault.url}/mnt/info`);
    expect(res.status).toBe(200);
    expect(text).toBe('{"mount":"info"}');
    expect(res.headers.get("content-type")).toBe("application/json; charset=utf-8");
  });

  test("a bare mount prefix serves no directory listing", async () => {
    for (const path of ["/mnt", "/mnt/"]) {
      const { res, body } = await get(`${sDefault.url}${path}`);
      expect(res.status, path).toBe(404);
      expect(body.length, path).toBe(0);
    }
  });

  test("the global staticFiles() mount serves before routing", async () => {
    const file = await get(`${sGlobal.url}/site-only.css`);
    expect(file.res.status).toBe(200);
    expectBytes(file.body, content.site["site-only.css"]!, "global mount site-only.css");

    const route = await get(`${sGlobal.url}/health`);
    expect(route.res.status).toBe(200);
    expect(route.text).toBe('{"ok":true}');

    const missing = await get(`${sGlobal.url}/missing.css`);
    expect(missing.res.status).toBe(404);
    expect(missing.body.length).toBe(0);
  });
});

// ---------------------------------------------------------------------------
// 9. Concurrency
// ---------------------------------------------------------------------------

describe("concurrent range and full reads", () => {
  test("20 parallel mixed GET/Range requests return independent, correct bodies", async () => {
    const source = content.media["big.mp4"]!;
    const requests = Array.from({ length: 20 }, (_, index) => {
      const ranged = index % 2 === 0;
      return (async () => {
        const headers: Record<string, string> = ranged
          ? { range: `bytes=${index}-${index + 9}` }
          : {};
        const { res, body } = await get(`${sDefault.url}/mnt/big.mp4`, { headers });
        const expected = ranged ? source.slice(index, index + 10) : source;
        if (ranged) {
          expect(res.status, `#${index}`).toBe(206);
          expect(res.headers.get("content-range"), `#${index}`).toBe(
            `bytes ${index}-${index + 9}/51201`,
          );
        } else {
          expect(res.status, `#${index}`).toBe(200);
          expect(res.headers.get("content-length"), `#${index}`).toBe("51201");
        }
        expectBytes(body, expected, `concurrent #${index}`);
      })();
    });

    await Promise.all(requests);
  });
});

// ---------------------------------------------------------------------------
// 10. Default Encoding ("br") vs the static transport
// ---------------------------------------------------------------------------

describe("default Encoding (br) interaction with static files", () => {
  // These probes bypass fetch's automatic decompression to observe the bytes
  // on the wire. They use the app with rossa's default `Encoding: "br"`.
  const source = () => content.media["over.css"]!;

  test("a full static response is brotli-encoded and Content-Length follows the encoded body", async () => {
    const out = await rawRequest(sDefaultEncoding.port, "/over.css", {
      "Accept-Encoding": "br",
    });
    expect(out.status).toBe(200);
    expect(out.headers["content-encoding"]).toBe("br");
    expect(Number(out.headers["content-length"])).toBe(out.body.length);
    expect(out.body.length).toBeLessThan(source().length);
    // The encoded body is valid brotli and decodes to the file.
    expect(Buffer.compare(brotliDecompressSync(out.body), Buffer.from(source()))).toBe(0);
    // B6 fixed — the negotiated full response advertises `Vary:
    // Accept-Encoding`, so shared caches cannot hand a br body to a client that
    // never offered it.
    expect(out.headers["accept-ranges"]).toBe("bytes");
    expect(out.headers.vary).toBe("Accept-Encoding");
  });

  test("a Range response is identity-encoded and returns the raw slice", async () => {
    const out = await rawRequest(sDefaultEncoding.port, "/over.css", {
      Range: "bytes=0-99",
      "Accept-Encoding": "br",
    });
    expect(out.status).toBe(206);
    expect(out.headers["content-range"]).toBe("bytes 0-99/51201");
    expect(out.headers["content-length"]).toBe("100");
    // B1 fixed — the range branch strips Content-Encoding, so the slice is
    // advertised (and served) as identity bytes.
    expect(out.headers["content-encoding"]).toBeUndefined();
    expect(out.headers.vary).toBeUndefined();
    expectBytes(out.body, source().slice(0, 100), "identity 206 body");
  });

  test("Accept-Encoding: identity bypasses compression and returns the exact file", async () => {
    const out = await rawRequest(sDefaultEncoding.port, "/over.css", {
      "Accept-Encoding": "identity",
    });
    expect(out.status).toBe(200);
    expect(out.headers["content-encoding"]).toBeUndefined();
    // B6 — Vary is emitted whenever an encoding is configured, even when
    // negotiation chose identity.
    expect(out.headers.vary).toBe("Accept-Encoding");
    expect(out.headers["content-length"]).toBe(String(source().length));
    expectBytes(out.body, source(), "identity full body");

    const ranged = await rawRequest(sDefaultEncoding.port, "/over.css", {
      "Accept-Encoding": "identity",
      Range: "bytes=0-99",
    });
    expect(ranged.status).toBe(206);
    expect(ranged.headers["content-encoding"]).toBeUndefined();
    expectBytes(ranged.body, source().slice(0, 100), "identity 206 body");
  });

  test("a request without Accept-Encoding gets an uncompressed body", async () => {
    const out = await rawRequest(sDefaultEncoding.port, "/over.css", {});
    expect(out.status).toBe(200);
    expect(out.headers["content-encoding"]).toBeUndefined();
    expect(out.headers["content-length"]).toBe(String(source().length));
    expectBytes(out.body, source(), "no Accept-Encoding body");
  });

  test("a static 304 on an encoding-configured app also varies by Accept-Encoding", async () => {
    const first = await defaultEncodingApp.test(
      new Request("http://localhost/over.css", {
        headers: { "accept-encoding": "identity" },
      }),
    );
    const etag = first.headers.get("etag");
    expect(etag).toMatch(ETAG_SHAPE);

    const notModified = await defaultEncodingApp.test(
      new Request("http://localhost/over.css", {
        headers: { "accept-encoding": "br", "if-none-match": etag! },
      }),
    );
    expect(notModified.status).toBe(304);
    // B6 fixed — the 304 repeats the Vary the 200 would have sent.
    expect(notModified.headers.get("vary")).toBe("Accept-Encoding");
    expect(new Uint8Array(await notModified.arrayBuffer()).byteLength).toBe(0);
  });

  test("media containers are compressed too, despite already being compressed formats", async () => {
    const mp4 = await rawRequest(sDefaultEncoding.port, "/big.mp4", {
      "Accept-Encoding": "br",
    });
    expect(mp4.status).toBe(200);
    expect(mp4.headers["content-encoding"]).toBe("br");
    expect(mp4.headers["content-type"]).toBe("video/mp4");
    expect(Number(mp4.headers["content-length"])).toBe(mp4.body.length);
    expect(
      Buffer.compare(brotliDecompressSync(mp4.body), Buffer.from(content.media["big.mp4"]!)),
    ).toBe(0);
    // Full responses are still compressed for every content type; ranges are
    // always identity-encoded, so a 206 on the same file is a byte-exact slice
    // of the on-disk representation (see the B1 cross-path block below).
  });
});

// ---------------------------------------------------------------------------
// 11. Range + Content-Encoding on *both* static paths (B1, cross-path pin)
// ---------------------------------------------------------------------------

/**
 * B1 (`rossa-bug.md`) pinned the same defect at the `res.file()` level. These
 * cases prove the 0.1.6 fix reaches every `res.fileServer()` caller: the range
 * branch strips the negotiated encoding before answering, so neither the
 * `res.file()` catch-all nor a `staticFiles()` mount can advertise a
 * `Content-Encoding` over a raw slice.
 *
 * Both a framework-level probe (`Rossa#test`) and a wire-level probe (raw
 * socket, no `fetch` decompression) are used, plus the healthy
 * `Accept-Encoding: identity` control so the Range matrix above stays
 * meaningful.
 */
describe("static Range responses are identity-encoded (B1 cross-path)", () => {
  const overCss = () => content.media["over.css"]!;
  const bigMp4 = () => content.media["big.mp4"]!;

  const decodesAsBrotli = (body: Uint8Array): boolean => {
    try {
      brotliDecompressSync(body);
      return true;
    } catch {
      return false;
    }
  };
  const decodesAsGzip = (body: Uint8Array): boolean => {
    try {
      gunzipSync(body);
      return true;
    } catch {
      return false;
    }
  };

  test("framework-level: the catch-all 206 has no Content-Encoding", async () => {
    const request = new Request("http://localhost/over.css", {
      headers: { "accept-encoding": "br", range: "bytes=0-99" },
    });
    const res = await defaultEncodingApp.test(request);
    expect(res.status).toBe(206);
    expect(res.headers.get("content-range")).toBe("bytes 0-99/51201");
    expect(res.headers.get("content-length")).toBe("100");
    // B1 fixed — the range branch deletes the negotiated Content-Encoding.
    expect(res.headers.get("content-encoding")).toBeNull();
    const body = new Uint8Array(await res.arrayBuffer());
    expectBytes(body, overCss().slice(0, 100), "test() catch-all 206 body");
    expect(decodesAsBrotli(body), "206 body is not brotli").toBe(false);
  });

  test("framework-level: the staticFiles mount 206 has no Content-Encoding", async () => {
    const request = new Request("http://localhost/mnt/big.mp4", {
      headers: { "accept-encoding": "br", range: "bytes=0-99" },
    });
    const res = await defaultEncodingApp.test(request);
    expect(res.status).toBe(206);
    expect(res.headers.get("content-range")).toBe("bytes 0-99/51201");
    expect(res.headers.get("content-type")).toBe("video/mp4");
    expect(res.headers.get("content-encoding")).toBeNull();
    const body = new Uint8Array(await res.arrayBuffer());
    expectBytes(body, bigMp4().slice(0, 100), "test() mount 206 body");
    expect(decodesAsBrotli(body), "206 body is not brotli").toBe(false);
  });

  test("framework-level: an explicit gzip encoding is also stripped from a 206", async () => {
    const request = new Request("http://localhost/over.css", {
      headers: { "accept-encoding": "gzip", range: "bytes=0-99" },
    });
    const res = await defaultEncodingApp.test(request, "gzip");
    expect(res.status).toBe(206);
    expect(res.headers.get("content-encoding")).toBeNull();
    const body = new Uint8Array(await res.arrayBuffer());
    expectBytes(body, overCss().slice(0, 100), "test() gzip 206 body");
    // The slice is the file itself — neither a gzip member nor brotli.
    expect(decodesAsGzip(body), "206 body is not gzip").toBe(false);
  });

  test("framework-level healthy control: identity yields clean 206 slices on both paths", async () => {
    const catchAll = await defaultEncodingApp.test(
      new Request("http://localhost/over.css", {
        headers: { "accept-encoding": "identity", range: "bytes=0-99" },
      }),
    );
    expect(catchAll.status).toBe(206);
    expect(catchAll.headers.get("content-encoding")).toBeNull();
    expectBytes(
      new Uint8Array(await catchAll.arrayBuffer()),
      overCss().slice(0, 100),
      "identity catch-all 206 body",
    );

    const mounted = await defaultEncodingApp.test(
      new Request("http://localhost/mnt/big.mp4", {
        headers: { "accept-encoding": "identity", range: "bytes=100-" },
      }),
    );
    expect(mounted.status).toBe(206);
    expect(mounted.headers.get("content-encoding")).toBeNull();
    expectBytes(
      new Uint8Array(await mounted.arrayBuffer()),
      bigMp4().slice(100),
      "identity mount 206 body",
    );

    // A request that never advertises any encoding also stays raw.
    const none = await defaultEncodingApp.test(
      new Request("http://localhost/over.css", {
        headers: { range: "bytes=0-9" },
      }),
    );
    expect(none.status).toBe(206);
    expect(none.headers.get("content-encoding")).toBeNull();
  });

  test("wire-level: a gzip Range request through the catch-all round-trips", async () => {
    const out = await rawRequest(sDefaultEncoding.port, "/over.css", {
      Range: "bytes=0-99",
      "Accept-Encoding": "gzip",
    });
    expect(out.status).toBe(206);
    expect(out.headers["content-encoding"]).toBeUndefined();
    expect(out.headers["content-length"]).toBe("100");
    expectBytes(out.body, overCss().slice(0, 100), "wire gzip catch-all 206 body");
    expect(decodesAsGzip(out.body), "wire 206 body is a raw slice").toBe(false);

    // fetch honours Accept-Encoding automatically; with B1 fixed it must not
    // raise ZlibError while reading the body.
    const res = await fetch(`${sDefaultEncoding.url}/over.css`, {
      headers: { "accept-encoding": "gzip", range: "bytes=0-99" },
    });
    expect(res.status).toBe(206);
    expectBytes(new Uint8Array(await res.arrayBuffer()), overCss().slice(0, 100), "fetch gzip 206");
  });

  test("wire-level: a br Range request through the mount round-trips", async () => {
    const out = await rawRequest(sDefaultEncoding.port, "/mnt/big.mp4", {
      Range: "bytes=0-99",
      "Accept-Encoding": "br",
    });
    expect(out.status).toBe(206);
    expect(out.headers["content-encoding"]).toBeUndefined();
    expect(out.headers["content-length"]).toBe("100");
    expectBytes(out.body, bigMp4().slice(0, 100), "wire br mount 206 body");
    expect(decodesAsBrotli(out.body), "wire 206 body is a raw slice").toBe(false);

    const res = await fetch(`${sDefaultEncoding.url}/mnt/big.mp4`, {
      headers: { "accept-encoding": "br", range: "bytes=0-99" },
    });
    expect(res.status).toBe(206);
    expectBytes(new Uint8Array(await res.arrayBuffer()), bigMp4().slice(0, 100), "fetch br 206");
  });

  test("wire-level healthy control: identity serves clean 206 slices on both paths", async () => {
    const catchAll = await rawRequest(sDefaultEncoding.port, "/over.css", {
      Range: "bytes=0-99",
      "Accept-Encoding": "identity",
    });
    expect(catchAll.status).toBe(206);
    expect(catchAll.headers["content-encoding"]).toBeUndefined();
    expectBytes(catchAll.body, overCss().slice(0, 100), "identity wire catch-all");

    const mounted = await rawRequest(sDefaultEncoding.port, "/mnt/big.mp4", {
      Range: "bytes=0-99",
      "Accept-Encoding": "identity",
    });
    expect(mounted.status).toBe(206);
    expect(mounted.headers["content-encoding"]).toBeUndefined();
    expectBytes(mounted.body, bigMp4().slice(0, 100), "identity wire mount");
  });

  test("the small cached path keeps ignoring Range and compresses the whole body", async () => {
    // `/pic.svg` is small, so it takes the Uint8Array (no-Range) branch: Range
    // is ignored, the full file is returned (200) and the compressor does run —
    // the encoded body decodes to the entire file. B1 only affected the
    // BunFile range branch; this Uint8Array path was already sound.
    const source = content.media["pic.svg"]!;
    const out = await rawRequest(sDefaultEncoding.port, "/pic.svg", {
      Range: "bytes=0-9",
      "Accept-Encoding": "br",
    });
    expect(out.status).toBe(200);
    expect(out.headers["content-encoding"]).toBe("br");
    expect(out.headers.vary).toBe("Accept-Encoding");
    expect(Number(out.headers["content-length"])).toBe(out.body.length);
    expect(out.headers["content-range"]).toBeUndefined();
    expect(Buffer.compare(brotliDecompressSync(out.body), Buffer.from(source))).toBe(0);

    // Identity control: full body, no Content-Encoding.
    const plain = await rawRequest(sDefaultEncoding.port, "/pic.svg", {
      Range: "bytes=0-9",
      "Accept-Encoding": "identity",
    });
    expect(plain.status).toBe(200);
    expect(plain.headers["content-encoding"]).toBeUndefined();
    expectBytes(plain.body, source, "identity small full body");
  });
});
