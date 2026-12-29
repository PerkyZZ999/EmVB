/**
 * W-1170: the upgrade scenarios over the historical fixtures. Each one loads a fixture's data
 * into a fresh stock site, upgrades it, and holds the result against the fixture's snapshot and
 * rendered pages (compare.ts). Then it keeps working on the upgraded site as people do: every
 * page opened in the editor, saved and published, and copied by an agent over MCP; nothing a
 * page held may be lost on the way.
 */
import { chromium, type Browser, type Page } from "@playwright/test";
import { Database } from "bun:sqlite";
import { existsSync } from "node:fs";
import { mkdir, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { isDeepStrictEqual } from "node:util";
import { httpRemote } from "../../packages/emvb-mcp/src/remote.ts";
import { exportEmvbData, importEmvbData } from "../../packages/emvb/src/admin/emvb-data-api.ts";
import { compareImages, decodePng, encodePng } from "../compat-look/image.ts";
import { run } from "../stock-smoke/process.ts";
import {
  compareDocuments,
  compareRenders,
  compareRows,
  contentOf,
  missing,
  type Finding,
} from "./compare.ts";
import { devSession, Site } from "./corpus.ts";
import type { Layout, Manifest, Node } from "./corpus.ts";
import { extensionsOf, RELEASES, releaseTarballs } from "./fixtures.ts";
import {
  copyDatabase,
  executablePath,
  halt,
  install,
  loadData,
  makeSite,
  remove,
  renderPages,
  ROOT,
  start,
  type UpgradeSite,
} from "./site.ts";
import { readSnapshot, type Snapshot } from "./snapshot.ts";

/** The finding with `prefix` before its check's name (which step of a scenario found it). */
const tagged =
  (prefix: string) =>
  (f: Finding): Finding => ({ ...f, check: `${prefix}${f.check}` });

type Core = Parameters<typeof compareDocuments>[2];
type Fetcher = (path: string, init?: RequestInit) => Promise<Response>;
type Setup = { runSetup: (f: Fetcher) => Promise<{ applied: unknown[]; conflicts: string[] }> };

export type Context = {
  fixtures: string;
  sites: string;
  templates: string;
  logs: string;
  /** This checkout's tarballs (emvb, icons, kits, hello). */
  current: string[];
  cache: string;
  hello: string;
  core: Core;
  setup: Setup;
};
export type Result = {
  scenario: string;
  fixture: string;
  seconds: number;
  findings: Finding[];
  notes: string[];
};

type Fixture = {
  name: string;
  dir: string;
  manifest: Manifest & { emdash: string };
  before: Snapshot;
  render: Record<string, string>;
};

export async function readFixture(dir: string): Promise<Fixture> {
  const manifest = JSON.parse(
    await readFile(join(dir, "manifest.json"), "utf8"),
  ) as Fixture["manifest"];
  const before = JSON.parse(await readFile(join(dir, "before.json"), "utf8")) as Snapshot;
  const render: Record<string, string> = {};
  for (const file of await readdir(join(dir, "render")))
    render[file.replace(/\.html$/, "")] = await readFile(join(dir, "render", file), "utf8");
  return { name: dir.split("/").at(-1) as string, dir, manifest, before, render };
}

/** A fetcher signed in as the admin, as the admin pages' fetcher is. `onWrite` sees each write. */
function adminFetcher(
  site: UpgradeSite,
  cookie: string,
  onWrite?: (n: number) => Promise<void>,
): Fetcher {
  let writes = 0;
  return async (path, init = {}) => {
    const res = await fetch(`${site.base}${path}`, {
      ...init,
      headers: {
        ...(init.headers as Record<string, string>),
        cookie,
        "X-EmDash-Request": "1",
        "content-type": "application/json",
      },
    });
    if ((init.method ?? "GET") !== "GET" && onWrite) await onWrite(++writes);
    return res;
  };
}

function snapshotOf(site: UpgradeSite): Snapshot {
  return readSnapshot(join(site.dir, "data.db"), join(site.dir, "uploads"));
}

/** A fresh site with this checkout's EmVB and `fixture`'s data, on EmDash `emdash`. */
async function siteFor(
  ctx: Context,
  fixture: Fixture,
  scenario: string,
  emdash: string,
  port: number,
) {
  const site = await makeSite({
    dir: join(ctx.sites, `${scenario}-${fixture.name}`),
    templates: ctx.templates,
    emdash,
    tarballs: ctx.current,
    extensions: extensionsOf(fixture.manifest.release),
    port,
    log: join(ctx.logs, `${scenario}-${fixture.name}.log`),
  });
  await loadData(site, fixture.dir);
  return site;
}

/** Upgrade EmVB, then again: the second run must find nothing to do and change nothing. */
async function upgradeTwice(
  ctx: Context,
  site: UpgradeSite,
  cookie: string,
  findings: Finding[],
  notes: string[],
) {
  const first = await ctx.setup.runSetup(adminFetcher(site, cookie));
  if (first.conflicts.length > 0)
    findings.push({ check: "upgrade", where: "Upgrade EmVB", detail: first.conflicts.join("; ") });
  notes.push(`Upgrade EmVB applied ${first.applied.length} step(s)`);
  const once = snapshotOf(site);
  const second = await ctx.setup.runSetup(adminFetcher(site, cookie));
  if (second.applied.length > 0)
    findings.push({
      check: "idempotent",
      where: "Upgrade EmVB",
      detail: `second run applied ${second.applied.length} step(s)`,
    });
  findings.push(...compareRows(once, snapshotOf(site)).map(tagged("idempotent ")));
}

/** Stored and rendered state against the fixture. */
async function verify(
  ctx: Context,
  site: UpgradeSite,
  fixture: Fixture,
  findings: Finding[],
  label = "",
) {
  const after = snapshotOf(site);
  const tag = tagged(label);
  findings.push(...compareRows(fixture.before, after).map(tag));
  findings.push(...compareDocuments(fixture.before, after, ctx.core).map(tag));
  const render = await renderPages(site.base, Object.keys(fixture.render));
  findings.push(...compareRenders(fixture.render, render).map(tag));
  return { after, render };
}

/**
 * The whole page in one viewport as tall as the page, once every picture there has loaded:
 * lazy pictures below the first screen otherwise load (or not) while a full-page shot is taken.
 */
async function shot(page: Page, url: string) {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto(url, { waitUntil: "networkidle" });
  const height = Math.ceil((await page.locator("html").boundingBox())?.height ?? 900);
  await page.setViewportSize({ width: 1280, height: Math.min(height, 30_000) });
  await page.waitForLoadState("networkidle");
  await page.waitForTimeout(500);
  return decodePng(await page.screenshot({ fullPage: true }));
}

/**
 * The page as it looked before and after, in one browser (as compat-look does): the stored HTML
 * of the old release is served at the page's own URL, so both load the same site's media and
 * fonts. Scripts are off on both sides. Writes both screenshots and the diff when they differ.
 */
async function screenshots(
  site: UpgradeSite,
  fixture: Fixture,
  out: string,
  notes: string[],
  sharedBrowser?: Browser,
) {
  const browser = sharedBrowser ?? (await chromium.launch({ executablePath }));
  const context = await browser.newContext({
    javaScriptEnabled: false,
    viewport: { width: 1280, height: 900 },
  });
  try {
    const page = await context.newPage();
    for (const [slug, html] of Object.entries(fixture.render)) {
      if (!html.startsWith("<!-- status 200 -->")) continue;
      const url = `${site.base}/v/${slug}`;
      await page.route(url, (route) =>
        route.fulfill({ status: 200, contentType: "text/html", body: html }),
      );
      const before = await shot(page, url);
      await page.unroute(url);
      const after = await shot(page, url);
      const { differentPixels, sameSize, diff } = compareImages(before, after, 24);
      if (differentPixels === 0) continue;
      const share = (100 * differentPixels) / (after.width * after.height);
      notes.push(
        `look ${slug}: ${differentPixels} px (${share.toFixed(2)} %) differ${sameSize ? "" : ` (${before.width}x${before.height} -> ${after.width}x${after.height})`}`,
      );
      await mkdir(out, { recursive: true });
      await writeFile(join(out, `${slug}-before.png`), encodePng(before));
      await writeFile(join(out, `${slug}-after.png`), encodePng(after));
      await writeFile(join(out, `${slug}-diff.png`), encodePng(diff));
    }
  } finally {
    await context.close();
    if (!sharedBrowser) await browser.close();
  }
}

/** Every published page opened in the editor, its title touched, saved and published. */
async function editEveryPage(
  site: UpgradeSite,
  cookie: string,
  fixture: Fixture,
  findings: Finding[],
  sharedBrowser?: Browser,
) {
  const browser = sharedBrowser ?? (await chromium.launch({ executablePath }));
  const context = await browser.newContext({ baseURL: site.base });
  try {
    const [name, value] = cookie.split("=") as [string, string];
    await context.addCookies([{ name, value, url: site.base }]);
    const page = await context.newPage();
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    for (const entry of fixture.manifest.pages) {
      const where = `editor ${entry.slug}`;
      try {
        await page.goto(`/_emdash/admin/plugins/emvb/editor?entry=${entry.id}`, {
          timeout: 120_000,
        });
        const ui = page.locator("[data-emvb-editor]");
        await ui.locator(".emvb-topbar-title").waitFor({ timeout: 60_000 });
        await page
          .frameLocator("iframe[data-emvb-canvas]")
          .locator("body *")
          .first()
          .waitFor({ timeout: 30_000 });
        const title = ui.getByLabel("Title");
        await title.fill(`${await title.inputValue()} (edited)`);
        await ui.getByRole("button", { name: "Save draft (unsaved changes)" }).click();
        await ui.locator(".emvb-save-status").getByText("Saved").waitFor({ timeout: 30_000 });
        if (entry.published) {
          // With unpublished Site styles its name says so ("Publish (site styles unpublished)").
          await ui.locator(".emvb-publish-button").click();
          await ui.locator(".emvb-status").getByText("Published").waitFor({ timeout: 30_000 });
        }
      } catch (error) {
        findings.push({ check: "editor", where, detail: String(error).split("\n")[0] ?? "" });
      }
    }
    if (errors.length > 0)
      findings.push({
        check: "editor",
        where: "page errors",
        detail: [...new Set(errors)].slice(0, 3).join(" | "),
      });
  } finally {
    await context.close();
    if (!sharedBrowser) await browser.close();
  }
}

/**
 * W-499, W-563, W-566 (documented): an agent can't add a link, picture or SVG a page would never
 * show (`javascript:`, an `onload` handler…), though an old release stored one as given.
 */
const UNSAFE_REFUSAL = /which pages can't (link to|show)|the page can't show\. Use plain SVG/;

const withoutIds = (node: Node): Record<string, unknown> => {
  const { id: _id, children, ...rest } = node;
  return { ...rest, ...(children ? { children: children.map(withoutIds) } : {}) };
};

/**
 * An agent copies every published page over MCP (EmDash's /_emdash/api/mcp, an `mcp:tools:emvb`
 * token): a new page, then each top-level element of the original added with its whole subtree.
 * The copy must hold everything the original's elements held.
 */
async function agentCopies(
  site: UpgradeSite,
  cookie: string,
  fixture: Fixture,
  after: Snapshot,
  findings: Finding[],
  notes: string[],
) {
  const s = new Site(site.base, cookie);
  await s.call("PUT", "/_emdash/api/admin/plugins/emvb/mcp", { enabled: true });
  const token = await s.call("POST", "/_emdash/api/admin/api-tokens", {
    name: "upgrade check",
    scopes: ["mcp:tools:emvb"],
  });
  const secret = (token.json as { data?: { token?: string } }).data?.token;
  if (!secret) {
    findings.push({
      check: "mcp",
      where: "token",
      detail: `${token.status} ${JSON.stringify(token.json).slice(0, 200)}`,
    });
    return;
  }
  const client = httpRemote(new URL("/_emdash/api/mcp", site.base), secret, "upgrade-check");
  // EmVB allows a token 60 changes a minute (mcp/rate-limit.ts): wait as an agent is told to.
  const remote = {
    close: () => client.close(),
    async call(name: string, args: Record<string, unknown>) {
      for (let attempt = 0; ; attempt++) {
        // oxlint-disable-next-line no-await-in-loop -- a retry waits for the one before
        const result = await client.call(name, args);
        const wait = result.content[0]?.text?.match(/RATE_LIMITED.*?(\d+) seconds?/)?.[1];
        if (!result.isError || !wait || attempt === 3) return result;
        // oxlint-disable-next-line no-await-in-loop -- same
        await Bun.sleep((Number(wait) + 1) * 1000);
      }
    },
  };
  try {
    for (const entry of fixture.manifest.pages.filter((p) => p.published)) {
      const where = `mcp copy ${entry.slug}`;
      const source = after.tables["ec_emvb_pages"]?.[entry.id]?.["layout"] as Layout | undefined;
      if (!source) continue;
      const made = await remote.call("emvb__create_page", {
        title: `Copy ${entry.slug} ${Date.now()}`,
        titleHeading: false,
      });
      const created = made.structuredContent as { pageId?: string } | undefined;
      if (made.isError || !created?.pageId) {
        findings.push({
          check: "mcp",
          where,
          detail: made.content[0]?.text ?? "create_page failed",
        });
        continue;
      }
      const got = await remote.call("emvb__get_layout", { pageId: created.pageId, format: "full" });
      const rootId = ((got.structuredContent as { layout?: Layout }).layout as Layout | undefined)
        ?.root.id;
      const copied: Node[] = [];
      for (const child of source.root.children ?? []) {
        // oxlint-disable-next-line no-await-in-loop -- in order, so the copy keeps the order
        const added = await remote.call("emvb__add_element", {
          pageId: created.pageId,
          parentId: rootId,
          element: withoutIds(child),
        });
        const why = added.content[0]?.text ?? "";
        if (added.isError && UNSAFE_REFUSAL.test(why))
          notes.push(
            `${where}: ${child.type} refused as unsafe (documented): ${why.slice(0, 120)}`,
          );
        else copied.push(child);
      }
      const copy = await remote.call("emvb__get_layout", {
        pageId: created.pageId,
        format: "full",
      });
      const layout = (copy.structuredContent as { layout?: Layout }).layout;
      const sourceContent = contentOf({
        root: { id: "r", type: "container", children: copied },
      });
      const gone = missing(sourceContent, contentOf(layout));
      if (gone.length > 0)
        findings.push({
          check: "mcp",
          where,
          detail: `lost ${gone.slice(0, 6).join(", ")}${gone.length > 6 ? ` (+${gone.length - 6})` : ""}`,
        });
    }
  } finally {
    await remote.close();
  }
}

/** One fixture upgraded straight to this checkout (on `emdash`), then edited, copied, published. */
export async function direct(
  ctx: Context,
  fixture: Fixture,
  port: number,
  emdash = fixture.manifest.emdash,
  scenario = "direct",
): Promise<Result> {
  const started = performance.now();
  const findings: Finding[] = [];
  const notes: string[] = [];
  const site = await siteFor(ctx, fixture, scenario, emdash, port);
  try {
    await start(site);
    const cookie = await devSession(site.base);
    await upgradeTwice(ctx, site, cookie, findings, notes);
    const { after } = await verify(ctx, site, fixture, findings);
    const browser = await chromium.launch({ executablePath });
    try {
      await screenshots(
        site,
        fixture,
        join(ctx.logs, `${scenario}-${fixture.name}-look`),
        notes,
        browser,
      );
      await editEveryPage(site, cookie, fixture, findings, browser);
    } finally {
      await browser.close();
    }
    await agentCopies(site, cookie, fixture, after, findings, notes);
    // Editing keeps every page's content; their renders keep every word, link and picture.
    const edited = snapshotOf(site);
    findings.push(
      ...compareDocuments(fixture.before, edited, ctx.core).map(tagged("after editing ")),
    );
    const render = await renderPages(site.base, Object.keys(fixture.render));
    findings.push(...compareRenders(fixture.render, render).map(tagged("after editing ")));
    return { scenario, fixture: fixture.name, seconds: secs(started), findings, notes };
  } finally {
    await remove(site);
  }
}

/** 1.0.0 → 1.1.0 → … → 1.6.0 → this checkout, each release's own Upgrade EmVB at each step. */
export async function sequential(ctx: Context, fixture: Fixture, port: number): Promise<Result> {
  const started = performance.now();
  const findings: Finding[] = [];
  const notes: string[] = [];
  const later = RELEASES.filter(
    (r) => RELEASES.indexOf(r) > RELEASES.indexOf(fixture.manifest.release),
  );
  const first = await releaseTarballs(later[0] ?? fixture.manifest.release, ctx.cache, ctx.hello);
  const site = await makeSite({
    dir: join(ctx.sites, `sequential-${fixture.name}`),
    templates: ctx.templates,
    emdash: fixture.manifest.emdash,
    tarballs: first,
    extensions: extensionsOf(later[0] ?? fixture.manifest.release),
    port,
    log: join(ctx.logs, `sequential-${fixture.name}.log`),
  });
  await loadData(site, fixture.dir);
  try {
    for (const [i, release] of [...later, "current"].entries()) {
      if (i > 0) {
        // oxlint-disable-next-line no-await-in-loop -- one release after another
        const tarballs =
          release === "current"
            ? ctx.current
            : await releaseTarballs(release, ctx.cache, ctx.hello);
        // oxlint-disable-next-line no-await-in-loop -- same
        await install(site, tarballs, extensionsOf(release === "current" ? "1.6.0" : release));
      }
      // oxlint-disable-next-line no-await-in-loop -- same
      await start(site);
      // oxlint-disable-next-line no-await-in-loop -- same
      const cookie = await devSession(site.base);
      const setup =
        release === "current"
          ? ctx.setup
          : // oxlint-disable-next-line no-await-in-loop -- the release's own Upgrade EmVB code
            ((await import(
              join(site.dir, "node_modules/@perkyzz/emvb/src/admin/setup/run.ts")
            )) as Setup);
      // oxlint-disable-next-line no-await-in-loop -- same
      const applied = await setup.runSetup(adminFetcher(site, cookie));
      notes.push(`${release}: Upgrade EmVB applied ${applied.applied.length}`);
      // oxlint-disable-next-line no-await-in-loop -- same
      await verify(ctx, site, fixture, findings, `${release} `);
      // oxlint-disable-next-line no-await-in-loop -- same
      await halt(site);
    }
    return {
      scenario: "sequential",
      fixture: fixture.name,
      seconds: secs(started),
      findings,
      notes,
    };
  } finally {
    await remove(site);
  }
}

/**
 * Upgrade EmVB interrupted: the collections drifted (an admin changed them in EmDash's schema
 * editor, so the upgrade has work in both), the server killed right after the upgrade's first
 * write, started again, Upgrade EmVB run again. Then EmDash's own migrations interrupted the same
 * way (a fixture of EmDash 1.4 opened by EmDash 1.6, killed while its first request migrates).
 */
export async function interrupted(ctx: Context, fixture: Fixture, port: number): Promise<Result> {
  const started = performance.now();
  const findings: Finding[] = [];
  const notes: string[] = [];
  const site = await siteFor(ctx, fixture, "interrupted", "1.6.0", port);
  try {
    // EmDash's migrations, killed part way at growing delays, then left to finish.
    for (const ms of [400, 1500, 4000]) {
      // oxlint-disable-next-line no-await-in-loop -- one interruption after another
      await start(site);
      const pending = fetch(`${site.base}/_emdash/api/plugins/emvb/health`).catch(() => undefined);
      // oxlint-disable-next-line no-await-in-loop -- same
      await Bun.sleep(ms);
      // oxlint-disable-next-line no-await-in-loop -- same
      await halt(site, true);
      // oxlint-disable-next-line no-await-in-loop -- same
      await pending;
    }
    await start(site);
    let cookie = await devSession(site.base);
    const s = new Site(site.base, cookie);
    const drift = [
      s.call("PUT", "/_emdash/api/schema/collections/emvb_pages", { hidden: false }),
      s.call("PUT", "/_emdash/api/schema/collections/emvb_theme_parts", {
        hidden: false,
        supports: ["drafts", "revisions"],
      }),
      s.call("PUT", "/_emdash/api/schema/collections/emvb_theme_parts/fields/layout", {
        widget: "",
      }),
    ];
    for (const result of await Promise.all(drift))
      if (result.status !== 200)
        findings.push({
          check: "setup",
          where: "drift",
          detail: `${result.status} ${JSON.stringify(result.json).slice(0, 160)}`,
        });
    // Upgrade EmVB, the server killed after its first write.
    const killing = adminFetcher(site, cookie, async (n) => {
      if (n === 1) await halt(site, true);
    });
    await ctx.setup.runSetup(killing).then(
      (r) =>
        findings.push({
          check: "setup",
          where: "interruption",
          detail: `Upgrade EmVB finished anyway (${r.applied.length} steps): nothing was interrupted`,
        }),
      () => notes.push("Upgrade EmVB interrupted after its first write"),
    );
    await start(site);
    cookie = await devSession(site.base);
    await upgradeTwice(ctx, site, cookie, findings, notes);
    await verify(ctx, site, fixture, findings);
    return {
      scenario: "interrupted",
      fixture: fixture.name,
      seconds: secs(started),
      findings,
      notes,
    };
  } finally {
    await remove(site);
  }
}

/**
 * Backup and restore of an upgraded site: (1) a copy of the database and uploads restored into a
 * fresh site must be identical; (2) EmDash's own site export imported into an empty site, followed by
 * Export / import EmVB data (QA_1.7 D-1: EmDash's export leaves plugin storage out), must keep every
 * EmVB page, theme part and their content (ids may change there, so by slug) and every plugin
 * storage row but agent requests still waiting for an answer (W-1195).
 */
export async function backup(ctx: Context, fixture: Fixture, port: number): Promise<Result> {
  const started = performance.now();
  const findings: Finding[] = [];
  const notes: string[] = [];
  const site = await siteFor(ctx, fixture, "backup", fixture.manifest.emdash, port);
  const restored = await makeSite({
    dir: join(ctx.sites, `restore-${fixture.name}`),
    templates: ctx.templates,
    emdash: fixture.manifest.emdash,
    tarballs: ctx.current,
    extensions: extensionsOf(fixture.manifest.release),
    port: port + 1,
    log: join(ctx.logs, `restore-${fixture.name}.log`),
  });
  const work = join(ctx.logs, `backup-${fixture.name}`);
  try {
    await mkdir(work, { recursive: true });
    await start(site);
    const cookie = await devSession(site.base);
    await ctx.setup.runSetup(adminFetcher(site, cookie));
    const upgraded = snapshotOf(site);
    const render = await renderPages(site.base, Object.keys(fixture.render));
    // EmVB's own data export, as the admin's Export EmVB data button takes it.
    const emvbData = await exportEmvbData(adminFetcher(site, cookie));
    await writeFile(join(work, "emvb-data.json"), JSON.stringify(emvbData));
    // EmDash's export, taken from the running site.
    const exported = join(work, "site.emdash");
    const code = await run(
      [
        "npx",
        "emdash",
        "site",
        "export",
        "-u",
        site.base,
        "-H",
        `Cookie: ${cookie}`,
        "-H",
        "X-EmDash-Request: 1",
        "-o",
        exported,
      ],
      site.dir,
      join(work, "export.log"),
    );
    if (code !== 0)
      findings.push({
        check: "export",
        where: "emdash site export",
        detail: `exit ${code} (${work}/export.log)`,
      });
    await halt(site);
    // (1) Database copy.
    await mkdir(join(work, "copy"), { recursive: true });
    await copyDatabase(site, join(work, "copy", "data.db"));
    await run(
      ["cp", "-a", join(site.dir, "uploads"), join(work, "copy", "uploads")],
      ROOT,
      site.log,
    );
    await loadData(restored, join(work, "copy"));
    await start(restored);
    findings.push(...compareRows(upgraded, snapshotOf(restored)).map(tagged("db restore ")));
    findings.push(
      ...compareRenders(render, await renderPages(restored.base, Object.keys(fixture.render))).map(
        tagged("db restore "),
      ),
    );
    await halt(restored);
    // (2) EmDash import into an empty site.
    if (code === 0) {
      for (const f of ["data.db", "data.db-wal", "data.db-shm"])
        await rm(join(restored.dir, f), { force: true });
      await rm(join(restored.dir, "uploads"), { recursive: true, force: true });
      // The blog template seeds its posts whenever the site starts without content, and an import
      // needs a site without content (EmDash's own rule): they are cleared once it runs.
      await start(restored);
      const rcookie = await devSession(restored.base);
      await emptySite(restored);
      const imported = await emdashImport(restored, rcookie, exported, work);
      notes.push(imported.note);
      if (!imported.ok)
        findings.push({ check: "import", where: "emdash site import", detail: imported.note });
      else {
        const moved = await importEmvbData(adminFetcher(restored, rcookie), emvbData, {
          write: true,
          replace: false,
        });
        for (const [store, c] of Object.entries(moved)) {
          if (c.refused > 0 || c.written !== c.new)
            findings.push({
              check: "import",
              where: `EmVB data ${store}`,
              detail: `${c.written} of ${c.new} new rows written, ${c.refused} refused, ${c.changed} differ`,
            });
        }
        notes.push(
          `EmVB data: ${Object.values(moved).reduce((n, c) => n + c.written, 0)} rows imported`,
        );
        const after = snapshotOf(restored);
        findings.push(...compareBySlug(upgraded, after, ctx.core));
        // EmDash's import stores each media file under a new key and rewrites the references
        // (its media-refs format): a picture is the same when its file's content is.
        findings.push(
          ...compareRenders(
            withMediaHashes(render, mediaHashes(upgraded)),
            withMediaHashes(
              await renderPages(restored.base, Object.keys(fixture.render)),
              mediaHashes(after),
            ),
          ).map(tagged("import ")),
        );
      }
    }
    return { scenario: "backup", fixture: fixture.name, seconds: secs(started), findings, notes };
  } finally {
    await remove(site);
    await remove(restored);
  }
}

/** Deletes the content a stock template seeds, so the site counts as empty for an import. */
async function emptySite(site: UpgradeSite) {
  const db = new Database(join(site.dir, "data.db"));
  try {
    const tables = db
      .query<{ name: string }, []>(
        "select name from sqlite_master where type = 'table' and (name like 'ec\\_%' escape '\\' or name in ('revisions', 'media', 'content_taxonomies', '_emdash_seo', '_emdash_bylines', '_emdash_content_bylines', '_emdash_relations', '_emdash_content_references'))",
      )
      .all();
    for (const { name } of tables) db.run(`delete from "${name}"`);
  } finally {
    db.close();
  }
}

async function emdashImport(site: UpgradeSite, cookie: string, file: string, work: string) {
  const headers = ["-H", `Cookie: ${cookie}`, "-H", "X-EmDash-Request: 1"];
  const log = join(work, "import.log");
  const analyze = await run(
    ["npx", "emdash", "site", "import", file, "--analyze", "--json", "-u", site.base, ...headers],
    site.dir,
    log,
  );
  const text = await readFile(log, "utf8");
  const digest = text.match(/"(?:planDigest|digest)"\s*:\s*"([^"]+)"/)?.[1];
  if (analyze !== 0 || !digest)
    return { ok: false, note: `analyze exit ${analyze}, no plan digest (${log})` };
  const confirm = await run(
    [
      "npx",
      "emdash",
      "site",
      "import",
      file,
      "--plan",
      digest,
      "--confirm",
      "--json",
      "-u",
      site.base,
      ...headers,
    ],
    site.dir,
    log,
  );
  return { ok: confirm === 0, note: `import exit ${confirm} (${log})` };
}

