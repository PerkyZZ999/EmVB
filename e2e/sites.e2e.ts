import { expect, test, type APIRequestContext, type Frame, type Page } from "@playwright/test";
import {
  hostCss,
  loadSite,
  seedSite,
  siteNames,
  type SeededSite,
  type SiteFixture,
} from "../scripts/quality/sites.ts";
import { setUpEmvbOnce } from "./support/api.ts";
import { expectSubmission, submitAsVisitor } from "./support/forms.ts";
import { canvas, openEditor, overlay, saveDraft, unique } from "./support/helpers.ts";

/**
 * W-1185: every ecosystem fixture (packages/emvb/test/fixtures/sites/, built by
 * scripts/quality/sites.ts) seeded on the demo, its published pages read as a visitor, its page
 * edited, saved and published in the editor, and what the fixture is about checked: the blog's
 * archive pages, the translation and RTL page, the portfolio's images, the marketing form, popup
 * and A/B test, every kit's elements, the imported pages and header, and the host-CSS site's
 * style isolation. Weekly (EMVB_E2E_NIGHTLY), the blog at full size (EMVB_SITES_POSTS=10000); local
 * D1 makes posts several times slower, so EMVB_SITES_POSTS_CLOUDFLARE can size the Cloudflare one.
 */
setUpEmvbOnce();

const POSTS = Number(process.env["EMVB_SITES_POSTS"] ?? 45);
const PER_PAGE = 20;

const bodyText = async (page: Page) => (await page.locator("body").textContent()) ?? "";

type Check = (page: Page, seeded: SeededSite, request: APIRequestContext) => Promise<void>;

/**
 * The computed value of every property EmVB's own rules declare for each EmVB element: its own
 * class rule (`.emvb-e-<id>`) and its type's base rule (`.emvb-heading`). Weak defaults written
 * inside `:where()` (a button's colours) are the host's to override and are left out, as are
 * values relative to what the host may change (em, rem, %, inherit, currentColor, auto).
 */
function emvbOwnStyles(): Record<string, string> {
  const strong = /(?:^|[\s>])\.(emvb-[a-z0-9_-]+)\)?$/i;
  const relative =
    /(?:\d(?:r?em|ch|ex|%|vw|vh|lh|fr)\b|inherit|currentcolor|auto|initial|unset|revert)/i;
  const declared = new Map<Element, Set<string>>();
  const visit = (rules: CSSRuleList) => {
    for (const rule of rules) {
      if (rule instanceof CSSMediaRule) {
        if (matchMedia(rule.conditionText).matches) visit(rule.cssRules);
      } else if (rule instanceof CSSSupportsRule || rule instanceof CSSLayerBlockRule) {
        visit(rule.cssRules);
      } else if (rule instanceof CSSStyleRule) {
        let depth = 0;
        let start = 0;
        const selectors: string[] = [];
        const text = rule.selectorText;
        for (let i = 0; i <= text.length; i++) {
          const ch = text[i];
          if (ch === "(" || ch === "[") depth++;
          else if (ch === ")" || ch === "]") depth--;
          else if ((ch === "," && depth === 0) || i === text.length) {
            selectors.push(text.slice(start, i).trim());
            start = i + 1;
          }
        }
        for (const selector of selectors) {
          const own = strong.exec(selector)?.[1];
          if (!own || own.startsWith("emvb-s-") || own === "emvb-scope") continue;
          let found: NodeListOf<Element>;
          try {
            found = document.querySelectorAll(selector);
          } catch {
            continue;
          }
          for (const element of found) {
            const props = declared.get(element) ?? new Set<string>();
            for (let i = 0; i < rule.style.length; i++) {
              const prop = rule.style.item(i);
              if (!relative.test(rule.style.getPropertyValue(prop))) props.add(prop);
            }
            declared.set(element, props);
          }
        }
      }
    }
  };
  for (const sheet of document.styleSheets) {
    try {
      visit(sheet.cssRules);
    } catch {
      // another origin's sheet
    }
  }
  const order = [...document.querySelectorAll(".emvb-root, .emvb-root *")];
  const out: Record<string, string> = {};
  for (const [element, props] of declared) {
    const at = order.indexOf(element);
    if (at === -1) continue;
    const style = getComputedStyle(element);
    const key = `${at}:${element.tagName.toLowerCase()}.${[...element.classList].filter((c) => /^emvb-[a-z]/.test(c) && !c.startsWith("emvb-e-")).join(".")}`;
    // A unitless line height follows the font size, which only counts when EmVB sets it too.
    for (const prop of props) {
      if (prop === "line-height" && !props.has("font-size")) continue;
      out[`${key} ${prop}`] = style.getPropertyValue(prop);
    }
  }
  return out;
}

