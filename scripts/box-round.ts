/**
 * The automated box test round (W-943, W-1084; one command since W-1096): a page with the 1.4
 * features on the node demo (a sticky header that hides while scrolling, a mega menu, a Search
 * form, a Theme toggle, an off-canvas panel), every screen through axe (wcag2a/aa, serious and
 * critical), sideways overflow and console errors, at desktop 1440, laptop 1280 and phone 390,
 * light and dark; then the editor and admin screens. The hands-on part stays a checklist.
 *
 *   bun scripts/box-round.ts [--logs <dir>] [--port 6511] [--base <url of a running node demo>] [--deep]
 *
 * `--deep` (W-1186, verify's nightly `a11y` job) adds every admin screen and dialog and the
 * editor's panels in light, dark, French, forced colours and the pseudo-locale; every element on
 * one published page with forced colours, reduced motion and reflow at 200 % and 400 % zoom; a
 * right-to-left site; long and unusual text.
 *
 * Without --base it starts the node demo itself, on fresh data in the logs folder. Findings go to
 * <logs>/findings.json with a screenshot per screen. Exits non-zero on any defect other than the
 * known ones of EmDash's own admin (KNOWN).
 */
import { AxeBuilder } from "@axe-core/playwright";
import { chromium, type Page } from "@playwright/test";
import { mkdir, rm } from "node:fs/promises";
import { join, resolve } from "node:path";
import { parentChildRefusal } from "../packages/emvb/src/core/arrange.ts";
import { ELEMENTS, type ElementType } from "../packages/emvb/src/core/elements/index.ts";
import type { LayoutNode } from "../packages/emvb/src/core/schema/layout.ts";

const ROOT = join(import.meta.dir, "..");
const option = (name: string) => {
  const i = process.argv.indexOf(`--${name}`);
  return i === -1 ? undefined : process.argv[i + 1];
};
const out = resolve(option("logs") ?? join(ROOT, ".verify", "box"));
const port = Number(option("port") ?? 6511);
const given = option("base");
const deep = process.argv.includes("--deep");
/** Elements that need other content to render (a form, a theme part, a collection): left out. */
const SKIP_KIT = new Set<string>(["part-ref", "loop", "loop-empty", "form"]);
const stub = (type: string) => ({ id: "stub", type, props: {} }) as LayoutNode;
const base = given ?? `http://127.0.0.1:${port}`;
const executablePath = process.env["EMVB_CHROMIUM"] ?? "/usr/bin/chromium";
await mkdir(out, { recursive: true });

/** Findings in EmDash's own admin chrome, not EmVB's: noted, not failed. */
const KNOWN = [
  // EmDash's account button: its aria-label "Dev Admin" leaves out its visible initials.
  { where: /^(deep )?admin /, rule: "label-content-name-mismatch", html: 'aria-label="Dev Admin"' },
  // EmDash's edit toolbar on public pages for a signed-in user (W-1186: seen with forced colours).
  { where: /^deep (rtl )?public /, rule: "color-contrast", html: "emdash-tb-" },
  // The pseudo-locale accents the score's name but not its visible "A11y" (a fixed abbreviation,
  // also in French): an artefact of the test locale, not of any real language.
  { where: /^deep pseudo /, rule: "label-content-name-mismatch", html: "emvb-a11y-score" },
];

/** A value deep in a JSON answer (`at(json, "data", "item", "id")`), or undefined. */
const at = (value: unknown, ...path: string[]): unknown =>
  path.reduce<unknown>(
    (v, key) =>
      v !== null && typeof v === "object" ? (v as Record<string, unknown>)[key] : undefined,
    value,
  );
const px = (value: number) => ({ value, unit: "px" });
const layout = (children: unknown[]) => ({
  schemaVersion: 18,
  root: { id: "root0001", type: "container", props: {}, children },
});

type Finding = { kind: "ok" | "defect" | "note" | "known"; where: string; detail: string };
const findings: Finding[] = [];
const note = (kind: Finding["kind"], where: string, detail: string) => {
  findings.push({ kind, where, detail });
  process.stdout.write(`${kind.padEnd(6)} ${where}: ${detail}\n`);
};

async function upAt(url: string, seconds: number) {
  const until = Date.now() + seconds * 1000;
  while (Date.now() < until) {
    try {
      // oxlint-disable-next-line no-await-in-loop -- polls until the server answers
      await fetch(url, { signal: AbortSignal.timeout(5000) });
      return true;
    } catch {
      // oxlint-disable-next-line no-await-in-loop -- same
      await Bun.sleep(1000);
    }
  }
  return false;
}

// The node demo on its own fresh data and Vite cache (EMVB_VITE_CACHE, if the caller set one).
const demo = given
  ? undefined
  : Bun.spawn(
      // --ignore-lock: Astro 7.4 allows one locked dev server per folder, and e2e runs may have one.
      [
        "setsid",
        "bun",
        "x",
        "astro",
        "dev",
        "--host",
        "127.0.0.1",
        "--port",
        String(port),
        "--ignore-lock",
      ],
      {
        cwd: join(ROOT, "demos/node"),
        env: {
          ...process.env,
          ASTRO_DEV_BACKGROUND: "1",
          EMVB_DEMO_DATA: join(out, "data"),
        },
        stdout: Bun.file(join(out, "demo.log")),
        stderr: "ignore",
      },
    );
