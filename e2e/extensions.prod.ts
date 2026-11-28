import { expect, request as requestFactory, test, type APIRequestContext } from "@playwright/test";
import {
  createPage,
  createThemePart,
  ensureEmvbSetup,
  publishPage,
  publishThemePart,
} from "./support/api.ts";
import { unique } from "./support/helpers.ts";

// W-1086: on production builds (the Node server and the Cloudflare Worker) astro.config never
// runs, so extension code reaches the server only through the entry `emvb()` generated at build
// time. The sample extension emvb-ext-hello must render there with its classes, stylesheet and
// runtime, and each of those once per response even when the header, the page and the footer
// all show its element.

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

const GREETING = "ext:emvb-ext-hello/greeting";

const layoutWith = (children: unknown[]) => ({
  schemaVersion: 18,
  root: { id: "root0001", type: "container", props: {}, children },
});
const greeting = (id: string, text: string) => ({ id, type: GREETING, props: { text } });
const count = (text: string, part: string) => text.split(part).length - 1;

test("the built server renders the extension's element, classes, stylesheet and runtime once (W-1086)", async ({
  page,
  request,
}) => {
  const slug = `ext-prod-${unique()}`;
  const id = await createPage(
    author,
    "Extension in production",
    layoutWith([
      { id: "head0001", type: "heading", props: { text: "Extension in production", level: 1 } },
      greeting("greet001", "Hello from the body"),
    ]),
    slug,
  );
  await publishPage(author, id);
  // A header and a footer with the element too, shown on this page only.
  const onlyHere = {
    schemaVersion: 1,
    rules: [
      {
        id: "this-page",
        op: "include",
        group: "singular",
        name: "entry",
        args: { collection: "emvb_pages", id },
      },
    ],
  };
  for (const [partType, text] of [
    ["header", "Hello from the header"],
    ["footer", "Hello from the footer"],
  ] as const) {
    // oxlint-disable-next-line no-await-in-loop -- two parts, one after the other
    const partId = await createThemePart(author, {
      title: `Extension ${partType} ${slug}`,
      partType,
      layout: layoutWith([greeting(`greet${partType.slice(0, 3)}`, text)]),
      conditions: onlyHere,
    });
    // oxlint-disable-next-line no-await-in-loop -- two parts, one after the other
    await publishThemePart(author, partId);
  }

  const response = await request.get(`/${slug}`);
  expect(response.status()).toBe(200);
  const html = await response.text();
  // The element rendered (no placeholder), with its allowlisted classes, in all three places.
  expect(html).not.toMatch(/class="[^"]*emvb-ext-missing/);
  expect(count(html, 'class="emvb-ext emvb-ext--emvb-ext-hello"')).toBe(3);
  expect(html).toMatch(/class="emvb-div-block( \S+)* hello-card"/);
  expect(html).toMatch(/class="emvb-heading( \S+)* hello-title hello-wave"/);
  for (const text of ["Hello from the header", "Hello from the body", "Hello from the footer"])
    expect(html).toContain(text);
  // The stylesheet and the runtime, once each for the whole response.
  expect(count(html, "/* emvb-ext-hello */")).toBe(1);
  expect(count(html, 'data-emvb-ext-runtime="emvb-ext-hello"')).toBe(1);

  await page.goto(`/${slug}`);
  const cards = page.locator(".emvb-ext > .hello-card");
  await expect(cards).toHaveCount(3);
  // The stylesheet styles the classes, and the runtime ran.
  expect(await cards.first().evaluate((el) => getComputedStyle(el).borderTopWidth)).toBe("2px");
  for (const card of await cards.all()) await expect(card).toHaveAttribute("data-hello-ready", "");
});

