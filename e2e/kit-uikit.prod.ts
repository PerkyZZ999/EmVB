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

// W-1103, W-1144, W-1156: the UIkit kit on production builds (Node and Cloudflare): native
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

// W-1144: the catalog. Each element with UIkit's own markup, and the interactive ones run by UIkit's
// own JS with the keyboard and screen reader behaviour it brings.
const ext = (id: string, name: string, props: Record<string, unknown>, children?: unknown[]) => ({
  id,
  type: `${UK}/${name}`,
  props,
  ...(children ? { children } : {}),
});
const text = (id: string, value: string) => ({ id, type: "text", props: { text: value } });

test("W-1144: UIkit catalog elements render with native classes and pass axe", async ({ page }) => {
  const path = await publish("UIkit catalog", [
    { id: "head0001", type: "heading", props: { text: "UIkit catalog", level: 1 } },
    ext("labl0001", "kit-label", { text: "Beta", variant: "danger" }),
    ext("grid0001", "kit-grid", { columns: "2", gap: "small" }, [
      text("text0001", "Grid cell one"),
      text("text0002", "Grid cell two"),
    ]),
    ext("ovrl0001", "overlay", { text: "Over the logo", variant: "primary", position: "bottom" }, [
      { id: "imag0001", type: "image", props: { src: "/favicon.svg", alt: "Site logo" } },
    ]),
    ext("sect0001", "kit-section", { variant: "primary", size: "small" }, [
      text("text0003", "Inside the section"),
    ]),
    ext("subn0001", "subnav", { label: "Topics", items: "All\nNews | /news", variant: "pill" }),
    ext("brdc0001", "breadcrumb", { label: "Breadcrumb", items: "Home | /\nInstall" }),
    ext("artc0001", "article", { title: "Release notes", level: "2", meta: "By Sam" }, [
      text("text0004", "Article body"),
    ]),
    ext("alrt0001", "alert-box", { text: "Closable notice", variant: "primary", closable: true }),
  ]);
  await page.goto(path);
  await expect(page.locator("span.uk-label.uk-label-danger")).toHaveText("Beta");
  await expect(page.locator(".uk-label-danger")).toHaveCSS("background-color", "rgb(200, 16, 46)");
  // UIkit's grid JS marks the first column; the cells sit side by side from 960 px.
  await expect(page.locator(".uk-grid > .uk-first-column")).toHaveText("Grid cell one");
  await expect(page.locator(".uk-overlay-primary.uk-position-bottom")).toHaveCSS(
    "position",
    "absolute",
  );
  await expect(page.locator(".uk-section-primary")).toHaveCSS(
    "background-color",
    "rgb(0, 105, 200)",
  );
  const subnav = page.getByRole("navigation", { name: "Topics" });
  await expect(subnav.locator('[aria-current="page"]')).toHaveText("All");
  await expect(subnav.getByRole("link", { name: "News" })).toHaveAttribute("href", "/news");
  const crumbs = page.getByRole("navigation", { name: "Breadcrumb" });
  await expect(crumbs.locator('[aria-current="page"]')).toHaveText("Install");
  await expect(page.getByRole("heading", { level: 2, name: "Release notes" })).toHaveClass(
    "uk-article-title",
  );
  await expectNoAxeViolations(page);

  // The alert's close button is named, takes the keyboard and removes the alert.
  const close = page.locator(".uk-alert").getByRole("button", { name: "Close" });
  await close.focus();
  await expect(close).toHaveCSS("outline-style", "dotted");
  await page.keyboard.press("Enter");
  await expect(page.getByText("Closable notice")).toHaveCount(0);
});

