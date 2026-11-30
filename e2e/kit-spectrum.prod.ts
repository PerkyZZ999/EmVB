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

const ext = (id: string, name: string, props: Record<string, unknown>, children?: unknown[]) => ({
  id,
  type: `ext:emvb-ext-spectrum/${name}`,
  props,
  ...(children ? { children } : {}),
});
const text = (id: string, value: string) => ({ id, type: "text", props: { text: value } });

test("W-1146: the Spectrum catalog renders on a built site, keyboard-reachable and accessible", async ({
  page,
}) => {
  const slug = `kit-spectrum-catalog-${unique()}`;
  await publishPage(
    author,
    await createPage(
      author,
      "Spectrum catalog",
      layoutWith([
        heading("Spectrum catalog"),
        ext("spcr0001", "kit-breadcrumbs", {
          items: "Home | /\nGuides | /guides\nCatalog",
          label: "Breadcrumbs",
        }),
        ext("spab0001", "action-button", {
          text: "Edit page",
          href: "/edit",
          size: "M",
          quiet: false,
        }),
        ext("spln0001", "text-link", { text: "Read the docs", href: "/docs", variant: "primary" }),
        ext("sptg0001", "tag", { text: "Design", size: "M" }),
        ext("spsl0001", "status-light", { text: "Approved", variant: "positive", size: "M" }),
        ext("spav0001", "avatar", { src: "/favicon.svg", alt: "Site logo", size: "300" }),
        ext("sphd0001", "kit-heading", { text: "Plans and pricing", level: "2", size: "XL" }),
        ext("spbd0001", "body-text", { text: "Pick the plan that fits.", size: "M" }),
        ext("spdt0001", "detail", { text: "Updated today", size: "M" }),
        ext("spwl0001", "well", {}, [text("text0001", "Inside the well")]),
        ext("spcd0001", "card", { title: "Pro plan", level: "3" }, [
          text("text0002", "Inside the card"),
        ]),
        ext("sppb0001", "progress-bar", { label: "Upload", value: 70, size: "M" }),
      ]),
      slug,
    ),
  );

  await page.goto(`/${slug}`);
  const nav = page.getByRole("navigation", { name: "Breadcrumbs" });
  await expect(nav.getByRole("link", { name: "Guides" })).toHaveAttribute("href", "/guides");
  await expect(nav.locator('[aria-current="page"]')).toHaveText("Catalog");

  // Tokens reach the new components from the wrapper.
  const action = page.getByRole("link", { name: "Edit page" });
  await expect(action).toHaveClass("spectrum-ActionButton spectrum-ActionButton--sizeM");
  await expect(action).not.toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
  await expect(page.getByRole("link", { name: "Read the docs" })).toHaveCSS(
    "color",
    "rgb(59, 99, 251)",
  );
  await expect(page.locator(".spectrum-Tag")).toHaveCSS("border-top-style", "solid");
  await expect(page.locator(".spectrum-StatusLight")).toHaveText("Approved");
  await expect(page.getByRole("img", { name: "Site logo" })).toHaveCSS("border-radius", /\d+px/);
  await expect(page.getByRole("heading", { level: 2, name: "Plans and pricing" })).toHaveClass(
    "spectrum-Heading spectrum-Heading--sizeXL",
  );
  await expect(page.locator(".spectrum-Well")).toContainText("Inside the well");
  await expect(page.locator(".spectrum-Well")).toHaveCSS("border-top-style", "solid");
  const card = page.locator(".spectrum-Card");
  await expect(card.getByRole("heading", { level: 3, name: "Pro plan" })).toBeVisible();
  await expect(card.locator(".spectrum-Card-description")).toContainText("Inside the card");

  const bar = page.getByRole("progressbar", { name: "Upload" });
  await expect(bar).toHaveAttribute("aria-valuenow", "70");
  // The fill width comes from extVars: 70% of the track.
  const ratio = await bar
    .locator(".spectrum-ProgressBar-fill")
    .evaluate(
      (el) =>
        el.getBoundingClientRect().width /
        (el.parentElement?.getBoundingClientRect().width ?? Number.NaN),
    );
  expect(ratio).toBeCloseTo(0.7, 2);

  // Keyboard: Tab walks the breadcrumb links, then the Action Button and the Link, each with focus.
  await nav.getByRole("link", { name: "Home" }).focus();
  await page.keyboard.press("Tab");
  await expect(nav.getByRole("link", { name: "Guides" })).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(action).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(page.getByRole("link", { name: "Read the docs" })).toBeFocused();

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

test("W-1146: on a dark page the Spectrum elements switch to Spectrum's dark tokens and keep contrast", async ({
  page,
}) => {
  const slug = `kit-spectrum-dark-${unique()}`;
  await publishPage(
    author,
    await createPage(
      author,
      "Spectrum dark",
      {
        schemaVersion: 18,
        root: {
          id: "root0001",
          type: "container",
          props: {},
          // A dark host page: the root paints Spectrum's own dark background.
          style: { backgroundColor: "#1d1d1d" },
          children: [
            ext("sphd0001", "kit-heading", { text: "Dark plans", level: "1", size: "XL" }),
            ext("spbd0001", "body-text", { text: "Pick the plan that fits.", size: "M" }),
            ext("spdt0001", "detail", { text: "Updated today", size: "M" }),
            ext("spln0001", "text-link", {
              text: "Read the docs",
              href: "/docs",
              variant: "primary",
            }),
            ext("spcr0001", "kit-breadcrumbs", {
              items: "Home | /\nCatalog",
              label: "Breadcrumbs",
            }),
            ext("spab0001", "action-button", {
              text: "Edit page",
              href: "/edit",
              size: "M",
              quiet: false,
            }),
            ext("spbt0001", "link-button", {
              text: "Read the guide",
              href: "/guide",
              variant: "accent",
              treatment: "fill",
            }),
            ext("spbg0001", "badge", { text: "Live", variant: "positive" }),
            ext("sptg0001", "tag", { text: "Design", size: "M" }),
            ext("spsl0001", "status-light", { text: "Approved", variant: "positive", size: "M" }),
            ext("spwl0001", "well", {}, [text("text0001", "Inside the well")]),
            ext("spcd0001", "card", { title: "Pro plan", level: "2" }, [
              text("text0002", "Inside the card"),
            ]),
            ext("sppb0001", "progress-bar", { label: "Upload", value: 70, size: "M" }),
          ],
        },
      },
      slug,
    ),
  );

  const headingColor = () =>
    page
      .getByRole("heading", { level: 1, name: "Dark plans" })
      .evaluate((el) => getComputedStyle(el).color);
  await page.emulateMedia({ colorScheme: "dark" });
  await page.goto(`/${slug}`);
  // Contrast first: Spectrum's light-theme text on this page fails it.
  const axe = await new AxeBuilder({ page }).include(".emvb-ext--emvb-ext-spectrum").analyze();
  expect(axe.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(", ")}`)).toEqual(
    [],
  );
  // Spectrum's dark gray 900 (light text), not the light theme's near-black.
  await expect.poll(headingColor).toBe("rgb(242, 242, 242)");

  // A Theme toggle's light choice beats the system's dark, as it does for Site styles colours.
  await page.evaluate(() => document.documentElement.setAttribute("data-emvb-theme", "light"));
  await expect.poll(headingColor).toBe("rgb(19, 19, 19)");
  // And its dark choice applies without the system's.
  await page.emulateMedia({ colorScheme: "light" });
  await page.evaluate(() => document.documentElement.setAttribute("data-emvb-theme", "dark"));
  await expect.poll(headingColor).toBe("rgb(242, 242, 242)");
});
