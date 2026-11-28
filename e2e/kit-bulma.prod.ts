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
