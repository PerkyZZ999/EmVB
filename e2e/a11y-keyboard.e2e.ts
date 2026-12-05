import { expect, type Locator, type Page, test } from "@playwright/test";
import { setUpEmvbOnce, storedLayout } from "./support/api.ts";
import { overlay, unique } from "./support/helpers.ts";

/**
 * W-1186: a whole job with the keyboard alone, never the mouse: create a page, add an element,
 * write its text, style it, save, publish, change it, and restore the published version. Every Tab
 * stop on the way must show where focus is (an outline or a ring) and focus must never fall back
 * to the page body. The canvas takes keys on its `role="application"` layer (W1172-1): it must be
 * a Tab stop with a name, and its arrow keys must select elements and say which.
 */

setUpEmvbOnce();

type Stop = { lost: boolean; visible: boolean; what: string; emdash: boolean };

/** Where focus is, and whether it shows (outline, ring or a focus style on the element). */
const focusNow = (page: Page): Promise<Stop> =>
  page.evaluate(() => {
    const el = document.activeElement;
    if (!el || el === document.body || el === document.documentElement)
      return { lost: true, visible: false, what: "body", emdash: false };
    // oxlint-disable-next-line unicorn/consistent-function-scoping -- runs in the page, not here
    const shows = (at: Element) => {
      const s = getComputedStyle(at);
      return (
        (s.outlineStyle !== "none" && Number.parseFloat(s.outlineWidth) > 0) ||
        (s.boxShadow !== "none" && s.boxShadow !== "")
      );
    };
    // Kumo's fields draw the ring on the box around the input (:focus-within), up to two levels.
    const ring =
      shows(el) ||
      (el.matches("input, select, textarea") &&
        [el.parentElement, el.parentElement?.parentElement].some((at) => !!at && shows(at)));
    const name = el.getAttribute("aria-label") ?? el.getAttribute("title") ?? el.textContent ?? "";
    return {
      lost: false,
      visible: ring,
      // EmDash's own admin chrome (its sidebar), outside EmVB's screens and dialogs.
      emdash: !el.closest("[data-emvb-editor], .emvb-pages, [data-emvb-page], [role=dialog]"),
      what: `${el.tagName.toLowerCase()}${el.getAttribute("role") ? `[role=${el.getAttribute("role")}]` : ""} "${name.trim().slice(0, 40)}"`,
    };
  });

/** Tab stops where focus didn't show, across the whole journey: EmVB's, and EmDash's own. */
const unseen = new Set<string>();
const unseenEmdash = new Set<string>();

/**
 * Presses Tab (or Shift+Tab) until `target` has focus, checking every stop on the way. Fails if
 * focus is lost or `target` isn't reached in `max` presses.
 */
async function tabTo(page: Page, target: Locator, { back = false, max = 120 } = {}) {
  for (let i = 0; i < max; i++) {
    // oxlint-disable-next-line no-await-in-loop -- one key at a time
    if (await target.evaluate((el) => el === document.activeElement).catch(() => false)) return;
    // oxlint-disable-next-line no-await-in-loop -- same
    await page.keyboard.press(back ? "Shift+Tab" : "Tab");
    // oxlint-disable-next-line no-await-in-loop -- same
    const stop = await focusNow(page);
    expect(stop.lost, `focus fell back to the page after ${i + 1} Tab presses`).toBe(false);
    if (!stop.visible) (stop.emdash ? unseenEmdash : unseen).add(stop.what);
  }
  throw new Error(`not reached with ${max} Tab presses: ${String(target)}`);
}

