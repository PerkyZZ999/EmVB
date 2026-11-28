import { AxeBuilder } from "@axe-core/playwright";
import { expect, request as requestFactory, test, type APIRequestContext } from "@playwright/test";
import { createPage, ensureEmvbSetup, publishPage } from "./support/api.ts";
import { unique } from "./support/helpers.ts";

// W-1104: the Pure.css starter set (Table, Horizontal Menu, Grid) on production builds: native
// classes, the kit's stylesheet only where it is used, visible keyboard focus and no axe findings.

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

const T = (name: string) => `ext:emvb-ext-pure/${name}`;
const layoutWith = (children: unknown[]) => ({
  schemaVersion: 18,
  root: { id: "root0001", type: "container", props: {}, children },
});
const publish = async (title: string, children: unknown[]) => {
  const slug = `kit-pure-${unique()}`;
  await publishPage(author, await createPage(author, title, layoutWith(children), slug));
  return slug;
};

test("W-1104: Pure table, menu and grid render with native classes, focus and no axe findings", async ({
  page,
}) => {
  const slug = await publish("Pure starter set", [
    { id: "head0001", type: "heading", props: { text: "Pure starter set", level: 1 } },
    {
      id: "menu0001",
      type: T("horizontal-menu"),
      props: { label: "Main", items: "Home | /\nGuide | /guide\nContact | /contact", current: 2 },
    },
    {
      id: "tabl0001",
      type: T("table"),
      props: {
        caption: "Plans",
        rows: "Plan | Price\nStarter | Free\nTeam | $8\nScale | $20",
        variant: "striped",
      },
    },
    {
      id: "grid0001",
      type: T("grid-row"),
      props: {},
      children: [
        {
          id: "unit0001",
          type: T("grid-unit"),
          props: { width: "1-3" },
          children: [{ id: "text0001", type: "text", props: { text: "Left copy" } }],
        },
        {
          id: "unit0002",
          type: T("grid-unit"),
          props: { width: "2-3" },
          children: [{ id: "text0002", type: "text", props: { text: "Right copy" } }],
        },
      ],
    },
  ]);

  const response = await page.goto(`/${slug}`);
  const html = (await response?.text()) ?? "";
  expect(html.split("/* emvb-ext-pure */").length - 1).toBe(1);

  const nav = page.getByRole("navigation", { name: "Main" });
  await expect(nav).toHaveClass("pure-menu pure-menu-horizontal");
  const current = nav.getByRole("link", { name: "Guide" });
  await expect(current).toHaveAttribute("aria-current", "page");
  await expect(nav.locator("[aria-current]")).toHaveCount(1);
  await expect(current).toHaveCSS("color", "rgb(0, 0, 0)");
  // Pure's horizontal menu puts its items on one line.
  const boxes = await nav
    .getByRole("link")
    .evaluateAll((links) => links.map((a) => Math.round(a.getBoundingClientRect().top)));
  expect(new Set(boxes).size).toBe(1);
  await nav.getByRole("link", { name: "Home" }).focus();
  await page.keyboard.press("Tab");
  await expect(current).toBeFocused();
  await expect(current).toHaveCSS("outline-style", "solid");
  await expect(current).toHaveCSS("outline-width", "2px");

  const table = page.getByRole("table", { name: "Plans" });
  await expect(table).toHaveClass("pure-table pure-table-striped");
  await expect(table.getByRole("columnheader", { name: "Price" })).toHaveAttribute("scope", "col");
  await expect(table.locator("tbody td").first()).toHaveCSS(
    "background-color",
    "rgb(242, 242, 242)",
  );
  await expect(table.locator("tbody tr").nth(1).locator("td").first()).toHaveCSS(
    "background-color",
    "rgba(0, 0, 0, 0)",
  );

  const row = page.locator(".pure-g");
  await expect(row).toHaveCSS("display", "flex");
  const width = (selector: string) =>
    page.locator(selector).evaluate((el) => el.getBoundingClientRect().width);
  const full = await width(".pure-g");
  expect(Math.abs((await width(".pure-u-1-3")) - full / 3)).toBeLessThan(2);
  expect(Math.abs((await width(".pure-u-2-3")) - (full * 2) / 3)).toBeLessThan(2);
  await expect(page.locator(".pure-u-1-3")).toContainText("Left copy");

  const axe = await new AxeBuilder({ page }).include(".emvb-root").analyze();
  expect(
    axe.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`),
  ).toEqual([]);
});

test("W-1104: a built page without Pure elements gets none of Pure's CSS", async ({ request }) => {
  const slug = await publish("No Pure", [
    { id: "head0001", type: "heading", props: { text: "No Pure", level: 1 } },
  ]);
  const html = await (await request.get(`/${slug}`)).text();
  expect(html).not.toContain("/* emvb-ext-pure */");
  expect(html).not.toContain(".pure-");
});
