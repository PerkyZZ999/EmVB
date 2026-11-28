import { AxeBuilder } from "@axe-core/playwright";
import {
  expect,
  request as requestFactory,
  test,
  type APIRequestContext,
  type Page,
} from "@playwright/test";
import { createPage, ensureEmvbSetup, publishPage } from "./support/api.ts";
import { unique } from "./support/helpers.ts";

// W-1103: the UIkit kit's starter elements on production builds (Node and Cloudflare): native
// classes, the kit's stylesheet and UIkit's own JS only on pages that use the kit, a keyboard
// operable Accordion run by that JS, visible focus and no axe violations.

let author: APIRequestContext;

test.describe.configure({ mode: "serial" });

test.beforeAll(async ({ browser, baseURL }) => {
  const { auth } = test.info().project.metadata as { auth: string };
  const context = await browser.newContext({ baseURL, storageState: auth });
  await ensureEmvbSetup(await context.newPage());
  await context.close();
  author = await requestFactory.newContext({ baseURL, storageState: auth });
});

test.afterAll(async () => {
  await author.dispose();
});

const UK = "ext:emvb-ext-uikit";
const layoutWith = (children: unknown[]) => ({
  schemaVersion: 18,
  root: { id: "root0001", type: "container", props: {}, children },
});
const count = (text: string, part: string) => text.split(part).length - 1;
const panel = (id: string, title: string, text: string) => ({
  id,
  type: `${UK}/accordion-panel`,
  props: { title, text },
});

async function publish(title: string, children: unknown[]) {
  const slug = `kit-uikit-${unique()}`;
  await publishPage(author, await createPage(author, title, layoutWith(children), slug));
  return `/${slug}`;
}