test("W-1144: UIkit's Switcher is a keyboard tablist", async ({ page }) => {
  const path = await publish("UIkit switcher", [
    { id: "link0001", type: "link", props: { text: "Previous link", href: "/" } },
    ext(
      "swch0001",
      "switcher",
      { label: "Plans", tabs: "Monthly\nYearly\nLifetime", variant: "tab" },
      [
        ext("pane0001", "switcher-pane", {}, [text("text0001", "Monthly price")]),
        ext("pane0002", "switcher-pane", {}, [text("text0002", "Yearly price")]),
        ext("pane0003", "switcher-pane", {}, [text("text0003", "Lifetime price")]),
      ],
    ),
  ]);
  await page.goto(path);
  const list = page.getByRole("tablist", { name: "Plans" });
  const monthly = list.getByRole("tab", { name: "Monthly" });
  const yearly = list.getByRole("tab", { name: "Yearly" });
  await expect(monthly).toHaveAttribute("aria-selected", "true");
  await expect(page.getByRole("tabpanel", { name: "Monthly" })).toHaveText("Monthly price");
  await expect(page.getByText("Yearly price")).toBeHidden();

  // One tab stop; the arrow keys move between tabs, Enter or Space selects.
  await page.getByRole("link", { name: "Previous link" }).focus();
  await page.keyboard.press("Tab");
  await expect(monthly).toBeFocused();
  await expect(monthly).toHaveCSS("outline-style", "dotted");
  await page.keyboard.press("ArrowRight");
  await expect(yearly).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(yearly).toHaveAttribute("aria-selected", "true");
  await expect(monthly).toHaveAttribute("aria-selected", "false");
  await expect(page.getByText("Yearly price")).toBeVisible();
  await expect(page.getByText("Monthly price")).toBeHidden();
  await page.keyboard.press("ArrowLeft");
  await page.keyboard.press("ArrowLeft");
  await expect(list.getByRole("tab", { name: "Lifetime" })).toBeFocused();
  await page.keyboard.press("Space");
  await expect(page.getByText("Lifetime price")).toBeVisible();
  await expectNoAxeViolations(page);
});

test("W-1144: UIkit's Slider has labelled arrows and hides slides out of view", async ({
  page,
}) => {
  const path = await publish("UIkit slider", [
    ext("sldr0001", "slider", { label: "Customers", columns: "1" }, [
      text("text0001", "Slide one"),
      text("text0002", "Slide two"),
      text("text0003", "Slide three"),
    ]),
  ]);
  await page.goto(path);
  const slider = page.getByRole("region", { name: "Customers" });
  await expect(slider).toHaveAttribute("aria-roledescription", "carousel");
  const next = slider.getByRole("button", { name: "Next slide" });
  await expect(slider.getByRole("button", { name: "Previous slide" })).toBeVisible();
  // UIkit's JS draws the arrow icon.
  await expect(next.locator("svg")).toHaveCount(1);
  const first = page.getByText("Slide one");
  await expect(first).toHaveAttribute("aria-hidden", "false");
  await next.focus();
  await expect(next).toHaveCSS("outline-style", "dotted");
  await page.keyboard.press("Enter");
  await expect(first).toHaveAttribute("aria-hidden", "true");
  await expect(page.getByText("Slide two")).toHaveAttribute("aria-hidden", "false");
  await expectNoAxeViolations(page);

  // Reduced motion drops the slide transition UIkit sets inline.
  await page.emulateMedia({ reducedMotion: "reduce" });
  const transition = await page.evaluate(() => {
    const probe = document.createElement("div");
    probe.className = "uk-transition";
    probe.style.transition = "transform 400ms linear";
    document.querySelector(".uk-slider-items")?.append(probe);
    const value = getComputedStyle(probe).transitionProperty;
    probe.remove();
    return value;
  });
  expect(transition).toBe("none");
});

