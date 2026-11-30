import { AxeBuilder } from "@axe-core/playwright";
import { expect, request as requestFactory, test, type APIRequestContext } from "@playwright/test";
import { createPage, ensureEmvbSetup, publishPage } from "./support/api.ts";
import { unique } from "./support/helpers.ts";

// W-1101: the Bulma kit's 1.5 starter set (Card with a body slot, link Button, Tag, Notification)
// on production builds: native classes, the kit's stylesheet only where it is used, visible
// keyboard focus, and no serious axe violations.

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

const COLORS = ["primary", "link", "info", "success", "warning", "danger"];
const el = (id: string, name: string, props: Record<string, unknown>, children?: unknown[]) => ({
  id,
  type: `ext:emvb-ext-bulma/${name}`,
  props,
  ...(children ? { children } : {}),
});
const layoutWith = (children: unknown[]) => ({
  schemaVersion: 18,
  root: { id: "root0001", type: "container", props: {}, children },
});
const textEl = (id: string, copy: string) => ({ id, type: "text", props: { text: copy } });
const count = (text: string, part: string) => text.split(part).length - 1;

test("W-1101: Bulma starter elements render natively, focus visibly and pass axe", async ({
  page,
}) => {
  const slug = `kit-bulma-${unique()}`;
  await publishPage(
    author,
    await createPage(
      author,
      "Bulma kit",
      layoutWith([
        { id: "head0001", type: "heading", props: { text: "Bulma kit", level: 1 } },
        el("card0001", "card", { title: "Slot card", body: "", level: "2" }, [
          { id: "text0001", type: "text", props: { text: "Slot copy" } },
          el("tagi0001", "tag", { text: "In the card", color: "success" }),
        ]),
        // A card saved before 1.5: its body text still shows.
        el("card0002", "card", { title: "Saved card", body: "Saved body", level: "3" }),
        { id: "link0001", type: "link", props: { text: "Previous link", href: "/" } },
        el("butn0001", "link-button", {
          text: "Get started",
          href: "/start",
          color: "primary",
          size: "large",
        }),
        ...COLORS.map((color, i) =>
          el(`butn010${i}`, "link-button", {
            text: `Button ${color}`,
            href: "/",
            color,
            size: "normal",
          }),
        ),
        ...COLORS.map((color, i) => el(`tagg010${i}`, "tag", { text: `Tag ${color}`, color })),
        ...COLORS.map((color, i) =>
          el(`note010${i}`, "notification", { text: `Notice ${color}`, color }),
        ),
      ]),
      slug,
    ),
  );

  const response = await page.goto(`/${slug}`);
  const html = (await response?.text()) ?? "";
  expect(html).not.toMatch(/class="[^"]*emvb-ext-missing/);
  expect(count(html, "/* emvb-ext-bulma */")).toBe(1);

  const card = page.locator(".bulma-card").first();
  await expect(card.getByRole("heading", { name: "Slot card", level: 2 })).toBeVisible();
  await expect(card.locator(".bulma-card-content")).toContainText("Slot copy");
  await expect(card.locator(".bulma-card-content .bulma-tag.bulma-is-success")).toHaveText(
    "In the card",
  );
  await expect(card).toHaveCSS("border-radius", "12px");
  const saved = page.locator(".bulma-card").nth(1);
  await expect(saved.getByRole("heading", { name: "Saved card", level: 3 })).toBeVisible();
  await expect(saved.locator(".bulma-card-content")).toContainText("Saved body");

  const button = page.getByRole("link", { name: "Get started" });
  await expect(button).toHaveAttribute("href", "/start");
  await expect(button).toHaveClass(/\bbulma-button bulma-is-primary bulma-is-large\b/);
  // Bulma 1.0.4's primary: hsl(171deg 100% 41%).
  await expect(button).toHaveCSS("background-color", "rgb(0, 209, 178)");
  await page.getByRole("link", { name: "Previous link" }).focus();
  await page.keyboard.press("Tab");
  await expect(button).toBeFocused();
  await expect(button).toHaveCSS("outline-style", "solid");
  await expect(button).toHaveCSS("outline-width", "2px");

  const tag = page.locator("span.bulma-tag.bulma-is-danger");
  await expect(tag).toHaveText("Tag danger");
  // Bulma 1.0.4's --bulma-radius: 0.375rem.
  await expect(tag).toHaveCSS("border-radius", "6px");
  const note = page.locator("div.bulma-notification.bulma-is-warning");
  await expect(note).toHaveText("Notice warning");
  await expect(note).not.toHaveCSS("background-color", "rgba(0, 0, 0, 0)");

  const result = await new AxeBuilder({ page }).include(".emvb-root").analyze();
  expect(
    result.violations
      .filter((v) => v.impact === "serious" || v.impact === "critical")
      .map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`),
  ).toEqual([]);
});

test("W-1142: the Bulma catalog renders natively, lays out, works by keyboard and passes axe", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  const slug = `kit-bulma-catalog-${unique()}`;
  await publishPage(
    author,
    await createPage(
      author,
      "Bulma catalog",
      layoutWith([
        el(
          "hero0001",
          "hero-banner",
          {
            title: "Hero title",
            subtitle: "Hero line",
            level: "1",
            color: "primary",
            size: "small",
          },
          [textEl("text0001", "Hero slot")],
        ),
        el("boxx0001", "box", {}, [textEl("text0002", "Boxed copy")]),
        el("mess0001", "message", { title: "Careful", text: "Message text", color: "danger" }),
        el("cols0001", "columns", { mobile: false, multiline: false, vcentered: false }, [
          el("colm0001", "column", { size: "one-third" }, [textEl("text0003", "Left column")]),
          el("colm0002", "column", { size: "auto" }, [textEl("text0004", "Right column")]),
        ]),
        el("medi0001", "media-object", { image: "/favicon.svg", alt: "Logo", imageSize: "64" }, [
          textEl("text0005", "Media copy"),
        ]),
        el("levl0001", "level", { items: "Posts | 3,456\nFollowers | 456K" }),
        el("brea0001", "breadcrumb", {
          label: "Breadcrumb",
          items: "Home | /\nGuides | /guides\nInstall",
          separator: "arrow",
        }),
        { id: "link0001", type: "link", props: { text: "Before pages", href: "/" } },
        el("page0001", "kit-pagination", {
          label: "Pagination",
          pages: 12,
          current: 6,
          url: "/page/{n}",
          previous: "Previous",
          next: "Next",
          align: "left",
        }),
        el("prog0001", "kit-progress", { label: "Upload", value: 40, color: "link" }),
        el("tabl0001", "table", {
          caption: "Plans",
          rows: "Plan | Price\nStarter | Free\nTeam | $8\nScale | $20",
          bordered: false,
          striped: true,
          narrow: false,
          hoverable: false,
          fullwidth: true,
        }),
      ]),
      slug,
    ),
  );

  const response = await page.goto(`/${slug}`);
  const html = (await response?.text()) ?? "";
  expect(html).not.toMatch(/class="[^"]*emvb-ext-missing/);
  expect(count(html, "/* emvb-ext-bulma */")).toBe(1);

  const hero = page.locator("section.bulma-hero.bulma-is-primary");
  await expect(hero.getByRole("heading", { name: "Hero title", level: 1 })).toBeVisible();
  await expect(hero).toContainText("Hero slot");
  await expect(hero).toHaveCSS("background-color", "rgb(0, 209, 178)");
  await expect(page.locator(".bulma-box")).toContainText("Boxed copy");
  await expect(page.locator(".bulma-box")).not.toHaveCSS("box-shadow", "none");
  const message = page.locator("article.bulma-message.bulma-is-danger");
  await expect(message.locator(".bulma-message-header")).toHaveText("Careful");
  await expect(message.locator(".bulma-message-body")).toContainText("Message text");

  // A one-third column and an auto column sit side by side and share the row.
  const left = await page.locator(".bulma-column.bulma-is-one-third").boundingBox();
  const right = await page.locator(".bulma-column", { hasText: "Right column" }).boundingBox();
  const row = await page.locator(".bulma-columns").boundingBox();
  expect(left && right && row).toBeTruthy();
  if (left && right && row) {
    expect(Math.abs(left.y - right.y)).toBeLessThan(2);
    expect(right.x).toBeGreaterThan(left.x + left.width - 2);
    expect(left.width / row.width).toBeGreaterThan(0.3);
    expect(left.width / row.width).toBeLessThan(0.37);
  }

  const media = page.locator("article.bulma-media");
  await expect(media.getByRole("img", { name: "Logo" })).toHaveJSProperty("width", 64);
  await expect(media.locator(".bulma-media-content")).toContainText("Media copy");
  const stats = page.locator(".bulma-level-item");
  await expect(stats).toHaveCount(2);
  const [first, second] = [await stats.nth(0).boundingBox(), await stats.nth(1).boundingBox()];
  expect(Math.abs((first?.y ?? 0) - (second?.y ?? 1))).toBeLessThan(2);

  const crumbs = page.getByRole("navigation", { name: "Breadcrumb" });
  await expect(crumbs.getByRole("link", { name: "Guides" })).toHaveAttribute("href", "/guides");
  await expect(crumbs.locator("[aria-current=page]")).toHaveText("Install");

  const pages = page.getByRole("navigation", { name: "Pagination" });
  await expect(pages.locator("[aria-current=page]")).toHaveText("6");
  await expect(pages.locator(".bulma-pagination-ellipsis")).toHaveCount(2);
  await page.getByRole("link", { name: "Before pages" }).focus();
  await page.keyboard.press("Tab");
  const previous = pages.getByRole("link", { name: "Previous" });
  await expect(previous).toBeFocused();
  await expect(previous).toHaveAttribute("href", "/page/5");
  await expect(previous).toHaveCSS("outline-style", "solid");

  const bar = page.getByRole("progressbar", { name: "Upload" });
  await expect(bar).toHaveAttribute("aria-valuenow", "40");
  const fill = await bar.evaluate((node) => {
    const width = Number.parseFloat(getComputedStyle(node, "::before").width);
    return width / node.getBoundingClientRect().width;
  });
  expect(fill).toBeGreaterThan(0.38);
  expect(fill).toBeLessThan(0.42);

  const table = page.locator("table.bulma-table.bulma-is-striped");
  await expect(table.getByRole("columnheader", { name: "Price" })).toBeVisible();
  await expect(table.locator("caption")).toHaveText("Plans");
  await expect(table.locator("tbody tr").nth(1)).not.toHaveCSS(
    "background-color",
    "rgba(0, 0, 0, 0)",
  );

  const result = await new AxeBuilder({ page }).include(".emvb-root").analyze();
  expect(
    result.violations
      .filter((v) => v.impact === "serious" || v.impact === "critical")
      .map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`),
  ).toEqual([]);
});