const stopDemo = async () => {
  if (!demo) return;
  try {
    process.kill(-demo.pid, "SIGTERM");
  } catch {
    // Already gone.
  }
  await Promise.race([demo.exited, Bun.sleep(5000)]);
  try {
    process.kill(-demo.pid, "SIGKILL");
  } catch {
    // Already gone.
  }
};
if (demo) await mkdir(join(out, "data"), { recursive: true });
// Its own Vite cache (EMVB_VITE_CACHE) starts as a copy of the demo's usual one when that is newer,
// so the box round's server doesn't optimise every dependency again (W-1096).
const ownCache = process.env["EMVB_VITE_CACHE"];
if (demo && ownCache) {
  const meta = (dir: string) => join(ROOT, "demos/node", dir, "deps/_metadata.json");
  const mtime = (dir: string) => Bun.file(meta(dir)).lastModified;
  if (
    (await Bun.file(meta("node_modules/.vite")).exists()) &&
    (!(await Bun.file(meta(ownCache)).exists()) || mtime(ownCache) < mtime("node_modules/.vite"))
  ) {
    await rm(join(ROOT, "demos/node", ownCache), { recursive: true, force: true });
    await Bun.spawn([
      "cp",
      "-a",
      "--reflink=auto",
      join(ROOT, "demos/node/node_modules/.vite"),
      join(ROOT, "demos/node", ownCache),
    ]).exited;
  }
}
if (!(await upAt(`${base}/`, 300))) {
  await stopDemo();
  throw new Error(`the node demo didn't answer on ${base}`);
}

const browser = await chromium.launch({ executablePath });
const context = await browser.newContext({ baseURL: base });
context.setDefaultTimeout(30_000);
const page = await context.newPage();
/** Runs one step; a failure is a finding, not the end of the round. */
async function step(where: string, run: () => Promise<void>) {
  try {
    await run();
  } catch (error) {
    note("defect", where, `step failed: ${String((error as Error).message).split("\n")[0]}`);
    await page
      .screenshot({ path: `${out}/${where.replaceAll(" ", "-")}-failed.png` })
      .catch(() => undefined);
  }
}
const consoleErrors: string[] = [];
page.on("console", (m) => {
  if (m.type() === "error") consoleErrors.push(`${page.url()} :: ${m.text()}`);
});
page.on("pageerror", (e) => consoleErrors.push(`pageerror ${page.url()} :: ${e.message}`));

/** A cold dev server reloads the page while Vite optimises dependencies: retry the visit. */
async function visit(path: string) {
  for (let i = 0; i < 6; i++) {
    try {
      // oxlint-disable-next-line no-await-in-loop -- retries
      await page.goto(path, { timeout: 120_000 });
      // oxlint-disable-next-line no-await-in-loop -- same
      await page.waitForLoadState("networkidle", { timeout: 30_000 }).catch(() => undefined);
      return;
    } catch (error) {
      if (i === 5) throw error;
      // oxlint-disable-next-line no-await-in-loop -- same
      await page.waitForTimeout(3000);
    }
  }
}