/** What differs between two `emvbOwnStyles` readings, as `element property: a -> b` lines. */
function changed(plain: Record<string, string>, host: Record<string, string>): string[] {
  return Object.keys(plain)
    .filter((key) => plain[key] !== host[key])
    .map((key) => `${key}: ${plain[key]} -> ${host[key] ?? "(gone)"}`);
}

const canvasFrame = async (page: Page): Promise<Frame> => {
  const handle = await page.locator("iframe[data-emvb-canvas]").elementHandle();
  const frame = await handle?.contentFrame();
  if (!frame) throw new Error("no canvas frame");
  await frame.locator(".emvb-root").first().waitFor();
  return frame;
};

const HOST_PROPS = [
  "color",
  "font-size",
  "font-weight",
  "display",
  "margin-top",
  "padding-top",
  "text-decoration-line",
];

/** The host's own header link, as computed: EmVB's CSS must not reach it. */
const hostLinkStyle = (page: Page) =>
  page
    .locator("body > header a")
    .first()
    .evaluate((a, props) => {
      const style = getComputedStyle(a);
      return Object.fromEntries(props.map((p) => [p, style.getPropertyValue(p)]));
    }, HOST_PROPS);

/** The parts that show on every fixture page carry their scope class there. */
const PAGE_PARTS = new Set(["header", "footer", "popup"]);

