/**
 * Cookie-jar `fetch` client for in-process fixture servers.
 *
 * - Captures every `Set-Cookie` from a response (including redirects, since
 *   `redirect` defaults to `"manual"`).
 * - Replays the jar as a single `Cookie` header on later requests.
 * - Returns the raw `Response` with a `setCookies` array attached for
 *   flag-level assertions.
 *
 * Plain HTTP only: in-process fixtures never use TLS.
 */

/** Raw `Response` augmented with the cookies this response set. */
export type ClientResponse = Response & { setCookies: string[] };

export interface RequestOptions {
  /** Extra request headers; an explicit `Cookie` header overrides the jar. */
  headers?: HeadersInit;
  /**
   * Request body. Plain objects/arrays are JSON-encoded with
   * `content-type: application/json`; strings, `FormData`, `URLSearchParams`,
   * `Blob`, buffers, streams, and `ArrayBuffer` views are sent as-is.
   */
  body?: unknown;
  redirect?: RequestRedirect;
  signal?: AbortSignal;
}

export interface TestClient {
  /** Cookie jar: name → value. Mutated in place as responses arrive. */
  cookies: Map<string, string>;
  get(path: string, opts?: Omit<RequestOptions, "body">): Promise<ClientResponse>;
  post(path: string, body?: unknown, opts?: Omit<RequestOptions, "body">): Promise<ClientResponse>;
  request(method: string, path: string, opts?: RequestOptions): Promise<ClientResponse>;
}

function isBodyInit(value: unknown): boolean {
  return (
    typeof value === "string" ||
    value instanceof FormData ||
    value instanceof URLSearchParams ||
    value instanceof Blob ||
    value instanceof ArrayBuffer ||
    ArrayBuffer.isView(value) ||
    value instanceof ReadableStream
  );
}

function encodeBody(body: unknown): { body?: BodyInit; headers: Record<string, string> } {
  if (body === undefined || body === null) return { headers: {} };
  if (isBodyInit(body)) return { body: body as BodyInit, headers: {} };
  return {
    body: JSON.stringify(body),
    headers: { "content-type": "application/json" },
  };
}

function readSetCookies(headers: Headers): string[] {
  const getSetCookie = (headers as Headers & { getSetCookie?: () => string[] }).getSetCookie;
  if (typeof getSetCookie === "function") {
    const list = getSetCookie.call(headers);
    if (Array.isArray(list)) return list;
  }
  const combined = headers.get("set-cookie");
  if (!combined) return [];
  // Fallback only: splitting on commas is imprecise for Expires dates, which is
  // exactly why Bun's getSetCookie() path above is preferred.
  return combined.split(/,(?=[^;,]+=)/g).map((part) => part.trim());
}

function applyCookie(jar: Map<string, string>, raw: string): void {
  const [pair] = raw.split(";", 1);
  const eq = pair.indexOf("=");
  if (eq < 0) return;
  const name = pair.slice(0, eq).trim();
  const value = pair.slice(eq + 1).trim();
  if (!name) return;

  const attrs = raw
    .slice(pair.length)
    .split(";")
    .map((attr) => attr.trim().toLowerCase());
  const maxAge = attrs.find((attr) => attr.startsWith("max-age="));
  const expired =
    (maxAge !== undefined && Number(maxAge.slice("max-age=".length)) <= 0) ||
    value === "";

  if (expired) jar.delete(name);
  else jar.set(name, value);
}

function cookieHeader(jar: Map<string, string>): string | undefined {
  if (jar.size === 0) return undefined;
  return [...jar].map(([name, value]) => `${name}=${value}`).join("; ");
}

/** Build a stateful client bound to one server origin. */
export function makeClient(baseUrl: string): TestClient {
  const cookies = new Map<string, string>();

  async function request(
    method: string,
    path: string,
    opts: RequestOptions = {},
  ): Promise<ClientResponse> {
    const url = new URL(path, baseUrl);
    const headers = new Headers(opts.headers);
    const jarHeader = cookieHeader(cookies);
    if (jarHeader !== undefined && !headers.has("cookie")) {
      headers.set("cookie", jarHeader);
    }

    const encoded = encodeBody(opts.body);
    if (encoded.body !== undefined) {
      for (const [name, value] of Object.entries(encoded.headers)) {
        if (!headers.has(name)) headers.set(name, value);
      }
    }

    const res = await fetch(url, {
      method,
      headers,
      body: encoded.body,
      redirect: opts.redirect ?? "manual",
      signal: opts.signal,
    });

    const setCookies = readSetCookies(res.headers);
    for (const raw of setCookies) applyCookie(cookies, raw);

    Object.defineProperty(res, "setCookies", {
      value: setCookies,
      enumerable: false,
      configurable: true,
    });

    return res as ClientResponse;
  }

  return {
    cookies,
    request,
    get(path, opts) {
      return request("GET", path, opts);
    },
    post(path, body, opts) {
      return request("POST", path, { ...opts, body });
    },
  };
}
