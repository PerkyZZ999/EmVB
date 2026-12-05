import { expect, test } from "@playwright/test";
import { setUpEmvbOnce } from "./support/api.ts";
import { faults } from "./support/faults.ts";

setUpEmvbOnce();

test("W-709: retry a failed list request in Visual pages and Theme Builder", async ({ page }) => {
  for (const [collection, route, createLabel] of [
    ["emvb_pages", "pages", "New page"],
    ["emvb_theme_parts", "theme", "New theme part"],
  ] as const) {
    const pattern = `**/_emdash/api/content/${collection}?*`;
    const list = await faults(page, pattern, [
      { status: 503, code: "UNAVAILABLE", message: "Temporarily unavailable" },
    ]);
    await page.goto(`/_emdash/admin/plugins/emvb/${route}`);
    await expect(page.getByRole("alert")).toContainText("Temporarily unavailable");
    await page.getByRole("button", { name: "Retry", exact: true }).click();
    await expect(page.getByRole("button", { name: createLabel, exact: true })).toBeVisible({
      timeout: 5000,
    });
    await expect(page.getByRole("alert")).toHaveCount(0);
    expect(list.requests.length).toBeGreaterThanOrEqual(2);
    await list.off();
  }
});