try {
  await visit("/_emdash/api/setup/dev-bypass?redirect=/_emdash/admin");
  await page.waitForURL("**/_emdash/admin**", { timeout: 180_000 });
  await visit("/_emdash/admin/plugins/emvb/pages");
  const welcome = page.getByRole("button", { name: "Get Started" });
  await welcome.waitFor({ timeout: 15_000 }).catch(() => undefined);
  if (await welcome.isVisible()) await welcome.click();
  const action = page.getByRole("button", { name: /^(Set up|Upgrade) EmVB$/ });
  const ready = page.locator('[data-emvb-setup="ready"]');
  await action.or(ready).first().waitFor({ timeout: 120_000 });
  if (await action.isVisible()) await action.click();
  await ready.waitFor({ timeout: 60_000 });

  const api = async (method: string, path: string, body?: unknown) => {
    const res = await context.request.fetch(path, {
      method,
      headers: {
        "X-EmDash-Request": "1",
        ...(body === undefined ? {} : { "content-type": "application/json" }),
      },
      ...(body === undefined ? {} : { data: JSON.stringify(body) }),
    });
    return { status: res.status(), json: (await res.json().catch(() => null)) as unknown };
  };
  const create = async (collection: string, data: Record<string, unknown>, slug: string) =>
    String(
      at(
        (await api("POST", `/_emdash/api/content/${collection}`, { data, slug })).json,
        "data",
        "item",
        "id",
      ) ?? "",
    );
  const publish = async (collection: string, id: string) => {
    const got = await api("GET", `/_emdash/api/content/${collection}/${id}`);
    return (
      await api("POST", `/_emdash/api/content/${collection}/${id}/publish`, {
        _rev: at(got.json, "data", "_rev"),
      })
    ).status;
  };
  const tag = Date.now().toString(36);

  const sectionId = await create(
    "emvb_theme_parts",
    {
      title: `Box mega ${tag}`,
      part_type: "section",
      layout: layout([
        { id: "mgah0001", type: "heading", props: { text: "Products", level: 2 } },
        { id: "mgal0001", type: "link", props: { text: "All products", href: "/products" } },
      ]),
      conditions: { schemaVersion: 1, rules: [] },
    },
    `box-mega-${tag}`,
  );
  await publish("emvb_theme_parts", sectionId);
  const panelTitle = `Box menu ${tag}`;
  const panelId = await create(
    "emvb_theme_parts",
    {
      title: panelTitle,
      part_type: "popup",
      layout: layout([{ id: "pnlh0001", type: "heading", props: { text: panelTitle, level: 2 } }]),
      conditions: {
        schemaVersion: 1,
        rules: [
          { id: "default-entire", op: "include", group: "general", name: "entire_site", args: {} },
        ],
      },
      triggers: {
        schemaVersion: 1,
        open: [{ type: "click", selector: `#open-${tag}` }],
        advanced: {},
        panel: { edge: "left", size: "narrow" },
      },
    },
    `box-panel-${tag}`,
  );
  await publish("emvb_theme_parts", panelId);

  const slug = `box-round-${tag}`;
  const pageId = await create(
    "emvb_pages",
    {
      title: "Box round",
      layout: layout([
        {
          id: "head0001",
          type: "container",
          props: {},
          style: {
            position: "sticky",
            top: px(0),
            backgroundColor: "#ffffff",
            flexDirection: "row",
            flexWrap: "wrap",
            gap: px(16),
            motion: { sticky: { background: "#f4f4f5", hide: true, distance: 100 } },
          },
          children: [
            {
              id: "menu0001",
              type: "menu",
              props: { direction: "row", label: "Primary" },
              children: [
                {
                  id: "item0001",
                  type: "menu-item",
                  props: { text: "Products", panelPartId: sectionId, wide: true },
                  children: [],
                },
                {
                  id: "item0002",
                  type: "menu-item",
                  props: { text: "About", href: "/about" },
                  children: [],
                },
              ],
            },
            { id: "srch0001", type: "search-form", props: {} },
            { id: "thme0001", type: "theme-toggle", props: {} },
            { id: "butn0001", type: "button", props: { text: "Menu" }, htmlId: `open-${tag}` },
          ],
        },
        { id: "h1000001", type: "heading", props: { text: "Box round", level: 1 } },
        {
          id: "text0001",
          type: "text",
          props: { text: "A page with the 1.4 elements for the box test round." },
        },
        { id: "spac0001", type: "spacer", props: { height: px(1200) } },
      ]),
    },
    slug,
  );
  await publish("emvb_pages", pageId);

  const audit = async (where: string, target: Page = page, legacy = false) => {
    // The editor canvas and template previews are sandboxed frames without scripts: axe can't run
    // in them and would wait for them forever, so it checks the page around them (as W-943 did).
    const axe = await Promise.race([
      new AxeBuilder({ page: target })
        .withTags(["wcag2a", "wcag2aa"])
        .setLegacyMode(legacy)
        .options({ iframes: false })
        .analyze(),
      Bun.sleep(90_000).then(() => {
        throw new Error("axe took over 90 s");
      }),
    ]);
    const bad = axe.violations.filter((v) => v.impact === "serious" || v.impact === "critical");
    const known = (v: (typeof bad)[number]) =>
      KNOWN.some(
        (k) =>
          k.where.test(where) && k.rule === v.id && v.nodes.every((n) => n.html.includes(k.html)),
      );
    const overflow = await target.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth + 1,
    );
    if (overflow) {
      const wide = await target.evaluate(() =>
        [...document.querySelectorAll("body *")]
          .filter((el) => el.getBoundingClientRect().right > window.innerWidth + 1)
          .slice(0, 6)
          .map(
            (el) =>
              `${el.tagName.toLowerCase()}.${String(el.className).slice(0, 60)} right=${Math.round(el.getBoundingClientRect().right)}`,
          ),
      );
      note("note", `${where} overflow`, wide.join(" | "));
    }
    const real = bad.filter((v) => !known(v));
    const detail = `axe ${bad.length} serious/critical${bad.length ? ` (${bad.map((v) => `${v.id}×${v.nodes.length}${known(v) ? " known" : ""}`).join(", ")})` : ""}, ${overflow ? "SIDEWAYS OVERFLOW" : "no overflow"}`;
    note(real.length || overflow ? "defect" : bad.length ? "known" : "ok", where, detail);
    for (const v of bad)
      for (const n of v.nodes.slice(0, 3))
        note(
          "note",
          `${where} ${v.id}`,
          `${n.target.join(" ")} :: ${n.html.slice(0, 160)} :: ${(n.failureSummary ?? "").replaceAll("\n", " ").slice(0, 200)}`,
        );
    await target.screenshot({ path: `${out}/${where.replaceAll(" ", "-")}.png` });
  };

  for (const [device, width] of [
    ["desktop", 1440],
    ["laptop", 1280],
    ["phone", 390],
  ] as const) {
    for (const scheme of ["light", "dark"] as const) {
      // oxlint-disable-next-line no-await-in-loop -- one screen after another
      await step(`public ${device} ${scheme}`, async () => {
        await page.setViewportSize({ width, height: 900 });
        await page.emulateMedia({ colorScheme: scheme });
        await page.goto(`/${slug}`);
        await page.getByRole("heading", { level: 1, name: "Box round" }).waitFor();
        await audit(`public ${device} ${scheme}`);
      });
    }
  }
  await page.emulateMedia({ colorScheme: "light" });

  // Mega panel by keyboard, then the off-canvas panel, at desktop.
  await step("public panels", async () => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(`/${slug}`);
    const products = page
      .getByRole("navigation", { name: "Primary" })
      .locator("summary", { hasText: "Products" });
    await products.focus();
    await page.keyboard.press("Enter");
    const mega = page.locator(".emvb-menu-panel--mega");
    await mega
      .first()
      .waitFor({ state: "visible", timeout: 5000 })
      .then(
        async () => {
          await audit("public mega panel open");
          await page.keyboard.press("Escape");
        },
        () => note("defect", "public mega panel", "did not open with Enter"),
      );
    await page.getByRole("button", { name: "Menu", exact: true }).click();
    const dialog = page.getByRole("dialog", { name: panelTitle });
    await dialog.waitFor({ state: "visible", timeout: 5000 }).then(
      async () => {
        await audit("public off-canvas panel open");
        await page.keyboard.press("Escape");
      },
      () => note("defect", "public off-canvas panel", "did not open"),
    );
  });
  // Theme toggle switches and remembers; the sticky header hides while scrolling down.
  await step("public toggle and sticky header", async () => {
    const theme = () =>
      page.evaluate(
        () =>
          document.documentElement.getAttribute("data-emvb-theme") ??
          document.documentElement.className,
      );
    await page.locator("[data-emvb-theme-toggle]").first().click();
    const after = await theme();
    await page.reload();
    const remembered = await theme();
    note(
      after === remembered ? "ok" : "defect",
      "public theme toggle",
      `after click "${after}", after reload "${remembered}"`,
    );
    await page.mouse.wheel(0, 600);
    const header = page.locator(".emvb-e-head0001");
    const away = await header
      .and(page.locator("[data-emvb-away]"))
      .waitFor({ timeout: 5000 })
      .then(
        () => true,
        () => false,
      );
    note(away ? "ok" : "defect", "public sticky header", "hidden while scrolling down");
  });

  // Editor: the page, the Add → Templates tab, light and dark.
  for (const scheme of ["light", "dark"] as const) {
    // oxlint-disable-next-line no-await-in-loop -- one scheme after the other
    await step(`editor ${scheme}`, async () => {
      await page.emulateMedia({ colorScheme: scheme });
      await page.setViewportSize({ width: 1440, height: 900 });
      await page.goto(`/_emdash/admin/plugins/emvb/editor?entry=${pageId}`);
      const overlay = page.locator("[data-emvb-editor]");
      await overlay.locator(".emvb-topbar-title").waitFor({ timeout: 60_000 });
      await page
        .frameLocator("iframe[data-emvb-canvas]")
        .getByRole("heading", { name: "Box round" })
        .waitFor({ timeout: 30_000 });
      await page.waitForTimeout(800);
      await audit(`editor page ${scheme}`, page, true);
      await overlay.getByRole("tab", { name: "Add", exact: true }).click();
      await overlay
        .getByRole("tablist", { name: "Add" })
        .getByRole("tab", { name: "Templates" })
        .click();
      await page.waitForTimeout(800);
      await audit(`editor templates ${scheme}`, page, true);
    });
  }
  await page.emulateMedia({ colorScheme: "light" });

  // Admin: Pages list with New page (template picker) and Import HTML, desktop and phone.
  for (const [device, width] of [
    ["desktop", 1440],
    ["phone", 390],
  ] as const) {
    // oxlint-disable-next-line no-await-in-loop -- one width after the other
    await step(`admin ${device}`, async () => {
      await page.setViewportSize({ width, height: 900 });
      await page.goto("/_emdash/admin/plugins/emvb/pages");
      await page
        .getByRole("button", { name: "New page", exact: true })
        .waitFor({ timeout: 30_000 });
      await audit(`admin pages ${device}`);
      await page.getByRole("button", { name: "New page", exact: true }).click();
      await page
        .getByRole("combobox", { name: "Page template", exact: true })
        .waitFor({ timeout: 10_000 });
      // The dialog fades in; W-943 saw transient contrast hits before it settled.
      await page.waitForTimeout(800);
      await audit(`admin new page dialog ${device}`);
      await page.keyboard.press("Escape");
      const importHtml = page.getByRole("button", { name: /Import HTML/ });
      if (await importHtml.count()) {
        await importHtml.first().click();
        await page.waitForTimeout(800);
        await audit(`admin import html dialog ${device}`);
        await page.keyboard.press("Escape");
      } else note("note", `admin import html ${device}`, "no Import HTML button found");
    });
  }

  // W-1186, `--deep` (verify's nightly `a11y` job): every admin screen and dialog and the editor's
  // panels in light, dark, French and the pseudo-locale; every element on one published page with
  // forced colours, reduced motion, reflow at 320 px and 400 % zoom; right to left; long and
  // unusual text. Clipping and text that skips the catalog (pseudo-locale) are notes to review.
  if (deep) {
    const created: [string, string][] = [];
    const types = (Object.keys(ELEMENTS) as ElementType[]).filter((t) => !SKIP_KIT.has(t));
    const kitNodes = types.flatMap((type, i): LayoutNode[] => {
      let node = {
        id: `kit${String(i).padStart(5, "0")}`,
        ...ELEMENTS[type].defaults(),
      } as LayoutNode;
      if (parentChildRefusal(stub("container"), node, false)) {
        const parent = types.find(
          (p) =>
            !parentChildRefusal(stub(p), node, false) &&
            !parentChildRefusal(stub("container"), stub(p), false),
        );
        if (!parent) return [];
        node = {
          id: `kip${String(i).padStart(5, "0")}`,
          ...ELEMENTS[parent].defaults(),
          children: [node],
        } as LayoutNode;
      }
      return [node];
    });
    const kitSlug = `box-kit-${tag}`;
    const kitId = await create(
      "emvb_pages",
      {
        title: "Box kit",
        layout: layout([
          { id: "kith0001", type: "heading", props: { text: "Every element", level: 1 } },
          ...kitNodes,
        ]),
      },
      kitSlug,
    );
    if (kitId) created.push(["emvb_pages", kitId]);
    note(
      kitId ? "ok" : "defect",
      "deep kit page",
      `${kitNodes.length} elements, id ${kitId || "none"}`,
    );
    const kitStatus = kitId ? await publish("emvb_pages", kitId) : 0;

    const textSlug = `box-text-${tag}`;
    const long = "Donaudampfschifffahrtsgesellschaftskapitän".repeat(6);
    const textId = await create(
      "emvb_pages",
      {
        title: `‏עברית · ${"\u{1F468}‍\u{1F469}‍\u{1F467}"} · ${long.slice(0, 80)}`,
        layout: layout([
          {
            id: "rtlh0001",
            type: "heading",
            props: { text: "مرحبا بالعالم · שלום עולם", level: 1 },
          },
          {
            id: "rtlt0001",
            type: "text",
            props: { text: "هذه صفحة تجريبية للنص من اليمين إلى اليسار، مع English و 123 داخلها." },
          },
          { id: "rtlb0001", type: "button", props: { text: "اقرأ المزيد ←", href: "/about" } },
          { id: "lngt0001", type: "text", props: { text: long } },
          {
            id: "emjt0001",
            type: "text",
            props: { text: "‮evil‬ é́́́ İıß \u{1F3F3}\u{FE0F}‍\u{1F308} ‌‍" },
          },
          {
            id: "lngh0001",
            type: "heading",
            props: { text: `${"Très long titre ".repeat(12)}`, level: 2 },
          },
        ]),
      },
      textSlug,
    );
    if (textId) created.push(["emvb_pages", textId]);
    const textStatus = textId ? await publish("emvb_pages", textId) : 0;
    note(
      kitStatus === 200 && textStatus === 200 ? "ok" : "defect",
      "deep fixtures published",
      `kit ${kitStatus}, text ${textStatus}`,
    );

    /** Animations still running with reduced motion asked for (WCAG 2.3.3 / 2.2.2). */
    const moving = () =>
      page.evaluate(() =>
        document
          .getAnimations()
          .filter((a) => a.playState === "running")
          .map((a) => {
            const el = (a.effect as KeyframeEffect | null)?.target as Element | null;
            const timing = a.effect?.getComputedTiming();
            return {
              el: el ? `${el.tagName.toLowerCase()}.${String(el.className).slice(0, 40)}` : "?",
              duration: Number(timing?.duration ?? 0),
              iterations: Number(timing?.iterations ?? 1),
            };
          })
          .filter((a) => a.iterations > 1 || a.duration > 5000)
          .map((a) => `${a.el} ${a.duration}ms×${a.iterations}`),
      );

    for (const [name, path] of [
      ["kit", `/${kitSlug}`],
      ["text", `/${textSlug}`],
      ["box", `/${slug}`],
    ] as const) {
      // oxlint-disable-next-line no-await-in-loop -- one page after another
      await step(`deep public ${name}`, async () => {
        await page.setViewportSize({ width: 1280, height: 900 });
        for (const scheme of ["light", "dark"] as const) {
          // oxlint-disable-next-line no-await-in-loop -- one scheme after the other
          await page.emulateMedia({
            colorScheme: scheme,
            reducedMotion: "no-preference",
            forcedColors: "none",
          });
          // oxlint-disable-next-line no-await-in-loop -- same
          await visit(path);
          // oxlint-disable-next-line no-await-in-loop -- same
          await audit(`deep public ${name} ${scheme}`);
        }
        await page.emulateMedia({ colorScheme: "light", forcedColors: "active" });
        await visit(path);
        await audit(`deep public ${name} forced-colors`);
        await page.emulateMedia({ forcedColors: "none", reducedMotion: "reduce" });
        await visit(path);
        await page.waitForTimeout(1200);
        const still = await moving();
        note(
          still.length ? "defect" : "ok",
          `deep public ${name} reduced motion`,
          still.length
            ? `still moving: ${still.slice(0, 6).join(" | ")}`
            : "nothing loops or runs past 5 s",
        );
        await page.emulateMedia({ reducedMotion: "no-preference" });
        // Reflow (WCAG 1.4.10): 320 CSS px is a 1280 px window at 400 %; 640 px is 200 %.
        for (const [zoom, width] of [
          ["200%", 640],
          ["400%", 320],
        ] as const) {
          // oxlint-disable-next-line no-await-in-loop -- one width after the other
          await page.setViewportSize({ width, height: 800 });
          // oxlint-disable-next-line no-await-in-loop -- same
          await visit(path);
          // oxlint-disable-next-line no-await-in-loop -- same
          await audit(`deep public ${name} zoom ${zoom}`);
        }
      });
    }

    // Right to left: the site's direction in Site styles, the editor and the published pages.
    const draft = await api("GET", "/_emdash/api/plugins/emvb/design/draft");
    const design = at(draft.json, "data", "design") as Record<string, unknown> | undefined;
    const saveDesign = async (next: Record<string, unknown>) => {
      const now = await api("GET", "/_emdash/api/plugins/emvb/design/draft");
      const saved = await api("POST", "/_emdash/api/plugins/emvb/design/save", {
        design: next,
        revision: at(now.json, "data", "revision") ?? null,
      });
      const after = await api("GET", "/_emdash/api/plugins/emvb/design/draft");
      const published = await api("POST", "/_emdash/api/plugins/emvb/design/publish", {
        publishedRevision: at(after.json, "data", "publishedRevision") ?? null,
      });
      return `${saved.status}/${published.status}`;
    };
    if (design) {
      await step("deep rtl", async () => {
        const status = await saveDesign({ ...design, direction: "rtl" });
        note(
          status === "200/200" ? "ok" : "defect",
          "deep rtl site styles",
          `save/publish ${status}`,
        );
        for (const [name, path] of [
          ["text", `/${textSlug}`],
          ["kit", `/${kitSlug}`],
        ] as const) {
          for (const width of [1280, 390]) {
            // oxlint-disable-next-line no-await-in-loop -- one width after the other
            await page.setViewportSize({ width, height: 900 });
            // oxlint-disable-next-line no-await-in-loop -- same
            await visit(path);
            // oxlint-disable-next-line no-await-in-loop -- same
            const dir = await page.evaluate(
              () =>
                getComputedStyle(document.querySelector(".emvb-root") ?? document.body).direction,
            );
            note(
              dir === "rtl" ? "ok" : "defect",
              `deep rtl public ${name} ${width}`,
              `direction ${dir}`,
            );
            // oxlint-disable-next-line no-await-in-loop -- same
            await audit(`deep rtl public ${name} ${width}`);
          }
        }
        await page.setViewportSize({ width: 1440, height: 900 });
        if (textId) {
          await page.goto(`/_emdash/admin/plugins/emvb/editor?entry=${textId}`);
          await page.locator("[data-emvb-editor] .emvb-topbar-title").waitFor({ timeout: 60_000 });
          await page.waitForTimeout(1500);
          const canvasDir = await page
            .frameLocator("iframe[data-emvb-canvas]")
            .locator(".emvb-root")
            .first()
            .evaluate((el) => getComputedStyle(el).direction)
            .catch(() => "?");
          note(
            canvasDir === "rtl" ? "ok" : "defect",
            "deep rtl editor canvas",
            `direction ${canvasDir}`,
          );
          await audit("deep rtl editor", page, true);
        }
      });
      const back = await saveDesign(design);
      note(back === "200/200" ? "ok" : "defect", "deep rtl restored", `save/publish ${back}`);
    } else note("defect", "deep rtl", "no design draft to change");

    /** Pins `<html lang>` (EmDash sets it from its own locale) for the pseudo-locale. */
    const pinLang = (lang: string) =>
      context.addInitScript((value: string) => {
        const pin = () => {
          const html = document.documentElement;
          if (html && html.lang !== value) html.lang = value;
        };
        pin();
        // The document, not <html>: the script runs before <html> exists.
        new MutationObserver(pin).observe(document, {
          subtree: true,
          childList: true,
          attributes: true,
          attributeFilter: ["lang"],
        });
      }, lang);

    /** Text that skipped the catalog, and EmVB boxes too small for their (longer) words. */
    const i18nReview = async (where: string) => {
      const found = await page.evaluate(() => {
        const roots = [
          ...document.querySelectorAll(
            '[data-emvb-editor], .emvb-pages, [data-emvb-page], [data-emvb-dialog], [role="dialog"], [role="menu"], [role="listbox"]',
          ),
        ];
        const plain = new Set<string>();
        const clipped = new Set<string>();
        for (const root of roots) {
          const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
          for (let n = walker.nextNode(); n; n = walker.nextNode()) {
            const el = n.parentElement;
            if (
              !el ||
              el.closest("script, style, iframe, textarea, input, code, pre, [contenteditable]")
            )
              continue;
            const text = (n.textContent ?? "").replace(/\s+/g, " ").trim();
            if (/[A-Za-z]{3}/.test(text)) plain.add(text.slice(0, 80));
          }
          for (const el of root.querySelectorAll<HTMLElement>(
            "button, [role=tab], [role=menuitem], [role=option], label, a, h1, h2, h3, legend, th",
          )) {
            const style = getComputedStyle(el);
            if (el.offsetParent === null) continue;
            const hides = /hidden|clip/.test(style.overflowX) || style.textOverflow === "ellipsis";
            if (hides && el.scrollWidth > el.clientWidth + 1)
              clipped.add(
                `${el.tagName.toLowerCase()} "${(el.textContent ?? el.getAttribute("aria-label") ?? "").trim().slice(0, 50)}" ${el.scrollWidth}>${el.clientWidth}`,
              );
          }
        }
        return { plain: [...plain], clipped: [...clipped] };
      });
      if (where.includes("pseudo") && found.plain.length)
        note("note", `${where} plain text`, found.plain.slice(0, 12).join(" | "));
      if (found.clipped.length)
        note("note", `${where} clipped`, found.clipped.slice(0, 12).join(" | "));
      return found;
    };

    // Admin screens and the dialogs their buttons open, in each language and scheme.
    const ADMIN = ["pages", "theme", "agents", "collections"];
    const OPENS =
      /^(New page|New theme part|Import HTML|Import from Elementor|Import Elementor|Export pages|Export|Import EmVB data|Nouvelle page|Nouvelle partie|Importer|Exporter)/;
    page.on("filechooser", (chooser) => {
      // Import EmVB data: the file this round exported, so the dialog shows its preview.
      void chooser.setFiles(join(out, "emvb-data.json")).catch(() => undefined);
    });
    await step("deep export emvb data", async () => {
      await page.setViewportSize({ width: 1440, height: 900 });
      await visit("/_emdash/admin/plugins/emvb/pages");
      const exportButton = page.getByRole("button", { name: "Export EmVB data" });
      await exportButton.waitFor({ timeout: 30_000 });
      const [download] = await Promise.all([page.waitForEvent("download"), exportButton.click()]);
      await download.saveAs(join(out, "emvb-data.json"));
      note("ok", "deep export emvb data", "downloaded");
    });
    for (const [language, cookie] of [
      ["en", "en"],
      ["fr", "fr"],
    ] as const) {
      // oxlint-disable-next-line no-await-in-loop -- one language after the other
      await context.addCookies([{ name: "emdash-locale", value: cookie, url: base }]);
      for (const scheme of ["light", "dark"] as const)
        for (const screen of ADMIN)
          // oxlint-disable-next-line no-await-in-loop -- one screen at a time
          await step(`deep admin ${screen} ${language} ${scheme}`, async () => {
            await page.emulateMedia({
              colorScheme: scheme,
              forcedColors: "none",
              reducedMotion: "reduce",
            });
            await page.setViewportSize({ width: 1440, height: 900 });
            await visit(`/_emdash/admin/plugins/emvb/${screen}`);
            await page
              .locator("[data-emvb-page], .emvb-pages, main h1")
              .first()
              .waitFor({ timeout: 30_000 });
            await page.waitForTimeout(600);
            await audit(`deep admin ${screen} ${language} ${scheme}`);
            const buttons = await page.getByRole("button").all();
            const names: string[] = [];
            for (const button of buttons) {
              // oxlint-disable-next-line no-await-in-loop -- reads names one by one
              const label = (
                (await button.getAttribute("aria-label")) ??
                (await button.innerText().catch(() => ""))
              ).trim();
              if (OPENS.test(label) && !names.includes(label)) names.push(label);
            }
            for (const label of names) {
              // oxlint-disable-next-line no-await-in-loop -- one dialog at a time
              await page
                .getByRole("button", { name: label, exact: true })
                .first()
                .click({ timeout: 5000 })
                .catch(() => undefined);
              const dialog = page.getByRole("dialog").last();
              // oxlint-disable-next-line no-await-in-loop -- same
              const open = await dialog.waitFor({ state: "visible", timeout: 4000 }).then(
                () => true,
                () => false,
              );
              if (!open) continue;
              // oxlint-disable-next-line no-await-in-loop -- same
              await page.waitForTimeout(600);
              // oxlint-disable-next-line no-await-in-loop -- same
              await audit(`deep admin ${screen} ${language} ${scheme} dialog ${label}`);
              // oxlint-disable-next-line no-await-in-loop -- same
              await page.keyboard.press("Escape");
              // oxlint-disable-next-line no-await-in-loop -- same
              await dialog
                .waitFor({ state: "hidden", timeout: 4000 })
                .catch(() =>
                  note("defect", `deep admin ${screen} dialog ${label}`, "Escape didn't close it"),
                );
            }
          });
    }
    await context.addCookies([{ name: "emdash-locale", value: "en", url: base }]);

    // The editor: every left tab, an element's every settings tab, and the top bar's dialogs.
    const editorRound = async (where: string) => {
      await page.setViewportSize({ width: 1440, height: 900 });
      await page.goto(`/_emdash/admin/plugins/emvb/editor?entry=${kitId || pageId}`);
      const ui = page.locator("[data-emvb-editor]");
      await ui.locator(".emvb-topbar-title").waitFor({ timeout: 60_000 });
      await page.waitForTimeout(1200);
      await audit(`${where} page`, page, true);
      await i18nReview(where);
      const left = ui.getByRole("tablist").first();
      for (const tab of await left.getByRole("tab").all()) {
        // oxlint-disable-next-line no-await-in-loop -- one tab at a time
        const name = (await tab.textContent())?.trim() ?? "?";
        // oxlint-disable-next-line no-await-in-loop -- same
        await tab.click();
        // oxlint-disable-next-line no-await-in-loop -- same
        await page.waitForTimeout(500);
        // oxlint-disable-next-line no-await-in-loop -- same
        await audit(`${where} left ${name}`, page, true);
      }
      // An element picked in Layers opens its settings; each of their tabs.
      const layersTab = ui.getByRole("tab", { name: /^(Layers|Calques|.*Ļàýéŕš.*)$/ });
      if (await layersTab.count()) {
        await layersTab.first().click();
        const item = ui.getByRole("treeitem").nth(2);
        if (await item.count()) {
          await item.click();
          await page.waitForTimeout(600);
          const tablists = await ui.getByRole("tablist").all();
          for (const list of tablists.slice(1)) {
            for (const tab of await list.getByRole("tab").all()) {
              // oxlint-disable-next-line no-await-in-loop -- one tab at a time
              const name = (await tab.textContent())?.trim() ?? "?";
              // oxlint-disable-next-line no-await-in-loop -- same
              if (!(await tab.isVisible())) continue;
              // oxlint-disable-next-line no-await-in-loop -- same
              await tab.click();
              // oxlint-disable-next-line no-await-in-loop -- same
              await page.waitForTimeout(500);
              // oxlint-disable-next-line no-await-in-loop -- same
              await audit(`${where} settings ${name}`, page, true);
              // oxlint-disable-next-line no-await-in-loop -- same
              await i18nReview(`${where} settings ${name}`);
            }
          }
        }
      }
      // Top bar dialogs and the Site styles drawer (its History and Compare too).
      const bar = ui.locator(".emvb-topbar");
      for (const button of await bar.getByRole("button").all()) {
        // oxlint-disable-next-line no-await-in-loop -- one button at a time
        const name = (
          (await button.getAttribute("aria-label")) ??
          (await button.textContent()) ??
          ""
        ).trim();
        if (
          !name ||
          /^(Publish|Publier|Save|Enregistrer|Undo|Redo|Annuler|Rétablir|Exit|Quitter)/i.test(
            name,
          ) ||
          /Þûƀļîšĥ|Šàṽé|Ûñðö|Ŕéðö|Éẋîţ/.test(name)
        )
          continue;
        // oxlint-disable-next-line no-await-in-loop -- same
        if (!(await button.isVisible()) || (await button.isDisabled())) continue;
        // oxlint-disable-next-line no-await-in-loop -- same
        await button.click().catch(() => undefined);
        // oxlint-disable-next-line no-await-in-loop -- same
        await page.waitForTimeout(700);
        const dialog = page
          .locator('[role="dialog"]:visible, [data-emvb-drawer]:visible, [role="menu"]:visible')
          .last();
        // oxlint-disable-next-line no-await-in-loop -- same
        if (!(await dialog.count())) continue;
        // oxlint-disable-next-line no-await-in-loop -- same
        await audit(`${where} opens ${name.slice(0, 40)}`, page, true);
        // oxlint-disable-next-line no-await-in-loop -- same
        await i18nReview(`${where} opens ${name.slice(0, 40)}`);
        for (const inner of [/^(History|Historique)/, /^(Compare|Comparer)/]) {
          const more = dialog
            .getByRole("button", { name: inner })
            .or(dialog.getByRole("tab", { name: inner }));
          // oxlint-disable-next-line no-await-in-loop -- same
          if (!(await more.count())) continue;
          // oxlint-disable-next-line no-await-in-loop -- same
          await more
            .first()
            .click()
            .catch(() => undefined);
          // oxlint-disable-next-line no-await-in-loop -- same
          await page.waitForTimeout(700);
          // oxlint-disable-next-line no-await-in-loop -- same
          await audit(
            `${where} opens ${name.slice(0, 30)} ${String(inner).slice(2, 9)}`,
            page,
            true,
          );
        }
        // oxlint-disable-next-line no-await-in-loop -- same
        await page.keyboard.press("Escape");
        // oxlint-disable-next-line no-await-in-loop -- same
        await page.keyboard.press("Escape");
        // oxlint-disable-next-line no-await-in-loop -- same
        await page.waitForTimeout(300);
      }
    };
    for (const scheme of ["light", "dark"] as const)
      // oxlint-disable-next-line no-await-in-loop -- one scheme after the other
      await step(`deep editor ${scheme}`, async () => {
        await page.emulateMedia({
          colorScheme: scheme,
          forcedColors: "none",
          reducedMotion: "reduce",
        });
        await editorRound(`deep editor ${scheme}`);
      });
    await context.addCookies([{ name: "emdash-locale", value: "fr", url: base }]);
    await step("deep editor fr", async () => {
      await page.emulateMedia({ colorScheme: "light" });
      await editorRound("deep editor fr");
    });
    await context.addCookies([{ name: "emdash-locale", value: "en", url: base }]);
    await step("deep editor forced-colors", async () => {
      await page.emulateMedia({ colorScheme: "light", forcedColors: "active" });
      await editorRound("deep editor forced-colors");
      await page.emulateMedia({ forcedColors: "none" });
    });
    // The pseudo-locale last: its init script stays on the context.
    await pinLang("en-XA");
    await step("deep pseudo", async () => {
      for (const screen of ADMIN) {
        // oxlint-disable-next-line no-await-in-loop -- one screen at a time
        await visit(`/_emdash/admin/plugins/emvb/${screen}`);
        // oxlint-disable-next-line no-await-in-loop -- same
        await page.waitForTimeout(800);
        // oxlint-disable-next-line no-await-in-loop -- same
        await i18nReview(`deep pseudo admin ${screen}`);
        // oxlint-disable-next-line no-await-in-loop -- same
        await page.screenshot({ path: `${out}/deep-pseudo-admin-${screen}.png`, fullPage: true });
      }
      await editorRound("deep pseudo editor");
    });
    await Promise.all(
      created.map(([collection, id]) => api("DELETE", `/_emdash/api/content/${collection}/${id}`)),
    );
  }

  const emvbErrors = consoleErrors.filter(
    (e) => !/Failed to load resource|404|about:srcdoc/.test(e),
  );
  note(
    emvbErrors.length ? "defect" : "ok",
    "console",
    emvbErrors.length
      ? JSON.stringify(emvbErrors).slice(0, 1500)
      : `no errors (${consoleErrors.length} filtered 404/srcdoc lines)`,
  );
  await Promise.all(
    [panelId, sectionId].map((id) => api("DELETE", `/_emdash/api/content/emvb_theme_parts/${id}`)),
  );
  await Bun.write(
    `${out}/findings.json`,
    JSON.stringify({ slug, pageId, findings, consoleErrors }, null, 2),
  );
} finally {
  await browser.close();
  await stopDemo();
}
const defects = findings.filter((f) => f.kind === "defect");
process.stdout.write(
  `box round: ${defects.length} defects, ${findings.filter((f) => f.kind === "known").length} known (EmDash's own), ${findings.filter((f) => f.kind === "ok").length} ok; ${out}\n`,
);
process.exit(defects.length === 0 ? 0 : 1);