const CHECKS: Record<string, Check> = {
  async blog(page, seeded) {
    const pages = Math.ceil(seeded.posts / PER_PAGE);
    const archive = `/category/${seeded.category}`;
    const items = page.locator("[data-emvb-loop-item]");
    await page.goto(archive);
    await expect(page.getByRole("heading", { name: "Archive of the fixture blog" })).toBeVisible();
    await expect(items).toHaveCount(Math.min(PER_PAGE, seeded.posts));
    const first = await items.first().textContent();
    if (pages >= 2) {
      expect((await page.goto(`${archive}/page/2`))?.status()).toBe(200);
      await expect(items.first()).not.toHaveText(first ?? "");
      expect((await page.goto(`${archive}/page/${pages}`))?.status()).toBe(200);
      await expect(items).toHaveCount(seeded.posts - (pages - 1) * PER_PAGE);
      await expect(page.locator(".emvb-pagination")).toContainText(`${pages}`);
    }
    expect((await page.goto(`${archive}/page/${pages + 1}`))?.status()).toBe(404);
    // The home page's Loop: the 12 latest of the fixture's own posts.
    await page.goto(seeded.pages[0]?.path ?? "/");
    await expect(items).toHaveCount(Math.min(12, seeded.posts));
  },
  async multilingual(page, seeded) {
    const home = seeded.pages.find((p) => p.slug === "home");
    const fr = seeded.pages.find((p) => p.slug === "home-fr");
    const arabic = seeded.pages.find((p) => p.slug === "arabic");
    await page.goto(home?.path ?? "");
    await expect(page.locator(`a[hreflang="fr"]`).first()).toHaveAttribute("href", fr?.path ?? "");
    await page.goto(fr?.path ?? "");
    await expect(page.locator("html")).toHaveAttribute("lang", "fr");
    await expect(page.locator("[data-emvb-fallback]")).toHaveCount(0);
    await page.goto(arabic?.path ?? "");
    const root = page.locator(".emvb-root").first();
    await expect(root).toHaveAttribute("dir", "rtl");
    expect(await root.evaluate((el) => getComputedStyle(el).direction)).toBe("rtl");
  },
  async portfolio(page, seeded, request) {
    for (const p of seeded.pages) {
      await page.goto(p.path);
      const sources = await page
        .locator(".emvb-root img")
        .evaluateAll((imgs) =>
          imgs.map((img) => (img as HTMLImageElement).currentSrc || (img as HTMLImageElement).src),
        );
      expect(sources.length, p.path).toBeGreaterThanOrEqual(3);
      for (const src of new Set(sources)) {
        const response = await request.get(src);
        expect(response.status(), src).toBe(200);
        expect(response.headers()["content-type"], src).toMatch(/^image\//);
      }
    }
  },
  async marketing(page, seeded, request) {
    const launch = seeded.pages[0]?.path ?? "";
    await page.goto(launch);
    const text = await bodyText(page);
    const arms = ["Headline A: save hours", "Headline B: ship faster"].filter((t) =>
      text.includes(t),
    );
    expect(arms).toHaveLength(1);
    await page.locator("#open-offer").click();
    await expect(page.getByRole("dialog")).toContainText("20% off this week");
    await page.keyboard.press("Escape");
    await page.goto(launch);
    const email = `fixture-${unique()}@example.com`;
    await submitAsVisitor(page, email, "From the marketing fixture");
    await expectSubmission(request, seeded.formId ?? "", email);
  },
  async extensions(page, seeded) {
    for (const p of seeded.pages.filter((x) => x.slug.startsWith("kit-"))) {
      await page.goto(p.path);
      expect(
        await page.locator('.emvb-root [class*="emvb-ext--"]').count(),
        p.path,
      ).toBeGreaterThan(3);
      await expect(page.locator(".emvb-root .emvb-ext-missing")).toHaveCount(0);
    }
  },
  async "host-css"(page, seeded) {
    const target = seeded.pages[0];
    if (!target) throw new Error("no page");
    const plain = await page.context().newPage();
    try {
      await plain.goto(target.path);
      const plainStyles = await plain.evaluate(emvbOwnStyles);
      await openEditor(plain, target.id);
      const plainCanvas = await (await canvasFrame(plain)).evaluate(emvbOwnStyles);
      expect(Object.keys(plainStyles).length).toBeGreaterThan(30);

      // `page` serves the host's aggressive stylesheet as /site.css (published page and canvas).
      await page.goto(target.path);
      expect(changed(plainStyles, await page.evaluate(emvbOwnStyles)), "published page").toEqual(
        [],
      );
      await openEditor(page, target.id);
      expect(
        changed(plainCanvas, await (await canvasFrame(page)).evaluate(emvbOwnStyles)),
        "canvas",
      ).toEqual([]);

      // EmVB's CSS stays off the host's own markup: its header link computes alike beside an
      // EmVB page and on the host's own posts list.
      await page.goto(target.path);
      const beside = await hostLinkStyle(page);
      await page.goto("/posts");
      expect(beside).toEqual(await hostLinkStyle(page));
    } finally {
      await plain.close();
    }
  },
};

for (const name of siteNames()) {
  test(`W-1185: the ${name} fixture renders, edits, saves and publishes`, async ({
    page,
    request,
    baseURL,
  }) => {
    const site: SiteFixture = loadSite(name);
    const platform = test.info().project.name.toUpperCase();
    const posts = Math.min(
      Number(process.env[`EMVB_SITES_POSTS_${platform}`] ?? POSTS),
      site.posts?.count ?? 0,
    );
    // Seeding is setup, not what is checked: it may take up to a second a post (local D1 seeds a
    // few a second), then the checks get the same 180 s whatever the blog's size.
    const started = Date.now();
    test.setTimeout(180_000 + posts * 1000);
    const css = hostCss(site);
    if (css)
      await page.route("**/site.css", (route) =>
        route.fulfill({ contentType: "text/css", body: css }),
      );
    const seeded = await seedSite(request, baseURL ?? "", site, {
      prefix: `${name}-${unique()}-`,
      posts,
    });
    if (seeded.postSeconds)
      test.info().annotations.push({
        type: "posts",
        description: `${posts} posts in ${seeded.postSeconds.toFixed(0)} s`,
      });
    test.setTimeout(Date.now() - started + 180_000);
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));

    for (const p of seeded.pages) {
      const response = await page.goto(p.path);
      expect(response?.status(), p.path).toBe(200);
      await expect(page.locator(".emvb-root").first()).toBeAttached();
      const text = await bodyText(page);
      for (const expected of p.expect)
        expect(text, `${p.path} shows "${expected}"`).toContain(expected);
      for (const part of seeded.parts.filter((x) => PAGE_PARTS.has(x.type)))
        await expect(page.locator(`.emvb-s-${part.id}`), `${part.type} on ${p.path}`).toHaveCount(
          1,
        );
    }
    expect(errors, "page errors").toEqual([]);

    const target = seeded.pages.find((p) => p.slug === site.edit.page);
    if (!target) throw new Error(`no page ${site.edit.page}`);
    const edited = `${site.edit.heading} (edited)`;
    await openEditor(page, target.id, site.edit.heading);
    await canvas(page).getByRole("heading", { name: site.edit.heading, exact: true }).click();
    await overlay(page).getByLabel("Text", { exact: true }).fill(edited);
    await saveDraft(page);
    await overlay(page).getByRole("button", { name: "Publish", exact: true }).click();
    await expect(overlay(page).locator(".emvb-status")).toHaveText("Published");
    await page.goto(target.path);
    await expect(page.getByRole("heading", { name: edited, exact: true })).toBeVisible();

    await CHECKS[name]?.(page, seeded, request);
    expect(errors, "page errors").toEqual([]);
  });
}