test("W-1101: a built page without Bulma elements gets none of the Bulma stylesheet", async ({
  request,
}) => {
  const slug = `kit-bulma-plain-${unique()}`;
  await publishPage(
    author,
    await createPage(
      author,
      "Plain page",
      layoutWith([{ id: "head0001", type: "heading", props: { text: "Plain", level: 1 } }]),
      slug,
    ),
  );
  const response = await request.get(`/${slug}`);
  expect(response.status()).toBe(200);
  const html = await response.text();
  expect(html).not.toContain("/* emvb-ext-bulma */");
  expect(html).not.toContain("--bulma-");
});

test("W-1156: on a dark page the Bulma elements switch to Bulma's dark theme and keep contrast", async ({
  page,
}) => {
  const slug = `kit-bulma-dark-${unique()}`;
  await publishPage(
    author,
    await createPage(
      author,
      "Bulma dark",
      {
        schemaVersion: 18,
        root: {
          id: "root0001",
          type: "container",
          props: {},
          // A dark host page: the root paints Bulma's own dark scheme background.
          style: { backgroundColor: "#14161a" },
          children: [
            el("card0001", "card", { title: "Dark card", body: "", level: "2" }, [
              textEl("text0001", "Card copy"),
            ]),
            el("boxx0001", "box", {}, [textEl("text0002", "Boxed copy")]),
            el("mess0001", "message", { title: "Careful", text: "Message text", color: "danger" }),
            el("note0001", "notification", { text: "Saved", color: "success" }),
            el("tagi0001", "tag", { text: "Beta", color: "info" }),
            el("butn0001", "link-button", {
              text: "Get started",
              href: "/start",
              color: "primary",
              size: "normal",
            }),
            el("levl0001", "level", { items: "Posts | 3,456\nFollowers | 456K" }),
            el("brea0001", "breadcrumb", {
              label: "Breadcrumb",
              items: "Home | /\nGuides | /guides\nInstall",
              separator: "arrow",
            }),
            el("page0001", "kit-pagination", {
              label: "Pagination",
              pages: 5,
              current: 2,
              url: "/page/{n}",
              previous: "Previous",
              next: "Next",
              align: "left",
            }),
            el("prog0001", "kit-progress", { label: "Upload", value: 40, color: "link" }),
            el("tabl0001", "table", {
              caption: "Plans",
              rows: "Plan | Price\nStarter | Free\nTeam | $8",
              bordered: false,
              striped: true,
              narrow: false,
              hoverable: false,
              fullwidth: true,
            }),
          ],
        },
      },
      slug,
    ),
  );

  const boxBackground = () =>
    page.locator(".bulma-box").evaluate((box) => getComputedStyle(box).backgroundColor);
  await page.emulateMedia({ colorScheme: "dark" });
  await page.goto(`/${slug}`);
  const axe = await new AxeBuilder({ page }).include(".emvb-ext--emvb-ext-bulma").analyze();
  expect(axe.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(", ")}`)).toEqual(
    [],
  );
  // Bulma's dark scheme main, not the light theme's white.
  await expect.poll(boxBackground).toBe("rgb(20, 22, 26)");

  // A Theme toggle's light choice beats the system's dark, as it does for Site styles colours.
  await page.evaluate(() => document.documentElement.setAttribute("data-emvb-theme", "light"));
  await expect.poll(boxBackground).toBe("rgb(255, 255, 255)");
  // And its dark choice applies without the system's.
  await page.emulateMedia({ colorScheme: "light" });
  await page.evaluate(() => document.documentElement.setAttribute("data-emvb-theme", "dark"));
  await expect.poll(boxBackground).toBe("rgb(20, 22, 26)");
});