test("W-1144: UIkit's Modal opens from its button, traps focus, closes with Escape", async ({
  page,
}) => {
  const path = await publish("UIkit modal", [
    ext(
      "modl0001",
      "modal",
      { button: "Contact us", variant: "primary", title: "Write to us", level: "2" },
      [{ id: "link0001", type: "link", props: { text: "Email us", href: "/contact" } }],
    ),
    { id: "link0002", type: "link", props: { text: "After the modal", href: "/" } },
  ]);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto(path);
  const open = page.getByRole("button", { name: "Contact us" });
  const dialog = page.getByRole("dialog", { name: "Write to us" });
  await expect(dialog).toBeHidden();
  await expect(open).toHaveAttribute("aria-expanded", "false");

  await open.focus();
  await page.keyboard.press("Enter");
  await expect(dialog).toBeVisible();
  await expect(dialog).toHaveAttribute("aria-modal", "true");
  await expect(open).toHaveAttribute("aria-expanded", "true");
  // Focus moves into the modal and stays there.
  await expect(page.locator(".uk-modal")).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(dialog.getByRole("button", { name: "Close" })).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(dialog.getByRole("link", { name: "Email us" })).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(page.getByRole("link", { name: "After the modal" })).not.toBeFocused();
  expect(await page.evaluate(() => !!document.activeElement?.closest(".uk-modal"))).toBe(true);
  await expectNoAxeViolations(page);

  // Escape closes it and gives focus back to the button.
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(open).toBeFocused();
  await expect(open).toHaveAttribute("aria-expanded", "false");
  // Reduced motion drops the dialog's slide-in.
  await expect(page.locator(".uk-modal-dialog")).toHaveCSS("transition-property", "none");
});

test("W-1156: on a dark page UIkit's text on the page turns light and keeps contrast", async ({
  page,
}) => {
  const slug = `kit-uikit-dark-${unique()}`;
  await publishPage(
    author,
    await createPage(
      author,
      "UIkit dark",
      {
        schemaVersion: 18,
        root: {
          id: "root0001",
          type: "container",
          props: {},
          style: { backgroundColor: "#1d1d1d" },
          children: [
            ext("btn00001", "link-button", {
              text: "Default button",
              href: "/a",
              variant: "default",
            }),
            ext("btn00002", "link-button", { text: "Text button", href: "/b", variant: "text" }),
            ext("acc00001", "accordion-group", {}, [panel("item0001", "Dark question", "Answer")]),
            ext("subn0001", "subnav", {
              label: "Topics",
              items: "All\nNews | /news",
              variant: "default",
            }),
            ext("subn0002", "subnav", {
              label: "Pills",
              items: "One\nTwo | /two",
              variant: "pill",
            }),
            ext("brdc0001", "breadcrumb", { label: "Breadcrumb", items: "Home | /\nInstall" }),
            ext("artc0001", "article", { title: "", level: "2", meta: "By Sam" }),
            ext(
              "swch0001",
              "switcher",
              { label: "Plans", tabs: "Monthly\nYearly", variant: "tab" },
              [ext("pane0001", "switcher-pane", {}, []), ext("pane0002", "switcher-pane", {}, [])],
            ),
            ext("labl0001", "kit-label", { text: "Beta", variant: "default" }),
            // Own backgrounds keep UIkit's dark text.
            ext("alrt0001", "alert-box", { text: "Saved", variant: "success" }),
            ext("card0001", "card", { title: "Card title", level: "2", variant: "default" }),
          ],
        },
      },
      slug,
    ),
  );

  const metaColor = () => page.getByText("By Sam").evaluate((el) => getComputedStyle(el).color);
  await page.emulateMedia({ colorScheme: "dark" });
  await page.goto(`/${slug}`);
  const axe = await new AxeBuilder({ page }).include(".emvb-ext--emvb-ext-uikit").analyze();
  expect(axe.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(", ")}`)).toEqual(
    [],
  );
  await expect.poll(metaColor).toBe("rgb(199, 199, 199)");
  await expect(page.getByRole("button", { name: "Dark question" })).toHaveCSS(
    "color",
    "rgb(242, 242, 242)",
  );
  await expect(page.getByRole("heading", { name: "Card title" })).toHaveCSS(
    "color",
    "rgb(51, 51, 51)",
  );

  // A Theme toggle's light choice beats the system's dark, as it does for Site styles colours.
  await page.evaluate(() => document.documentElement.setAttribute("data-emvb-theme", "light"));
  await expect.poll(metaColor).toBe("rgb(102, 102, 102)");
  // And its dark choice applies without the system's.
  await page.emulateMedia({ colorScheme: "light" });
  await page.evaluate(() => document.documentElement.setAttribute("data-emvb-theme", "dark"));
  await expect.poll(metaColor).toBe("rgb(199, 199, 199)");
});