/** Media storage key → the file's content hash. */
const mediaHashes = (s: Snapshot) =>
  new Map(
    Object.values(s.tables["media"] ?? {}).map((r) => [
      String(r["storage_key"]),
      String(r["content_hash"]),
    ]),
  );

/** Media file URLs in `text` named by the file's content hash instead of its storage key. */
const hashMedia = (text: string, hashes: Map<string, string>) =>
  text.replace(/\/_emdash\/api\/media\/file\/([A-Za-z0-9._-]+)/g, (all, key: string) =>
    hashes.has(key) ? `/_emdash/api/media/file/sha:${hashes.get(key)}` : all,
  );

/** Each page with its media file URLs named by content hash (see hashMedia). */
const withMediaHashes = (pages: Record<string, string>, hashes: Map<string, string>) =>
  Object.fromEntries(Object.entries(pages).map(([slug, html]) => [slug, hashMedia(html, hashes)]));

/** Plugin storage keys, without the agent log and presence (activity, not content). */
const storageKeys = (s: Snapshot) =>
  Object.keys(s.tables["_plugin_storage"] ?? {}).filter(
    (k) => !k.startsWith("agentlog/") && !k.startsWith("presence/"),
  );

/** W-1195: agent requests still waiting for an answer, which must not travel in EmVB's data file. */
const waitingRequests = (s: Snapshot) =>
  storageKeys(s).filter(
    (k) =>
      k.startsWith("emvb_requests/") &&
      (s.tables["_plugin_storage"]?.[k]?.["data"] as { status?: unknown } | undefined)?.status ===
        "open",
  );

