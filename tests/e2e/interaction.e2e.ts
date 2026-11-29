import { expect, test } from "@playwright/test";

/**
 * Hydration proof: the server-rendered counter is inert markup until the client
 * bundle loads; clicking it after hydration mutates Yvee `State` in place.
 * A reload would reset the module-level counter, so the sentinel + navigation
 * count distinguish a real state update from a document reload.
 */

test.describe("hydration", () => {
  test("counter and list update without a reload", async ({ page }) => {
    await page.goto("/lab/hydration", { waitUntil: "networkidle" });

    const count = page.getByTestId("hydration-count");
    const list = page.getByTestId("hydration-list");
    const increment = page.getByTestId("hydration-increment");

    await expect(count).toHaveText("0");
    await expect(list.locator("li")).toHaveCount(2);

    // Survives an in-place update; disappears on a document reload.
    await page.evaluate(() => {
      (window as unknown as { __p7Hydrated: string }).__p7Hydrated = "alive";
    });

    let navigations = 0;
    page.on("framenavigated", (frame) => {
      if (frame === page.mainFrame()) navigations += 1;
    });

    const url = page.url();
    await increment.click();
    await expect(count).toHaveText("1");
    await expect(increment).toBeEnabled();

    // Second interaction still works after the first state update (same module).
    await increment.click();
    await expect(count).toHaveText("2");

    await page.getByTestId("hydration-append").click();
    await expect(list.locator("li")).toHaveCount(3);
    await expect(list.locator("li").last()).toHaveText("item 3");

    await expect(page).toHaveURL(url);
    expect(navigations, "no document navigation").toBe(0);
    await expect
      .poll(() =>
        page.evaluate(
          () => (window as unknown as { __p7Hydrated?: string }).__p7Hydrated,
        ),
      )
      .toBe("alive");
  });
});
