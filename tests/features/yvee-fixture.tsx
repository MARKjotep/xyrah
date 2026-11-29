/** @jsxImportSource yvee */
/**
 * Yvee feature-verification fixture (SSR only; no DOM).
 *
 * Routes stay intentionally tiny: each probe renders one page and inspects the
 * emitted markup or the `withStatus` result. Browser-only behavior (client head
 * writer, hydration) is deferred to the P7 Playwright suite in the report.
 */

import { Page, Yvee, paramsGuard, route, use } from "yvee";

@route("/")
class HomePage extends Page {
  body() {
    return <p>features-home</p>;
  }
}

@route("/about")
class AboutPage extends Page {
  body() {
    return <p>features-about</p>;
  }
}

@route("/guard/:param")
@use(paramsGuard({ param: (value: string) => value === "ok" }))
class GuardedPage extends Page {
  body() {
    return <p>features-guarded</p>;
  }
}

/** Relative/absolute head link values from the feature request. */
const HEAD_LINKS = [
  { rel: "icon", href: "./static/favicon.svg" },
  { rel: "icon", href: "../static/logo.svg" },
  { rel: "icon", href: "/static/absolute.ico" },
  { rel: "icon", href: "https://cdn.example.test/a.svg" },
  { rel: "icon", href: "//cdn.example.test/b.svg" },
  { rel: "icon", href: "#icon" },
  { rel: "icon", href: "" },
] as const;

export interface YveeFeatureAppOptions {
  base?: string;
  /** Attach the relative/absolute link set from the feature request. */
  links?: boolean;
}

/** Build a fresh Yvee app for one SSR probe. */
export function makeYveeFeatureApp(options: YveeFeatureAppOptions = {}): Yvee {
  const app = new Yvee(options.base === undefined ? {} : { base: options.base });
  if (options.links !== false) app.head({ link: HEAD_LINKS.map((link) => ({ ...link })) });
  app.register(HomePage, AboutPage, GuardedPage);
  return app;
}

/**
 * App whose only head link uses a `data:` URL. Rendered separately because
 * Yvee's attribute sanitizer rejects `data:` on `<link href>` before the asset
 * resolution question can even be asked.
 */
export function makeYveeDataLinkApp(): Yvee {
  const app = new Yvee();
  app.head({ link: [{ rel: "icon", href: "data:image/svg+xml,<svg></svg>" }] });
  app.register(HomePage);
  return app;
}

export type { Page };
