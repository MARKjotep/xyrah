/**
 * Minimal HTML assertions/extraction for SSR responses.
 *
 * All helpers are throw-based (no `bun:test` import) so they work from any
 * runner and fail with page context instead of a bare `false`.
 */

/** Assert a response status, including body context on failure. */
export function expectStatus(res: Response, status: number): void {
  if (res.status === status) return;
  throw new Error(
    `Expected HTTP ${status} but got ${res.status} (${res.statusText}) for ${res.url || "response"}.`,
  );
}

function attr(tag: string, name: string): string | null {
  const quoted = new RegExp(`\\b${name}\\s*=\\s*("([^"]*)"|'([^']*)')`, "i").exec(tag);
  if (quoted) return quoted[2] ?? quoted[3] ?? "";
  const unquoted = new RegExp(`\\b${name}\\s*=\\s*([^\\s"'=<>\`]+)`, "i").exec(tag);
  return unquoted ? unquoted[1] : null;
}

/** Extract `<base href>` from an HTML document, or `null` when absent. */
export function getBaseHref(html: string): string | null {
  for (const match of html.matchAll(/<base\b[^>]*>/gi)) {
    const href = attr(match[0], "href");
    if (href !== null) return href;
  }
  return null;
}

/** Stylesheet `<link href>` values, in document order. */
export function collectLinks(html: string): string[] {
  const links: string[] = [];
  for (const match of html.matchAll(/<link\b[^>]*>/gi)) {
    const rel = attr(match[0], "rel");
    if (!rel) continue;
    if (!rel.toLowerCase().split(/\s+/).includes("stylesheet")) continue;
    const href = attr(match[0], "href");
    if (href !== null) links.push(href);
  }
  return links;
}

/**
 * Stylesheet `<link href>` values resolved against the document's `<base href>`
 * (default `/`), returned as root-relative pathnames.
 *
 * Page-head links are emitted as bundle-relative values (`./pages/home/home.css`)
 * and rely on `<base href="/">`; resolve them before comparing to public URLs.
 */
export function resolvedLinks(html: string): string[] {
  const base = new URL(getBaseHref(html) ?? "/", "http://html.test/");
  return collectLinks(html).map((href) => new URL(href, base).pathname);
}

/** External `<script src>` values, in document order. */
export function collectScripts(html: string): string[] {
  const scripts: string[] = [];
  for (const match of html.matchAll(/<script\b[^>]*>/gi)) {
    const src = attr(match[0], "src");
    if (src !== null) scripts.push(src);
  }
  return scripts;
}

function snippet(html: string, text: string): string {
  const index = html.indexOf(text);
  if (index >= 0) {
    return html.slice(Math.max(0, index - 120), index + text.length + 120);
  }
  return html.slice(0, 600);
}

/**
 * Assert an HTML marker (visible text, class, attribute…) is present.
 * Throws with a nearby snippet of the document on failure.
 */
export function expectMarker(html: string, text: string): void {
  if (html.includes(text)) return;
  throw new Error(
    `Expected HTML marker ${JSON.stringify(text)} to be present, but it was not found. ` +
      `Document length: ${html.length}. Nearby HTML:\n${snippet(html, text)}`,
  );
}
