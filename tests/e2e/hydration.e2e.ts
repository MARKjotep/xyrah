import { expect, test, type Page } from "@playwright/test";

/**
 * Browser layer — real hydration of the `/lab/hydration` view.
 *
 * The view keeps `count`/`items` in module scope, so a client-side route change
 * (same module instance) must keep the values, while a full document reload
 * re-evaluates the module and resets them. Both boundaries are pinned here;
 * `tests/client/hydration-state.test.ts` pins the module-level identity in Bun.
 *
 * The Reset button has no test id in `src/pages/lab/hydration/hydration.view.tsx`
 * (only increment/append do), so it is located by role/name.
 */

const HYDRATION = "/lab/hydration";
const OTHER_LAB = "/lab/form";

/** Click a real shell link; open the Lab <details> menu when it is closed. */
async function clientNav(page: Page, href: string): Promise<void> {
  const link = page.locator(`.app-siteNav a[href="${href}"]`);
  if (!(await link.isVisible())) {
    await page.locator(".app-siteNav summary").click();
  }
  await link.click();
}

async function openHydration(page: Page): Promise<Response | null> {
  const response = await page.goto(HYDRATION, { waitUntil: "networkidle" });
  await expect(page).toHaveURL(/\/lab\/hydration$/);
  await expect(page.getByTestId("hydration-count")).toHaveText("0");
  return response;
}

test.describe("hydration lab", () => {
  test("the page hydrates with the shared shell, zero counter, and alpha/beta list", async ({
    page,
  }) => {
    const response = await openHydration(page);

    expect(response?.status()).toBe(200);
    await expect(page).toHaveTitle("Hydration lab · markjotep");
    await expect(page.locator(".app-siteBrand")).toBeVisible();
    await expect(page.locator(".app-siteBrand")).toContainText("markjotep");

    const list = page.getByTestId("hydration-list");
    await expect(list.locator("li")).toHaveCount(2);
    await expect(list.locator("li").nth(0)).toHaveText("alpha");
    await expect(list.locator("li").nth(1)).toHaveText("beta");
  });

  test("increment, append, and reset mutate State without reloading the document", async ({
    page,
  }) => {
    await openHydration(page);

    const count = page.getByTestId("hydration-count");
    const list = page.getByTestId("hydration-list");
    const increment = page.getByTestId("hydration-increment");
    const append = page.getByTestId("hydration-append");
    const reset = page.getByRole("button", { name: "Reset" });

    // Load events after the first document load mean a reload happened.
    let loads = 0;
    page.on("load", () => {
      loads += 1;
    });
    await page.evaluate(() => {
      (window as unknown as { __hydrationSentinel?: string }).__hydrationSentinel = "alive";
    });

    await increment.click();
    await increment.click();
    await expect(count).toHaveText("2");

    await append.click();
    await expect(list.locator("li")).toHaveCount(3);
    await expect(list.locator("li").last()).toHaveText("item 3");

    // Reset clears the counter only; the list keeps its appended item.
    await reset.click();
    await expect(count).toHaveText("0");
    await expect(list.locator("li")).toHaveCount(3);

    expect(loads, "no document reload during state mutations").toBe(0);
    await expect(page).toHaveURL(/\/lab\/hydration$/);
    expect(
      await page.evaluate(
        () => (window as unknown as { __hydrationSentinel?: string }).__hydrationSentinel,
      ),
    ).toBe("alive");
  });

  test("client navigation away and back preserves the module-level counter and list", async ({
    page,
  }) => {
    await openHydration(page);

    const count = page.getByTestId("hydration-count");
    const list = page.getByTestId("hydration-list");

    await page.getByTestId("hydration-increment").click();
    await page.getByTestId("hydration-increment").click();
    await page.getByTestId("hydration-append").click();
    await expect(count).toHaveText("2");
    await expect(list.locator("li")).toHaveCount(3);

    let loads = 0;
    page.on("load", () => {
      loads += 1;
    });
    await page.evaluate(() => {
      (window as unknown as { __hydrationSentinel?: string }).__hydrationSentinel = "alive";
    });

    // Away: a real link click, not page.goto (which would reload the document).
    await clientNav(page, OTHER_LAB);
    await page.waitForURL(/\/lab\/form$/);
    await expect(page).toHaveTitle("Form lab · markjotep");

    // Back through the shell link, again without a document load.
    await clientNav(page, HYDRATION);
    await page.waitForURL(/\/lab\/hydration$/);
    await expect(page).toHaveTitle("Hydration lab · markjotep");

    await expect(count).toHaveText("2");
    await expect(list.locator("li")).toHaveCount(3);
    await expect(list.locator("li").last()).toHaveText("item 3");

    expect(loads, "client navigation must not reload the document").toBe(0);
    expect(
      await page.evaluate(
        () => (window as unknown as { __hydrationSentinel?: string }).__hydrationSentinel,
      ),
    ).toBe("alive");
  });

  test("a full reload re-evaluates the module and resets counter and list", async ({ page }) => {
    await openHydration(page);

    const count = page.getByTestId("hydration-count");
    const list = page.getByTestId("hydration-list");

    await page.getByTestId("hydration-increment").click();
    await page.getByTestId("hydration-increment").click();
    await page.getByTestId("hydration-append").click();
    await expect(count).toHaveText("2");
    await expect(list.locator("li")).toHaveCount(3);

    await page.evaluate(() => {
      (window as unknown as { __hydrationSentinel?: string }).__hydrationSentinel = "alive";
    });

    await page.reload({ waitUntil: "networkidle" });

    await expect(page).toHaveURL(/\/lab\/hydration$/);
    await expect(count).toHaveText("0");
    await expect(list.locator("li")).toHaveCount(2);
    await expect(list.locator("li").last()).toHaveText("beta");
    expect(
      await page.evaluate(
        () => (window as unknown as { __hydrationSentinel?: string }).__hydrationSentinel,
      ),
    ).toBeUndefined();
  });
});
