import { expect, test, type APIRequestContext } from "@playwright/test";
import { createPage, publishPage, setUpEmvbOnce } from "./support/api.ts";
import { unique, NO_SIGN_IN } from "./support/helpers.ts";

test.describe.configure({ mode: "serial" });

setUpEmvbOnce();

const loop = (id: string, collection: string, empty: string) => ({
  id,
  type: "loop",
  props: { collection, limit: 2, order: "title" },
  children: [
    { id: `${id}t`, type: "post-title", props: { level: 2 }, style: { color: "#207040" } },
    {
      id: `${id}e`,
      type: "loop-empty",
      props: {},
      children: [{ id: `${id}x`, type: "text", props: { text: empty } }],
    },
  ],
});

test("bindings read URL parameters and site settings, and Loops list real entries (W-307, W-308)", async ({
  request,
  page,
}) => {
  const tag = unique();
  const slug = `live-${tag}`;
  const id = await createPage(
    request,
    `Live ${tag}`,
    {
      schemaVersion: 17,
      root: {
        id: "root0001",
        type: "container",
        props: {},
        children: [
          {
            id: "head0001",
            type: "heading",
            props: { text: "Hello Friend", level: 1 },
            bind: { text: { source: "param", key: "name" } },
          },
          {
            id: "text0001",
            type: "text",
            props: { text: "Typed site title" },
            bind: { text: { source: "site", key: "title" } },
          },
          loop("loop0001", "posts", `No posts ${tag}`),
          loop("loop0002", "nothing_here", `Nothing yet ${tag}`),
        ],
      },
    },
    slug,
  );
  await publishPage(request, id);

  await page.goto(`/${slug}?name=${encodeURIComponent("<b>Ada</b>")}`);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("<b>Ada</b>");
  await expect(page.getByText("Typed site title")).toHaveCount(0);
  // The demo seeds posts: the first Loop lists up to two of them, the other one is empty.
  const items = page.locator(".emvb-loop-item");
  await expect(page.getByText(`No posts ${tag}`)).toHaveCount(0);
  const listed = await items.count();
  expect(listed).toBeGreaterThan(0);
  expect(listed).toBeLessThanOrEqual(2);
  await expect(page.getByText(`Nothing yet ${tag}`)).toBeVisible();

  await page.goto(`/${slug}`);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Hello Friend");
});

async function publishFilters(
  request: APIRequestContext,
  instantFilters: boolean,
  interactiveItem = false,
) {
  const slug = `loop-filters-${unique()}`;
  const id = await createPage(
    request,
    "Filterable collections",
    {
      schemaVersion: 18,
      root: {
        id: "root0001",
        type: "container",
        props: {},
        children: ["loop0001", "loop0002"].map((nodeId, index) => {
          const list = loop(nodeId, "posts", `No entries in list ${index + 1}`);
          return {
            id: list.id,
            type: list.type,
            children: interactiveItem
              ? [
                  ...list.children,
                  {
                    id: `${nodeId}a`,
                    type: "alert",
                    props: { variant: "info", text: "Visitor alert", dismissible: true },
                  },
                ]
              : list.children,
            props: {
              ...list.props,
              filterTaxonomy: "category",
              sortControls: true,
              instantFilters,
            },
          };
        }),
      },
    },
    slug,
  );
  await publishPage(request, id);
  return `/${slug}?from=journal`;
}

test("W-1111: the published GET form filters a collection without JavaScript", async ({
  browser,
  request,
}) => {
  const url = await publishFilters(request, false);
  const context = await browser.newContext({ javaScriptEnabled: false, storageState: NO_SIGN_IN });
  try {
    const page = await context.newPage();
    await page.goto(new URL(url, test.info().project.use.baseURL).href);
    const first = page.locator('[data-emvb-loop-filter="loop0001"]');
    const second = page.locator('[data-emvb-loop-filter="loop0002"]');
    await expect(first.getByRole("heading", { name: "Welcome" })).toBeVisible();
    await first.getByRole("combobox", { name: "Category" }).selectOption("updates");
    await first.getByRole("combobox", { name: "Sort by" }).selectOption("oldest");
    await first.getByRole("button", { name: "Apply filters" }).click();
    await expect(first.getByText("No entries in list 1")).toBeVisible();
    await expect(second.getByRole("heading", { name: "Welcome" })).toBeVisible();
    await expect(page).toHaveURL(
      /from=journal&emvb-loop0001-term=updates&emvb-loop0001-order=oldest/,
    );
    await expect(first.getByRole("combobox", { name: "Category" })).toHaveValue("updates");
  } finally {
    await context.close();
  }
});

test("W-1111: instant filtering keeps the document and other Loop selections", async ({
  page,
  request,
}) => {
  await page.goto(await publishFilters(request, true));
  const first = page.locator('[data-emvb-loop-filter="loop0001"]');
  const second = page.locator('[data-emvb-loop-filter="loop0002"]');
  await expect(first).toHaveAttribute("data-emvb-loop-instant", "");
  await page.locator("body").evaluate((body) => body.setAttribute("data-kept-document", ""));

  await first.getByRole("combobox", { name: "Category" }).selectOption("updates");
  const apply = first.getByRole("button", { name: "Apply filters" });
  await apply.click();
  await expect(first.getByRole("status")).toHaveText("Results updated.");
  await expect(first.getByText("No entries in list 1")).toBeVisible();
  await expect(apply).toBeFocused();
  await expect(second.getByRole("heading", { name: "Welcome" })).toBeVisible();

  await second.getByRole("combobox", { name: "Category" }).selectOption("updates");
  await second.getByRole("button", { name: "Apply filters" }).click();
  await expect(second.getByText("No entries in list 2")).toBeVisible();
  await expect(page.locator("body")).toHaveAttribute("data-kept-document", "");
  const params = new URL(page.url()).searchParams;
  expect(params.get("emvb-loop0001-term")).toBe("updates");
  expect(params.get("emvb-loop0002-term")).toBe("updates");
  expect(params.get("from")).toBe("journal");

  await page.goBack();
  await expect(second.getByRole("heading", { name: "Welcome" })).toBeVisible();
  await expect(first.getByText("No entries in list 1")).toBeVisible();

  await page.goto(`${page.url()}&emvb-loop0002-term=updates`);
  await expect(second.getByText("No entries in list 2")).toBeVisible();
  await second.getByRole("combobox", { name: "Category" }).selectOption("general");
  await second.getByRole("button", { name: "Apply filters" }).click();
  await expect(second.getByRole("status")).toHaveText("Results updated.");
  await expect(second.getByRole("heading", { name: "Welcome" })).toHaveCSS(
    "color",
    "rgb(32, 112, 64)",
  );
});

test("W-1111: a template with its own widget script keeps normal navigation", async ({
  page,
  request,
}) => {
  await page.goto(await publishFilters(request, true, true));
  const first = page.locator('[data-emvb-loop-filter="loop0001"]');
  await expect(first.getByRole("heading", { name: "Welcome" })).toBeVisible();
  await expect(first).not.toHaveAttribute("data-emvb-loop-instant");
  await page.locator("body").evaluate((body) => body.setAttribute("data-kept-document", ""));
  await first.getByRole("combobox", { name: "Category" }).selectOption("updates");
  await first.getByRole("button", { name: "Apply filters" }).click();
  await expect(first.getByText("No entries in list 1")).toBeVisible();
  await expect(page.locator("body")).not.toHaveAttribute("data-kept-document");
});
