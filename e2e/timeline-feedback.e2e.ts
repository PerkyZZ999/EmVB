import { expect, test } from "@playwright/test";
import { api, createPage, getPage, setUpEmvbOnce } from "./support/api.ts";
import { openEditor, overlay, unique } from "./support/helpers.ts";

setUpEmvbOnce();
test.use({ viewport: { width: 1440, height: 900 } });

const versionLayout = (text: string) => ({
  schemaVersion: 18,
  root: {
    id: "root0001",
    type: "container",
    props: {},
    children: [
      {
        id: "box00001",
        type: "container",
        props: {},
        children: [{ id: "head0001", type: "heading", props: { text, level: 1 } }],
      },
    ],
  },
});

test("W-1109: name a saved revision and clear its name after reopening", async ({
  page,
  request,
}) => {
  const id = await createPage(
    request,
    "Named version",
    versionLayout("Before"),
    `named-${unique()}`,
  );
  const draft = await getPage(request, id);
  const saved = await api(request, "PUT", `/_emdash/api/content/emvb_pages/${id}`, {
    _rev: draft.rev,
    data: { layout: versionLayout("Current draft") },
  });
  expect(saved.status).toBe(200);
  const { rev } = await getPage(request, id);
  const open = () =>
    overlay(page).getByRole("button", { name: "Version timeline", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Version timeline", exact: true });
  const input = dialog.getByRole("textbox", { name: "Version name" });
  const save = dialog.getByRole("button", { name: "Save name", exact: true });
  await openEditor(page, id, "Current draft");
  await open();
  await input.fill("Before redesign");
  await save.click();
  await expect(dialog.getByRole("status").filter({ hasText: "Version name saved." })).toBeVisible();
  await expect(dialog.locator("[data-emvb-version][aria-current=true]")).toContainText(
    "Before redesign",
  );
  await page.reload();
  await expect(
    overlay(page).getByRole("button", { name: "Version timeline", exact: true }),
  ).toBeVisible();
  await open();
  await expect(input).toHaveValue("Before redesign");
  await input.clear();
  await save.click();
  await expect(
    dialog.getByRole("status").filter({ hasText: "Version name removed." }),
  ).toBeVisible();
  await expect(dialog.locator("[data-emvb-version][aria-current=true]")).not.toContainText(
    "Before redesign",
  );
  expect((await getPage(request, id)).rev).toBe(rev);
});

test("W-1108: two saved versions compare with element outlines without changing the draft", async ({
  page,
  request,
}) => {
  const id = await createPage(
    request,
    "Version comparison",
    versionLayout("Initial"),
    `compare-${unique()}`,
  );
  const entry = `/_emdash/api/content/emvb_pages/${id}`;
  for (const text of ["First save", "Second save", "Current draft"]) {
    const { rev } = await getPage(request, id);
    const saved = await api(request, "PUT", entry, {
      _rev: rev,
      data: { layout: versionLayout(text) },
    });
    expect(saved.status).toBe(200);
  }
  const draft = await getPage(request, id);
  const history = await api(request, "GET", `${entry}/revisions?limit=50`);
  expect(history.status).toBe(200);
  const data = history.json?.["data"] as
    | { items: { id: string; data?: { layout?: unknown } }[] }
    | undefined;
  const items = data?.items ?? [];
  const revision = (text: string) =>
    items.find((item) => JSON.stringify(item.data?.layout)?.includes(text))?.id;
  const first = revision("First save");
  const second = revision("Second save");
  expect(first).toBeTruthy();
  expect(second).toBeTruthy();

  await openEditor(page, id, "Current draft");
  await overlay(page).getByRole("button", { name: "Version timeline", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Version timeline", exact: true });
  await dialog.locator(`[data-emvb-version="${first}"]`).click();
  await dialog.getByRole("combobox", { name: "Compare with" }).click();
  await page
    .getByRole("option")
    .filter({ has: page.locator(`[data-emvb-option="${second}"]`) })
    .click();
  await expect(
    dialog.frameLocator('iframe[title="Saved version"]').getByRole("heading", {
      name: "First save",
    }),
  ).toHaveCSS("outline-style", "solid");
  await expect(
    dialog.frameLocator('iframe[title="Comparison version"]').getByRole("heading", {
      name: "Second save",
    }),
  ).toHaveCSS("outline-style", "solid");
  await expect(
    dialog.locator("[data-emvb-restore-section], [data-emvb-restore-version]"),
  ).toHaveCount(0);
  expect((await getPage(request, id)).rev).toBe(draft.rev);
  await dialog.getByRole("combobox", { name: "Compare with" }).click();
  await page.getByRole("option", { name: "Current page", exact: true }).click();
  await expect(
    dialog.frameLocator('iframe[title="Current page"]').getByRole("heading", {
      name: "Current draft",
    }),
  ).toBeVisible();
  await expect(dialog.getByRole("button", { name: "Restore this whole version" })).toBeVisible();
});

test("W-736: timeline progress stays distinct from failures and empty results through recovery", async ({
  page,
  request,
}) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  const layout = {
    schemaVersion: 17,
    root: {
      id: "root0001",
      type: "container",
      props: {},
      children: [
        { id: "head0001", type: "heading", props: { text: "Timeline feedback", level: 1 } },
      ],
    },
  };
  const id = await createPage(
    request,
    "Timeline feedback",
    layout,
    `timeline-feedback-${unique()}`,
  );
  const first = Promise.withResolvers<void>();
  const second = Promise.withResolvers<void>();
  const metadata = Promise.withResolvers<void>();
  let revisionRequests = 0;
  let agentRequests = 0;
  await page.route(`**/_emdash/api/content/emvb_pages/${id}/revisions?*`, async (route) => {
    const attempt = ++revisionRequests;
    if (attempt === 1) {
      await first.promise;
      await route.fulfill({
        status: 503,
        json: { error: { code: "BUSY", message: "Try again." } },
      });
    } else {
      if (attempt === 2) await second.promise;
      await route.fulfill({
        json: {
          data: {
            items:
              attempt === 2
                ? []
                : [{ id: "r1", createdAt: "2026-10-15T10:00:00Z", data: { layout } }],
          },
        },
      });
    }
  });
  await page.route("**/_emdash/api/plugins/emvb/agents/page", async (route) => {
    if (++agentRequests === 1) {
      await metadata.promise;
      await route.fulfill({
        status: 503,
        json: { error: { code: "BUSY", message: "Try later." } },
      });
    } else
      await route.fulfill({
        json: {
          data: {
            versions: [{ revisionId: "r1", tool: "update_element", summary: "Updated the page" }],
          },
        },
      });
  });
  try {
    await openEditor(page, id, "Timeline feedback");
    const opener = overlay(page).getByRole("button", { name: "Version timeline", exact: true });
    const frame = overlay(page).locator("iframe[data-emvb-canvas]");
    const width = await frame.evaluate((element) => element.getBoundingClientRect().width);
    const popup = page.getByRole("dialog", { name: "Version timeline", exact: true });
    const status = popup.getByRole("status", { name: "Version timeline status", exact: true });
    const empty = popup.locator("[data-emvb-timeline-empty]");
    const close = async () => {
      await popup.getByRole("button", { name: "Close", exact: true }).focus();
      await page.keyboard.press("Enter");
      await expect(popup).toHaveCount(0);
      await expect(opener).toBeFocused();
      expect(await frame.evaluate((element) => element.getBoundingClientRect().width)).toBe(width);
    };

    await opener.click();
    await expect(status).toHaveText("Loading versions…");
    await expect(empty).toHaveCount(0);
    await expect(popup.getByRole("alert")).toHaveCount(0);
    await page.emulateMedia({ reducedMotion: "reduce" });
    await expect(popup).toHaveCSS("transition-duration", "0s");
    await expect(status).toHaveText("Loading versions…");
    await page.screenshot({ path: `/tmp/emvb-timeline-${test.info().project.name}-loading.png` });
    first.resolve();
    await expect(popup.getByRole("alert")).toHaveText("Couldn't load versions: Try again.");
    await expect(status).toHaveCount(0);
    await expect(empty).toHaveCount(0);
    await close();

    await opener.click();
    await expect(status).toHaveText("Loading versions…");
    await expect(popup.getByRole("alert")).toHaveCount(0);
    second.resolve();
    await expect.poll(() => agentRequests).toBe(1);
    await expect(status).toHaveText("Loading versions…");
    await expect(empty).toHaveCount(0);
    metadata.resolve();
    await expect(empty).toHaveText("No saved versions yet. Each save adds one.");
    await expect(status).toHaveCount(0);
    await expect(popup.getByRole("alert")).toHaveCount(0);
    await close();

    await opener.click();
    const version = popup.locator('[data-emvb-version="r1"]');
    await expect(version).toHaveAttribute("aria-current", "true");
    await expect(popup.getByTitle("Saved version", { exact: true })).toHaveCount(1);
    await expect(popup.getByTitle("Current page", { exact: true })).toHaveCount(1);
    await popup.locator('[data-emvb-timeline-who="people"]').click();
    await expect(empty).toContainText("Choose All to see every version.");
    await expect(version).toHaveCount(0);
    await page.screenshot({ path: `/tmp/emvb-timeline-${test.info().project.name}-filtered.png` });
    await popup.locator('[data-emvb-timeline-who="all"]').click();
    await expect(version).toHaveAttribute("aria-current", "true");
    await expect(empty).toHaveCount(0);
    await close();
    expect(revisionRequests).toBe(3);
    expect(agentRequests).toBe(2);
  } finally {
    first.resolve();
    second.resolve();
    metadata.resolve();
  }
});
