import { expect, test, type Page } from "@playwright/test";

/**
 * Browser layer — SSR request data reconciliation on `/lab/data`.
 *
 * The server handler renders the page through `App.withStatus({ data })`, so the
 * delivered document already contains `<script id="ssr">` plus a
 * `data-mode="reconciled"` view. Hydration keeps that data. A client-side route
 * change has no fresh server render, so returning to the page shows the local
 * branch (`data-mode="local"`); a full reload reconciles again.
 */

const DATA = "/lab/data";
const OTHER_LAB = "/lab/hydration";

/** Click a real shell link; open the Lab <details> menu when it is closed. */
async function clientNav(page: Page, href: string): Promise<void> {
  const link = page.locator(`.app-siteNav a[href="${href}"]`);
  if (!(await link.isVisible())) {
    await page.locator(".app-siteNav summary").click();
  }
  await link.click();
}

function payloadOf(html: string): Record<string, unknown> {
  const match = /<script type="application\/json" id="ssr">([\s\S]*?)<\/script>/.exec(html);
  if (!match) throw new Error('No <script id="ssr"> payload in the document.');
  return JSON.parse(match[1] ?? "") as Record<string, unknown>;
}

test.describe("data lab", () => {
  test("the server HTML carries reconciled data and the id=ssr payload", async ({ page }) => {
    // Block the client bundle so this test observes the server document only.
    await page.route("**/index.js", (route) => route.abort());

    const response = await page.goto(DATA, { waitUntil: "domcontentloaded" });
    expect(response?.status()).toBe(200);

    const html = (await response?.text()) ?? "";
    const payload = payloadOf(html);

    expect(payload.source).toBe("server");
    expect(typeof payload.servedAt).toBe("string");
    expect(payload.items).toEqual(["server item 1", "server item 2"]);
    expect(html).toContain('data-mode="reconciled"');
    expect(html).toContain(`>${payload.servedAt as string}<`);

    // The view renders from that same server data before hydration.
    await expect(page.getByTestId("data-mode")).toHaveAttribute("data-mode", "reconciled");
    await expect(page.getByTestId("data-mode")).toHaveText("reconciled");
    await expect(page.getByTestId("data-source")).toHaveText("server");
    await expect(page.getByTestId("data-served-at")).toHaveText(payload.servedAt as string);
    await expect(page.getByTestId("data-items").locator("li")).toHaveText([
      "server item 1",
      "server item 2",
    ]);
  });

  test("hydration reconciles the payload without client refetching", async ({ page }) => {
    const response = await page.goto(DATA, { waitUntil: "networkidle" });
    expect(response?.status()).toBe(200);

    const servedAt = payloadOf((await response?.text()) ?? "").servedAt as string;

    await expect(page).toHaveTitle("Data lab · markjotep");
    await expect(page.getByTestId("data-mode")).toHaveAttribute("data-mode", "reconciled");
    await expect(page.getByTestId("data-served-at")).toHaveText(servedAt);
    await expect(page.getByTestId("data-items").locator("li")).toHaveText([
      "server item 1",
      "server item 2",
    ]);
  });

  test("client navigation away and back shows the local branch", async ({ page }) => {
    await page.goto(DATA, { waitUntil: "networkidle" });
    await expect(page.getByTestId("data-mode")).toHaveAttribute("data-mode", "reconciled");

    // A sentinel on `window` only survives same-document navigation.
    await page.evaluate(() => {
      (window as unknown as { __dataLabSentinel?: string }).__dataLabSentinel = "alive";
    });

    await clientNav(page, OTHER_LAB);
    await expect(page).toHaveURL(/\/lab\/hydration$/);
    await expect(page.getByTestId("hydration-count")).toHaveText("0");

    await clientNav(page, DATA);
    await expect(page).toHaveURL(/\/lab\/data$/);
    await expect(page.getByTestId("data-mode")).toHaveAttribute("data-mode", "local");
    await expect(page.getByTestId("data-mode")).toHaveText("local");
    await expect(page.getByTestId("data-source")).toHaveText("local");
    await expect(page.getByTestId("data-items").locator("li")).toHaveText([
      "local item 1",
      "local item 2",
    ]);

    const sentinel = await page.evaluate(
      () => (window as unknown as { __dataLabSentinel?: string }).__dataLabSentinel,
    );
    expect(sentinel).toBe("alive");
  });

  test("a full reload after client navigation reconciles a fresh server payload", async ({
    page,
  }) => {
    await page.goto(DATA, { waitUntil: "networkidle" });
    await clientNav(page, OTHER_LAB);
    await clientNav(page, DATA);
    await expect(page.getByTestId("data-mode")).toHaveAttribute("data-mode", "local");

    const response = await page.reload({ waitUntil: "networkidle" });
    expect(response?.status()).toBe(200);

    const payload = payloadOf((await response?.text()) ?? "");
    await expect(page.getByTestId("data-mode")).toHaveAttribute("data-mode", "reconciled");
    await expect(page.getByTestId("data-served-at")).toHaveText(payload.servedAt as string);
  });

  test("other lab pages are unaffected", async ({ page }) => {
    const response = await page.goto(OTHER_LAB, { waitUntil: "networkidle" });
    expect(response?.status()).toBe(200);

    await expect(page).toHaveTitle("Hydration lab · markjotep");
    await expect(page.getByTestId("hydration-count")).toHaveText("0");
    await expect(page.getByTestId("hydration-list").locator("li")).toHaveCount(2);
    await expect(page.getByTestId("data-mode")).toHaveCount(0);

    // Their SSR bootstrap stays empty.
    expect(payloadOf((await response?.text()) ?? "")).toEqual({});
  });
});