/** Pages and theme parts matched by slug (an import gives them new ids): same content. */
function compareBySlug(before: Snapshot, after: Snapshot, core: Core): Finding[] {
  const beforeMedia = mediaHashes(before);
  const afterMedia = mediaHashes(after);
  const findings: Finding[] = [];
  for (const table of ["ec_emvb_pages", "ec_emvb_theme_parts"]) {
    const bySlug = new Map(Object.values(after.tables[table] ?? {}).map((r) => [r["slug"], r]));
    for (const row of Object.values(before.tables[table] ?? {})) {
      const now = bySlug.get(row["slug"]);
      const where = `import ${table}/${String(row["slug"])}`;
      if (!now) {
        findings.push({ check: "import", where, detail: "gone" });
        continue;
      }
      for (const column of ["title", "status", "part_type", "conditions", "triggers", "float"]) {
        if (column in row && !isDeepStrictEqual(row[column], now[column]))
          findings.push({
            check: "import",
            where: `${where}.${column}`,
            detail: `${JSON.stringify(row[column])?.slice(0, 80)} → ${JSON.stringify(now[column])?.slice(0, 80)}`,
          });
      }
      const a = core.validateLayout(row["layout"]);
      const b = core.validateLayout(now["layout"]);
      const gone =
        a.ok && b.ok
          ? missing(
              contentOf(a.layout).map((c) => hashMedia(c, beforeMedia)),
              contentOf(b.layout).map((c) => hashMedia(c, afterMedia)),
            )
          : ["unreadable"];
      if (row["layout"] !== null && row["layout"] !== undefined && gone.length > 0)
        findings.push({
          check: "import",
          where: `${where}.layout`,
          detail: `lost ${gone.slice(0, 5).join(", ")}`,
        });
    }
  }
  const waiting = waitingRequests(before);
  const travelled = waiting.filter((k) => storageKeys(after).includes(k));
  if (travelled.length > 0)
    findings.push({
      check: "import",
      where: "plugin storage",
      detail: `waiting agent requests travelled: ${travelled.join(", ")}`,
    });
  const gone = missing(
    storageKeys(before).filter((k) => !waiting.includes(k)),
    storageKeys(after),
  );
  if (gone.length > 0)
    findings.push({
      check: "import",
      where: "plugin storage",
      detail: `not in the import: ${gone.slice(0, 8).join(", ")}${gone.length > 8 ? ` (+${gone.length - 8})` : ""}`,
    });
  return findings;
}

const secs = (started: number) => Math.round((performance.now() - started) / 1000);

export async function fixtureDirs(root: string): Promise<string[]> {
  if (!existsSync(root)) return [];
  return (await readdir(root))
    .toSorted()
    .map((n) => join(root, n))
    .filter((d) => existsSync(join(d, "manifest.json")));
}
