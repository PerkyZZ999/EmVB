import { AxeBuilder } from "@axe-core/playwright";
import { expect, request as requestFactory, test, type APIRequestContext } from "@playwright/test";
import { createPage, ensureEmvbSetup, publishPage } from "./support/api.ts";
import { unique } from "./support/helpers.ts";

// W-1105: the Spectrum CSS starter elements on built sites (Node server and Cloudflare Worker).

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

const layoutWith = (children: unknown[]) => ({
  schemaVersion: 18,
  root: { id: "root0001", type: "container", props: {}, children },
});
const heading = (text: string) => ({ id: "head0001", type: "heading", props: { text, level: 1 } });

test("W-1105: Spectrum Button, Badge and Divider render with Spectrum's classes and styles", async ({
  page,
}) => {
  const slug = `kit-spectrum-${unique()}`;
  await publishPage(
    author,
    await createPage(
      author,
      "Spectrum elements",
      layoutWith([
        heading("Spectrum elements"),
        { id: "link0001", type: "link", props: { text: "Previous link", href: "/" } },
        {
          id: "spbt0001",
          type: "ext:emvb-ext-spectrum/link-button",
          props: { text: "Read the guide", href: "/guide", variant: "accent", treatment: "fill" },
        },
        {
          id: "spbg0001",
          type: "ext:emvb-ext-spectrum/badge",
          props: { text: "Live", variant: "positive" },
        },
        { id: "spdv0001", type: "ext:emvb-ext-spectrum/separator", props: { size: "l" } },
      ]),
      slug,
    ),
  );

  const response = await page.goto(`/${slug}`);
  const html = (await response?.text()) ?? "";
  expect(html.split("/* emvb-ext-spectrum */").length - 1).toBe(1);
  expect(html).not.toMatch(/\/\* emvb-ext-(bulma|carbon|hello|pure|uikit) \*\//);
  expect(html).toContain(
    'class="spectrum-Button spectrum-Button--accent spectrum-Button--fill"><span class="spectrum-Button-label">Read the guide</span>',
  );

  const link = page.getByRole("link", { name: "Read the guide" });
  await expect(link).toHaveAttribute("href", "/guide");
  // The tokens reach the element from the wrapper: accent fill is Spectrum's blue, not transparent.
  await expect(link).toHaveCSS("background-color", "rgb(59, 99, 251)");
  await page.getByRole("link", { name: "Previous link" }).focus();
  await page.keyboard.press("Tab");
  await expect(link).toBeFocused();
  // Spectrum draws its keyboard focus ring as a box-shadow on ::after, with a short transition.
  await expect
    .poll(() => link.evaluate((el) => getComputedStyle(el, "::after").boxShadow))
    .toMatch(/^rgb\(\d+, \d+, \d+\) 0px 0px 0px [1-9]/);

  const badge = page.locator("span.spectrum-Badge.spectrum-Badge--positive");
  await expect(badge.locator(".spectrum-Badge-label")).toHaveText("Live");
  await expect(badge).toHaveCSS("background-color", "rgb(5, 131, 78)");
  await expect(page.locator("hr.spectrum-Divider.spectrum-Divider--sizeL")).toHaveCSS(
    "block-size",
    "4px",
  );
  // The tokens stay on the wrapper: the page root gets none of them.
  expect(
    await page.evaluate(() =>
      getComputedStyle(document.documentElement).getPropertyValue("--spectrum-blue-800"),
    ),
  ).toBe("");

  const axe = await new AxeBuilder({ page }).include(".emvb-ext--emvb-ext-spectrum").analyze();
  expect(axe.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(", ")}`)).toEqual(
    [],
  );
});

test("W-1105: a built page without Spectrum elements gets no Spectrum CSS", async ({ request }) => {
  const slug = `kit-spectrum-plain-${unique()}`;
  await publishPage(
    author,
    await createPage(author, "No Spectrum", layoutWith([heading("No Spectrum")]), slug),
  );
  const response = await request.get(`/${slug}`);
  expect(response.status()).toBe(200);
  const html = await response.text();
  expect(html).not.toContain("/* emvb-ext-spectrum */");
  expect(html).not.toMatch(/\.spectrum-|--spectrum-/);
});