/** No axe violations inside the page's content. */
async function expectNoAxeViolations(page: Page) {
  const result = await new AxeBuilder({ page }).include(".emvb-root").analyze();
  expect(
    result.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(", ")}`),
  ).toEqual([]);
}

test("W-1103: UIkit elements render with native classes, the kit's assets once and visible focus", async ({
  page,
}) => {
  const path = await publish("UIkit elements", [
    { id: "head0001", type: "heading", props: { text: "UIkit elements", level: 1 } },
    { id: "link0001", type: "link", props: { text: "Previous link", href: "/" } },
    {
      id: "btn00001",
      type: `${UK}/link-button`,
      props: { text: "Primary action", href: "/guide", variant: "primary" },
    },
    {
      id: "btn00002",
      type: `${UK}/link-button`,
      props: { text: "Delete draft", href: "/drafts", variant: "danger" },
    },
    {
      id: "card0001",
      type: `${UK}/card`,
      props: { title: "Card title", level: "2", variant: "primary" },
      children: [{ id: "text0001", type: "text", props: { text: "Card body from the slot" } }],
    },
    { id: "card0002", type: `${UK}/card`, props: { title: "", level: "2", variant: "default" } },
    {
      id: "alrt0001",
      type: `${UK}/alert-box`,
      props: { text: "Your changes were saved.", variant: "success" },
    },
    { id: "badg0001", type: `${UK}/badge`, props: { text: "5 updates" } },
  ]);

  const response = await page.goto(path);
  const html = (await response?.text()) ?? "";
  expect(count(html, "/* emvb-ext-uikit */")).toBe(1);
  expect(count(html, 'data-emvb-ext-runtime="emvb-ext-uikit"')).toBe(1);
  expect(html).toContain('<a href="/guide" class="uk-button uk-button-primary">Primary action</a>');
  expect(html).toContain('class="uk-card uk-card-primary uk-card-body"');
  expect(html).toContain('class="uk-alert uk-alert-success"');

  const primary = page.getByRole("link", { name: "Primary action" });
  await expect(primary).toHaveCSS("background-color", "rgb(0, 105, 200)");
  await page.getByRole("link", { name: "Previous link" }).focus();
  await page.keyboard.press("Tab");
  await expect(primary).toBeFocused();
  await expect(primary).toHaveCSS("outline-style", "dotted");
  await expect(primary).toHaveCSS("outline-width", "2px");

  const card = page.locator(".uk-card-primary");
  await expect(card.getByRole("heading", { name: "Card title", level: 2 })).toBeVisible();
  await expect(card.getByText("Card body from the slot")).toBeVisible();
  await expect(card).toHaveCSS("background-color", "rgb(0, 105, 200)");
  // A card without a title renders no heading.
  await expect(page.locator(".uk-card-default .uk-card-title")).toHaveCount(0);
  await expect(page.locator(".uk-alert-success")).toHaveCSS("padding-top", "15px");
  await expect(page.locator("span.uk-badge")).toHaveText("5 updates");
  await expectNoAxeViolations(page);
});

test("W-1103: UIkit's own JS runs the Accordion: closed panels hidden, Enter and Space toggle", async ({
  page,
}) => {
  const path = await publish("UIkit accordion", [
    { id: "head0001", type: "heading", props: { text: "UIkit accordion", level: 1 } },
    { id: "link0001", type: "link", props: { text: "Previous link", href: "/" } },
    {
      id: "acc00001",
      type: `${UK}/accordion-group`,
      props: {},
      children: [
        panel("item0001", "First question", "First answer"),
        panel("item0002", "Second question", "Second answer"),
      ],
    },
  ]);
  await page.goto(path);
  const first = page.getByRole("button", { name: "First question" });
  const second = page.getByRole("button", { name: "Second question" });
  // UIkit's runtime adds the state and links each title to its panel.
  await expect(first).toHaveAttribute("aria-expanded", "false");
  await expect(page.getByText("First answer")).toBeHidden();
  await expect(page.getByText("Second answer")).toBeHidden();
  const controls = await first.getAttribute("aria-controls");
  expect(controls).toBeTruthy();

  await page.getByRole("link", { name: "Previous link" }).focus();
  await page.keyboard.press("Tab");
  await expect(first).toBeFocused();
  await expect(first).toHaveCSS("outline-style", "dotted");
  await page.keyboard.press("Enter");
  await expect(first).toHaveAttribute("aria-expanded", "true");
  await expect(page.locator(`#${controls}`)).toBeVisible();
  await expect(page.getByText("First answer")).toBeVisible();

  // Space on the second opens it and closes the first (one open at a time, UIkit's default).
  await page.keyboard.press("Tab");
  await expect(second).toBeFocused();
  await page.keyboard.press("Space");
  await expect(second).toHaveAttribute("aria-expanded", "true");
  await expect(page.getByText("Second answer")).toBeVisible();
  await expect(first).toHaveAttribute("aria-expanded", "false");
  await expect(page.getByText("First answer")).toBeHidden();
  await expectNoAxeViolations(page);

  // Reduced motion drops the height transition UIkit sets inline while a panel opens.
  const transition = () =>
    page.evaluate(() => {
      const probe = document.createElement("div");
      probe.className = "uk-transition";
      probe.style.transition = "height 400ms linear";
      document.querySelector(".uk-accordion")?.append(probe);
      const value = getComputedStyle(probe).transitionProperty;
      probe.remove();
      return value;
    });
  expect(await transition()).toBe("height");
  await page.emulateMedia({ reducedMotion: "reduce" });
  expect(await transition()).toBe("none");
});

test("W-1103: a page without UIkit elements gets neither the kit's stylesheet nor its JS", async ({
  request,
}) => {
  const path = await publish("No UIkit", [
    { id: "head0001", type: "heading", props: { text: "No UIkit", level: 1 } },
  ]);
  const html = await (await request.get(path)).text();
  expect(html).not.toContain("/* emvb-ext-uikit */");
  expect(html).not.toContain('data-emvb-ext-runtime="emvb-ext-uikit"');
  expect(html).not.toContain("uk-accordion");
});