test("a built page without the extension's element gets none of its assets (W-1086)", async ({
  request,
}) => {
  const slug = `ext-prod-plain-${unique()}`;
  await publishPage(
    author,
    await createPage(
      author,
      "Plain in production",
      layoutWith([{ id: "head0001", type: "heading", props: { text: "Plain", level: 1 } }]),
      slug,
    ),
  );
  const response = await request.get(`/${slug}`);
  expect(response.status()).toBe(200);
  const html = await response.text();
  expect(html).not.toContain("hello-card");
  expect(html).not.toContain("/* emvb-ext-hello */");
  expect(html).not.toContain("data-emvb-ext-runtime");
  expect(html).not.toMatch(/\/\* emvb-ext-(bulma|carbon|pure|uikit) \*\//);
});

test("W-1104: a Pure link button keeps its primary style and keyboard focus", async ({ page }) => {
  const slug = `ext-pure-${unique()}`;
  const longLabel = "LongUnbrokenLabel".repeat(10);
  await publishPage(
    author,
    await createPage(
      author,
      "Pure link button",
      layoutWith([
        {
          id: "head0001",
          type: "heading",
          props: { text: "Pure link button", level: 1 },
        },
        {
          id: "link0001",
          type: "link",
          props: { text: "Previous link", href: "/" },
        },
        {
          id: "pure0001",
          type: "ext:emvb-ext-pure/link-button",
          props: { text: "Read the guide", href: "/guide", variant: "primary" },
        },
        {
          id: "pure0002",
          type: "ext:emvb-ext-pure/link-button",
          props: { text: longLabel, href: "/guide", variant: "default" },
        },
      ]),
      slug,
    ),
  );

  await page.goto(`/${slug}`);
  const link = page.getByRole("link", { name: "Read the guide" });
  await expect(link).toHaveAttribute("href", "/guide");
  await expect(link).toHaveCSS("background-color", "rgb(0, 104, 200)");
  await page.getByRole("link", { name: "Previous link" }).focus();
  await page.keyboard.press("Tab");
  await expect(link).toBeFocused();
  await expect(link).toHaveCSS("outline-width", "2px");
  await expect(link).toHaveCSS("outline-style", "solid");
  await page.setViewportSize({ width: 390, height: 850 });
  const longLink = page.getByRole("link", { name: longLabel });
  await expect(longLink).toHaveCSS("background-color", "rgb(230, 230, 230)");
  expect(
    await longLink.evaluate(
      (el) =>
        el.clientWidth > 0 &&
        el.scrollWidth <= el.clientWidth &&
        el.getBoundingClientRect().right <= window.innerWidth,
    ),
  ).toBe(true);
});

test("W-1101–W-1103: individual kit styles reach the built site", async ({ page }) => {
  const slug = `ext-kits-${unique()}`;
  await publishPage(
    author,
    await createPage(
      author,
      "Official kit elements",
      layoutWith([
        { id: "head0001", type: "heading", props: { text: "Official kit elements", level: 1 } },
        {
          id: "bulm0001",
          type: "ext:emvb-ext-bulma/card",
          props: { title: "Sample card", body: "Card body", level: "3" },
        },
        {
          id: "link0001",
          type: "link",
          props: { text: "Previous link", href: "/" },
        },
        {
          id: "carb0001",
          type: "ext:emvb-ext-carbon/link-button",
          props: { text: "Read the guide", href: "/guide", variant: "primary" },
        },
        {
          id: "uikt0001",
          type: "ext:emvb-ext-uikit/badge",
          props: { text: "5 updates" },
        },
      ]),
      slug,
    ),
  );

  const response = await page.goto(`/${slug}`);
  const html = await response?.text();
  for (const kit of ["bulma", "carbon", "uikit"]) {
    expect(count(html ?? "", `/* emvb-ext-${kit} */`)).toBe(1);
  }
  expect(html).not.toContain("/* emvb-ext-pure */");
  // Only UIkit ships a runtime (its accordion script), and the page has a UIkit element.
  expect(count(html ?? "", "data-emvb-ext-runtime")).toBe(1);
  expect(html).toContain('data-emvb-ext-runtime="emvb-ext-uikit"');

  const card = page.locator(".bulma-card");
  await expect(card.getByRole("heading", { name: "Sample card", level: 3 })).toBeVisible();
  await expect(card.getByText("Card body")).toBeVisible();
  await expect(card).toHaveCSS("border-radius", "12px");

  const link = page.getByRole("link", { name: "Read the guide" });
  await expect(link).toHaveAttribute("href", "/guide");
  await expect(link).toHaveCSS("background-color", "rgb(15, 98, 254)");
  await page.getByRole("link", { name: "Previous link" }).focus();
  await page.keyboard.press("Tab");
  await expect(link).toBeFocused();
  await expect(link).toHaveCSS("outline-style", "solid");

  const badge = page.locator("span.uk-badge");
  await expect(badge).toHaveText("5 updates");
  await expect(badge).toHaveCSS("background-color", "rgb(0, 105, 200)");
});
