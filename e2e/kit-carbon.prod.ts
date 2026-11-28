import { AxeBuilder } from "@axe-core/playwright";
import { expect, request as requestFactory, test, type APIRequestContext } from "@playwright/test";
import { createPage, ensureEmvbSetup, publishPage } from "./support/api.ts";
import { unique } from "./support/helpers.ts";

// W-1102: the Carbon kit's 1.5 starter elements on a built site (Node server and Cloudflare
// Worker): native cds-- classes, Carbon's look, keyboard focus, axe, and the kit's CSS only on
// pages that use it.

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

const KIT = "ext:emvb-ext-carbon";
const layoutWith = (children: unknown[]) => ({
  schemaVersion: 18,
  root: { id: "root0001", type: "container", props: {}, children },
});
const publish = async (title: string, children: unknown[]) => {
  const slug = `kit-carbon-${unique()}`;
  await publishPage(author, await createPage(author, title, layoutWith(children), slug));
  return `/${slug}`;
};

test("W-1102: Carbon starter elements render with native classes, focus and no axe findings", async ({
  page,
}) => {
  const url = await publish("Carbon kit", [
    { id: "head0001", type: "heading", props: { text: "Carbon kit", level: 1 } },
    { id: "link0001", type: "link", props: { text: "Previous link", href: "/" } },
    {
      id: "btn00001",
      type: `${KIT}/link-button`,
      props: { text: "Primary action", href: "/guide", variant: "primary" },
    },
    {
      id: "btn00002",
      type: `${KIT}/link-button`,
      props: { text: "Delete draft", href: "/delete", variant: "danger" },
    },
    { id: "tag00001", type: `${KIT}/tag`, props: { label: "Beta", type: "blue" } },
    {
      id: "tile0001",
      type: `${KIT}/tile`,
      props: { heading: "Plan details", level: "3" },
      children: [{ id: "text0001", type: "text", props: { text: "Author copy in the tile" } }],
    },
    {
      id: "note0001",
      type: `${KIT}/inline-notification`,
      props: { kind: "error", title: "Save failed", subtitle: "Try again later." },
    },
    {
      id: "note0002",
      type: `${KIT}/inline-notification`,
      props: { kind: "success", title: "Saved", subtitle: "" },
    },
  ]);

  const response = await page.goto(url);
  const html = (await response?.text()) ?? "";
  expect(html.split("/* emvb-ext-carbon */").length - 1).toBe(1);

  const primary = page.getByRole("link", { name: "Primary action" });
  await expect(primary).toHaveClass(/\bcds--btn cds--emvb-link cds--btn--primary\b/);
  await expect(primary).toHaveCSS("background-color", "rgb(15, 98, 254)");
  const danger = page.getByRole("link", { name: "Delete draft" });
  await expect(danger).toHaveClass(/\bcds--btn--danger\b/);
  await expect(danger).toHaveCSS("background-color", "rgb(218, 30, 40)");

  await page.getByRole("link", { name: "Previous link" }).focus();
  await page.keyboard.press("Tab");
  await expect(primary).toBeFocused();
  await expect(primary).toHaveCSS("outline-style", "solid");
  await expect(primary).toHaveCSS("outline-width", "2px");
  await page.keyboard.press("Tab");
  await expect(danger).toBeFocused();
  await expect(danger).toHaveCSS("outline-style", "solid");

  const tag = page.locator(".cds--tag.cds--tag--blue");
  await expect(tag.locator(".cds--tag__label")).toHaveText("Beta");
  await expect(tag).toHaveCSS("background-color", "rgb(208, 226, 255)");

  const tile = page.locator(".cds--tile");
  await expect(tile.getByRole("heading", { name: "Plan details", level: 3 })).toBeVisible();
  await expect(tile.getByText("Author copy in the tile")).toBeVisible();
  await expect(tile).toHaveCSS("background-color", "rgb(244, 244, 244)");

  const error = page.getByRole("alert");
  await expect(error).toHaveClass(/\bcds--inline-notification--error\b/);
  await expect(error).toContainText("Save failed");
  await expect(error.locator(".cds--inline-notification__subtitle")).toHaveText("Try again later.");
  await expect(error).toHaveCSS("border-left-color", "rgb(250, 77, 86)");
  await expect(page.getByRole("status").filter({ hasText: "Saved" })).toHaveClass(
    /\bcds--inline-notification--success\b/,
  );

  const result = await new AxeBuilder({ page }).analyze();
  expect(
    result.violations
      .filter((v) => v.impact === "serious" || v.impact === "critical")
      .map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`),
  ).toEqual([]);
});

test("W-1102: a built page without Carbon elements gets none of the kit's CSS", async ({
  request,
}) => {
  const url = await publish("No Carbon", [
    { id: "head0001", type: "heading", props: { text: "No Carbon", level: 1 } },
  ]);
  const response = await request.get(url);
  expect(response.status()).toBe(200);
  const html = await response.text();
  expect(html).not.toContain("/* emvb-ext-carbon */");
  expect(html).not.toContain("cds--");
});
