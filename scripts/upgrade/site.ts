/**
 * W-1170: one stock EmDash site for the upgrade check: made from a stock-smoke template (copied
 * copy-on-write), EmVB installed from tarballs, the fixture's route, a dev server on its own port.
 */
import { chromium } from "@playwright/test";
import { cp, mkdir, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { run, serve, stop, template, up } from "../stock-smoke/process.ts";
import { STOCK_SITES, astroConfig } from "../stock-smoke/sites.ts";
import type { StockSite } from "../stock-smoke/sites.ts";
import { UPGRADE_ROUTE } from "./route.ts";

export const ROOT = join(import.meta.dir, "../..");
export const executablePath = process.env["EMVB_CHROMIUM"] ?? "/usr/bin/chromium";

function stockSite(emdash: string): StockSite {
  const site = STOCK_SITES.find((s) => s.platform === "node" && s.emdash === emdash);
  if (!site) throw new Error(`no stock Node site for EmDash ${emdash}`);
  return site;
}

export type UpgradeSite = {
  dir: string;
  port: number;
  base: string;
  log: string;
  stock: StockSite;
  server?: ReturnType<typeof serve>;
};

/** A fresh site in `dir` from the template of EmDash `emdash`, with `tarballs` installed. */
export async function makeSite(o: {
  dir: string;
  templates: string;
  emdash: string;
  tarballs: string[];
  extensions: string[];
  port: number;
  log: string;
}): Promise<UpgradeSite> {
  const stock = stockSite(o.emdash);
  const from = await template(stock, o.templates, o.log);
  await rm(o.dir, { recursive: true, force: true });
  if ((await run(["cp", "-a", "--reflink=auto", from, o.dir], ROOT, o.log)) !== 0)
    throw new Error(`copying the ${stock.name} template failed`);
  const site: UpgradeSite = {
    dir: o.dir,
    port: o.port,
    base: `http://127.0.0.1:${o.port}`,
    log: o.log,
    stock,
  };
  await install(site, o.tarballs, o.extensions);
  return site;
}

/** Installs (or replaces) EmVB from `tarballs` and writes the config for `extensions`. */
export async function install(site: UpgradeSite, tarballs: string[], extensions: string[]) {
  if (
    (await run(
      ["npm", "i", "--no-audit", "--no-fund", "--prefer-offline", ...tarballs],
      site.dir,
      site.log,
    )) !== 0
  )
    throw new Error(`npm install of ${tarballs.join(" ")} failed (${site.log})`);
  await writeFile(join(site.dir, "astro.config.mjs"), astroConfig(site.stock, extensions));
  await mkdir(join(site.dir, "src/pages/v"), { recursive: true });
  await writeFile(join(site.dir, "src/pages/v/[slug].astro"), UPGRADE_ROUTE);
}

export async function start(site: UpgradeSite) {
  // Astro 7.4 backgrounds `astro dev` when an agent runs it; this keeps it in the foreground.
  site.server = serve(
    ["npx", "astro", "dev", "--host", "127.0.0.1", "--port", String(site.port)],
    site.dir,
    `${site.log}.server`,
    { ASTRO_DEV_BACKGROUND: "1" },
  );
  if (!(await up(site.port))) throw new Error(`the dev server on ${site.port} did not start`);
}

/** Stops the server. `kill` sends SIGKILL at once, as a crash or a pulled plug would. */
export async function halt(site: UpgradeSite, kill = false) {
  if (!site.server) return;
  if (kill) {
    try {
      process.kill(-site.server.pid, "SIGKILL");
    } catch {
      // Already gone.
    }
    await site.server.exited;
  } else await stop(site.server);
  site.server = undefined;
}

export async function remove(site: UpgradeSite) {
  await halt(site);
  await rm(site.dir, { recursive: true, force: true });
}

/** The site's data (SQLite file and uploads) replaced by a fixture's. */
export async function loadData(site: UpgradeSite, fixture: string) {
  for (const f of ["data.db", "data.db-wal", "data.db-shm"])
    await rm(join(site.dir, f), { force: true });
  await rm(join(site.dir, "uploads"), { recursive: true, force: true });
  await cp(join(fixture, "data.db"), join(site.dir, "data.db"));
  await cp(join(fixture, "uploads"), join(site.dir, "uploads"), { recursive: true });
}

/** A compact, consistent copy of the site's database (the server stopped or idle). */
export async function copyDatabase(site: UpgradeSite, to: string) {
  await rm(to, { force: true });
  if (
    (await run(["sqlite3", join(site.dir, "data.db"), `VACUUM INTO '${to}'`], ROOT, site.log)) !== 0
  )
    throw new Error(`VACUUM INTO ${to} failed`);
}

/**
 * Signs in through the admin and presses Set up / Upgrade EmVB as an administrator does, with
 * the release's own admin code. Returns the session cookie.
 */
export async function setupInBrowser(base: string): Promise<string> {
  const browser = await chromium.launch({ executablePath });
  try {
    const context = await browser.newContext({ baseURL: base });
    const page = await context.newPage();
    await page.goto("/_emdash/api/setup/dev-bypass?redirect=/_emdash/admin", { timeout: 180_000 });
    await page.waitForURL("**/_emdash/admin**", { timeout: 180_000 });
    const welcome = page.getByRole("button", { name: "Get Started" });
    const action = page.getByRole("button", { name: /^(Set up|Upgrade) EmVB$/ });
    const ready = page.locator('[data-emvb-setup="ready"]');
    // A cold dev server reloads the admin while Vite optimises (as stock-smoke/checks.ts knows).
    for (let attempt = 1; ; attempt++) {
      // oxlint-disable-next-line no-await-in-loop -- one load after another
      await page.goto("/_emdash/admin/plugins/emvb/pages", { timeout: 180_000 });
      // oxlint-disable-next-line no-await-in-loop -- same
      await welcome.waitFor({ timeout: 15_000 }).catch(() => undefined);
      // oxlint-disable-next-line no-await-in-loop -- same
      if (await welcome.isVisible()) await welcome.click();
      // oxlint-disable-next-line no-await-in-loop -- same
      const shown = await action
        .or(ready)
        .first()
        .waitFor({ timeout: 60_000 })
        .then(
          () => true,
          () => false,
        );
      if (shown) break;
      if (attempt === 3) throw new Error("EmVB's setup screen didn't show after three loads");
    }
    if (await action.isVisible()) await action.click();
    await ready.waitFor({ timeout: 60_000 });
    return (await context.cookies())
      .filter((c) => c.name === "astro-session")
      .map((c) => `${c.name}=${c.value}`)
      .join("; ");
  } finally {
    await browser.close();
  }
}

/** The published HTML of each page, read as a visitor (no session). */
export async function renderPages(base: string, slugs: string[]): Promise<Record<string, string>> {
  const out: Record<string, string> = {};
  for (const slug of slugs) {
    // oxlint-disable-next-line no-await-in-loop -- one page at a time on a dev server
    const res = await fetch(`${base}/v/${slug}`);
    // oxlint-disable-next-line no-await-in-loop -- same
    out[slug] = `<!-- status ${res.status} -->\n${await res.text()}`;
  }
  return out;
}
