import { expect, test } from "@playwright/test";
import { createPage, setUpEmvbOnce } from "./support/api.ts";
import { openEditor, overlay, unique } from "./support/helpers.ts";

setUpEmvbOnce();
test.use({ viewport: { width: 1440, height: 900 } });

test("W-724: publishing site styles shows stable pending feedback and recovers from failure", async ({
  page,
  request,
}) => {
  const id = await createPage(
    request,
    "Style publish feedback",
    {
      schemaVersion: 17,
      root: { id: "root0001", type: "container", props: {}, children: [] },
    },
    `style-feedback-${unique()}`,
  );
  await page.route("**/_emdash/api/plugins/emvb/design/draft*", async (route) => {
    const upstream = await route.fetch();
    expect(upstream.ok()).toBe(true);
    const body = (await upstream.json()) as { data: Record<string, unknown> };
    await route.fulfill({
      response: upstream,
      json: { ...body, data: { ...body.data, unpublished: true } },
    });
  });
  const release = Promise.withResolvers<void>();
  let publishes = 0;
  await page.route("**/_emdash/api/plugins/emvb/design/publish", async (route) => {
    if (++publishes === 1) {
      await release.promise;
      await route.fulfill({
        status: 503,
        json: { error: { code: "UNAVAILABLE", message: "Temporary style publish failure" } },
      });
    } else {
      await route.fulfill({ json: { data: { revision: "w724-simulated-publish" } } });
    }
  });
  try {
    await openEditor(page, id);
    await overlay(page).getByRole("button", { name: "Site styles", exact: true }).click();
    const publish = overlay(page).getByRole("button", { name: /Publish styles$/ });
    const status = overlay(page).getByRole("status", { name: "Site styles status", exact: true });
    const beforeWidth = await publish.evaluate((el) => el.getBoundingClientRect().width);
    const beforeHeight = await status.evaluate((el) => el.getBoundingClientRect().height);

    await publish.click();
    await expect.poll(() => publishes).toBe(1);
    await expect(publish).toBeDisabled();
    await expect(publish).toHaveAttribute("aria-busy", "true");
    await expect(status).toHaveText("Publishing site styles…");
    await expect(publish.locator('svg[role="status"]')).toHaveCount(1);
    expect(await publish.evaluate((el) => el.getBoundingClientRect().width)).toBeCloseTo(
      beforeWidth,
      1,
    );
    expect(await status.evaluate((el) => el.getBoundingClientRect().height)).toBeCloseTo(
      beforeHeight,
      1,
    );
    await page.screenshot({ path: `/tmp/emvb-style-publish-${test.info().project.name}.png` });

    await page.emulateMedia({ reducedMotion: "reduce" });
    await expect(publish.locator('svg[role="status"]')).toHaveCount(0);
    await expect(publish.locator("animate, animateTransform")).toHaveCount(0);
    await expect(publish).toBeDisabled();
    await expect(status).toHaveText("Publishing site styles…");
    expect(await publish.evaluate((el) => el.getBoundingClientRect().width)).toBeCloseTo(
      beforeWidth,
      1,
    );
    await page.screenshot({
      path: `/tmp/emvb-style-publish-${test.info().project.name}-reduce.png`,
    });

    release.resolve();
    await expect(overlay(page).getByRole("alert")).toContainText("Temporary style publish failure");
    await expect(publish).toBeEnabled();
    await expect(publish).toHaveAttribute("aria-busy", "false");
    await publish.click();
    await expect(publish).toHaveCount(0);
    await expect(overlay(page).getByRole("alert")).toHaveCount(0);
    await expect(status).not.toContainText("Publishing");
    expect(publishes).toBe(2);
  } finally {
    release.resolve();
  }
});

const comparisonDesign = (value: string) => ({
  schemaVersion: 17,
  variables: { colors: [{ id: "comparison", name: "Comparison", value }] },
});

test("W-1120: compare published and draft Site styles without writing either", async ({
  page,
  request,
}) => {
  const id = await createPage(
    request,
    "Style comparison",
    {
      schemaVersion: 18,
      root: {
        id: "root0001",
        type: "container",
        props: {},
        children: [
          {
            id: "head0001",
            type: "heading",
            props: { text: "Preview heading", level: 1 },
            style: { color: { var: "comparison" } },
          },
        ],
      },
    },
    `style-compare-${unique()}`,
  );
  await page.route("**/_emdash/api/plugins/emvb/design/draft", (route) =>
    route.fulfill({
      json: {
        data: {
          published: comparisonDesign("#142850"),
          design: comparisonDesign("#a04020"),
          revision: "draft-test",
          publishedRevision: "live-test",
          unpublished: true,
        },
      },
    }),
  );
  const writes: string[] = [];
  page.on("request", (outgoing) => {
    if (outgoing.method() !== "GET" && /\/design\/(save|publish)$/.test(outgoing.url()))
      writes.push(outgoing.url());
  });

  await openEditor(page, id, "Preview heading");
  await overlay(page).getByRole("button", { name: "Site styles", exact: true }).click();
  await overlay(page).getByRole("button", { name: "Compare styles", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Compare Site styles" });
  await expect(dialog).toBeVisible();
  const heading = (label: string) =>
    dialog
      .frameLocator(`iframe[title="${label}"]`)
      .getByRole("heading", { name: "Preview heading" });
  await expect(heading("Published styles")).toHaveCSS("color", "rgb(20, 40, 80)");
  await expect(heading("Draft styles")).toHaveCSS("color", "rgb(160, 64, 32)");
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  expect(writes).toEqual([]);
});