test("W-1186: create, build, style, save, publish and restore a page with the keyboard only", async ({
  page,
  request,
}) => {
  test.setTimeout(180_000);
  const title = `Keys only ${unique()}`;
  await page.goto("/_emdash/admin/plugins/emvb/pages");
  const newPage = page.getByRole("button", { name: "New page", exact: true });
  await newPage.waitFor();
  await tabTo(page, newPage);
  await page.keyboard.press("Enter");
  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  // The dialog puts focus in it, on its first field.
  const titleField = dialog.getByLabel("Title", { exact: true });
  await expect(titleField).toBeFocused();
  await page.keyboard.type(title);
  await page.keyboard.press("Enter");
  await page.waitForURL(/\/plugins\/emvb\/editor\?entry=/, { timeout: 60_000 });
  const id = new URL(page.url()).searchParams.get("entry") ?? "";
  const ui = overlay(page);
  await ui.locator(".emvb-topbar-title").waitFor({ timeout: 60_000 });

  // Add a Heading from the Add tab's search.
  const search = ui.getByRole("searchbox", { name: "Search elements" });
  await tabTo(page, search);
  await page.keyboard.type("Heading");
  const tile = ui.locator('[data-emvb-add-tile="heading"]');
  await tabTo(page, tile);
  await page.keyboard.press("Enter");
  const text = ui.getByLabel("Text", { exact: true }).first();
  await tabTo(page, text);
  await page.keyboard.press("ControlOrMeta+a");
  await page.keyboard.type("Typed with keys");
  await page.keyboard.press("Tab");

  // Style it: the settings tabs are one Tab stop (the chosen tab); the arrows move along them.
  const content = ui.getByRole("tab", { name: "Content", exact: true });
  const style = ui.getByRole("tab", { name: "Style", exact: true });
  await tabTo(page, content, { back: true });
  await page.keyboard.press("ArrowRight");
  await expect(style).toBeFocused();
  await page.keyboard.press("Space");
  await expect(style).toHaveAttribute("aria-selected", "true");
  const size = ui.locator('[data-emvb-section="size"]');
  await tabTo(page, size);
  if ((await size.getAttribute("aria-expanded")) !== "true") await page.keyboard.press("Enter");
  const width = ui.getByLabel("Width", { exact: true });
  await tabTo(page, width);
  await page.keyboard.type("240");
  await page.keyboard.press("Enter");

  // Save with the shortcut, then Publish from the top bar.
  await page.keyboard.press("ControlOrMeta+s");
  await expect(ui.locator(".emvb-save-status")).toContainText("Saved");
  const publish = ui.getByRole("button", { name: "Publish", exact: true });
  await tabTo(page, publish, { back: true });
  await page.keyboard.press("Enter");
  await expect(ui.locator('[data-status="published"]')).toBeVisible({ timeout: 30_000 });
  const published = await storedLayout<{
    root: { children: { type: string; props: { text?: string }; style?: unknown }[] };
  }>(request, id);
  // A new page starts with its title as an H1; the added Heading follows it.
  expect(published.root.children.map((c) => [c.type, c.props.text])).toEqual([
    ["heading", title],
    ["heading", "Typed with keys"],
  ]);
  expect(published.root.children[1]?.style).toMatchObject({ width: { value: 240, unit: "px" } });

  // The canvas layer: a named Tab stop whose arrows select elements and say which.
  const layer = ui.locator('[role="application"][data-emvb-canvas-input]');
  await expect(layer).toHaveAccessibleName("Page canvas");
  await tabTo(page, layer);
  const selected = ui.locator("[data-emvb-selected]");
  const before = await selected.getAttribute("data-emvb-selected");
  await page.keyboard.press("ArrowUp");
  await expect(selected).not.toHaveAttribute("data-emvb-selected", before ?? "");
  await page.keyboard.press("ArrowDown");
  await expect(selected).toHaveAttribute("data-emvb-selected", before ?? "");
  // Which element is selected reaches screen readers: the layer's description or the live
  // region names it.
  const said = await page.evaluate(() => {
    const live = [...document.querySelectorAll("[data-emvb-editor] [aria-live]")]
      .map((el) => el.textContent ?? "")
      .join(" ");
    const input = document.querySelector("[data-emvb-canvas-input]");
    const described = (input?.getAttribute("aria-describedby") ?? "")
      .split(/\s+/)
      .map((ref) => document.getElementById(ref)?.textContent ?? "")
      .join(" ");
    return `${live} ${described} ${input?.getAttribute("aria-description") ?? ""}`;
  });
  expect(said).toMatch(/Heading|Typed with keys/);

  // Change the page, save, then restore the published version from the timeline.
  await tabTo(page, text);
  await page.keyboard.press("ControlOrMeta+a");
  await page.keyboard.type("Changed later");
  await page.keyboard.press("ControlOrMeta+s");
  await expect(ui.locator(".emvb-save-status")).toContainText("Saved");
  const timeline = ui.getByRole("button", { name: "Version timeline", exact: true });
  await tabTo(page, timeline, { back: true });
  await page.keyboard.press("Enter");
  const versions = page.locator('[data-emvb-dialog="timeline"]');
  await expect(versions).toBeVisible();
  const older = versions.locator("[data-emvb-version]").nth(1);
  await older.waitFor();
  await tabTo(page, older);
  await page.keyboard.press("Enter");
  const restore = versions.locator("[data-emvb-restore-version]");
  await tabTo(page, restore);
  await page.keyboard.press("Enter");
  await expect(versions).toBeHidden();
  await expect(text).toHaveValue("Typed with keys");
  expect([...unseen], "Tab stops with no visible focus").toEqual([]);
  // EmDash's sidebar links show focus some other way (or not): reported, not EmVB's to fix.
  test
    .info()
    .annotations.push({ type: "emdash-unseen-focus", description: [...unseenEmdash].join(", ") });
});
