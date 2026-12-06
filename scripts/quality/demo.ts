/**
 * W-1180: a node demo of a quality job's own (its port, its data folder, its log), for the editor
 * bench and Lighthouse: started in its own process group and stopped as a whole, like the box
 * round's (scripts/box-round.ts).
 */
import type { BrowserContext, Page } from "@playwright/test";
import { existsSync, statSync } from "node:fs";
import { mkdir, rm, symlink } from "node:fs/promises";
import { join, resolve } from "node:path";

const ROOT = join(import.meta.dir, "../..");
export const CHROMIUM = process.env["EMVB_CHROMIUM"] ?? "/usr/bin/chromium";

/** W-1179: `group` is the server's process group (its whole process tree), for its memory. */
export type Demo = { base: string; stop: () => Promise<void>; group: number };

const viteStamp = (dir: string) => {
  const meta = join(dir, "deps", "_metadata.json");
  return existsSync(meta) ? statSync(meta).mtimeMs : -1;
};

/**
 * Copy-on-write seeds `target` from `source`'s warm Vite cache when `source` is newer, so a fresh
 * dev server skips the 20–40 s / 3–4 GB Vite dependency optimisation spike.
 */
async function seedViteCacheDir(target: string, root = ROOT): Promise<void> {
  const from = join(root, "demos/node/node_modules/.vite");
  if (viteStamp(from) < 0 || viteStamp(target) >= viteStamp(from)) return;
  await rm(target, { recursive: true, force: true });
  await mkdir(join(target, ".."), { recursive: true });
  await Bun.spawn(["cp", "-a", "--reflink=auto", from, target], {
    stdout: "ignore",
    stderr: "ignore",
  }).exited;
}

const DEMO_COPIES = [
  "astro.config.mjs",
  "package.json",
  "tsconfig.json",
  "public",
  "seed",
  "src",
  ".env",
] as const;

/**
 * Prepares a lightweight isolated copy of `demos/node` at `dir` (copies tiny source/config files
 * so Astro's `src/live.config.ts` root check resolves inside `dir`, symlinks `node_modules`, and
 * gives the job its own `.astro/`, `.emdash/`, `dist/` and Vite cache). Jobs using this never
 * touch `demos/node/`, so builds and dev servers run side by side safely.
 */
export async function prepareIsolatedNodeDemo(
  dir: string,
  root = ROOT,
): Promise<{ cwd: string; viteCache: string }> {
  const cwd = resolve(dir);
  const srcDemo = join(root, "demos/node");
  await rm(cwd, { recursive: true, force: true });
  await mkdir(cwd, { recursive: true });
  const toCopy = DEMO_COPIES.map((name) => join(srcDemo, name)).filter((p) => existsSync(p));
  if (toCopy.length > 0) {
    const cp = Bun.spawn(["cp", "-a", "--reflink=auto", ...toCopy, cwd], {
      stdout: "ignore",
      stderr: "pipe",
    });
    if ((await cp.exited) !== 0) {
      const err = await new Response(cp.stderr).text();
      throw new Error(`prepareIsolatedNodeDemo copy failed: ${err.trim()}`);
    }
  }
  const nodeModules = join(srcDemo, "node_modules");
  if (existsSync(nodeModules)) await symlink(nodeModules, join(cwd, "node_modules"));
  const viteCache = join(cwd, ".vite");
  await seedViteCacheDir(viteCache, root);
  if (root !== ROOT && viteStamp(viteCache) < 0) await seedViteCacheDir(viteCache, ROOT);
  return { cwd, viteCache };
}

/** Builds the node demo inside `cwd` (either `demos/node` or an isolated demo dir). */
export async function buildNodeDemo(
  data: string,
  opts: { cwd?: string; viteCache?: string } = {},
): Promise<number> {
  const cwd = opts.cwd ?? join(ROOT, "demos/node");
  return Bun.spawn(["bun", "x", "astro", "build"], {
    cwd,
    env: {
      ...process.env,
      EMVB_DEMO_DATA: data,
      ...(opts.viteCache ? { EMVB_VITE_CACHE: opts.viteCache } : {}),
    },
    stdout: "inherit",
    stderr: "inherit",
  }).exited;
}

async function answers(url: string, seconds: number): Promise<boolean> {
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

/**
 * `dev`: `astro dev` on `port`; `prod`: the built server (`demos/node/dist`, built with the same
 * data folder). Both on `data` (EMVB_DEMO_DATA), output in `log`. W-1174: `root` is the checkout
 * to serve (the visual check's base worktree); this one by default.
 */
export async function startNodeDemo(
  mode: "dev" | "prod",
  port: number,
  data: string,
  log: string,
  root = ROOT,
  opts: { cwd?: string; viteCache?: string } = {},
): Promise<Demo> {
  await mkdir(data, { recursive: true });
  const cwd = opts.cwd ?? join(root, "demos/node");
  const viteCache = opts.viteCache ?? process.env["EMVB_VITE_CACHE"];
  if (mode === "dev" && viteCache) {
    const resolvedCache = resolve(cwd, viteCache);
    if (resolvedCache !== join(root, "demos/node/node_modules/.vite")) {
      await seedViteCacheDir(resolvedCache, root);
    }
  }
  const command =
    mode === "dev"
      ? [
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
        ]
      : ["setsid", "bun", "./dist/server/entry.mjs"];
  const proc = Bun.spawn(command, {
    cwd,
    env: {
      ...process.env,
      ASTRO_DEV_BACKGROUND: "1",
      EMVB_DEMO_DATA: data,
      ...(viteCache ? { EMVB_VITE_CACHE: viteCache } : {}),
      HOST: "127.0.0.1",
      PORT: String(port),
    },
    stdout: Bun.file(log),
    stderr: "ignore",
  });
  const stop = async () => {
    for (const signal of ["SIGTERM", "SIGKILL"] as const) {
      try {
        process.kill(-proc.pid, signal);
      } catch {
        return; // already gone
      }
      // oxlint-disable-next-line no-await-in-loop -- give it time to stop before the kill
      await Promise.race([proc.exited, Bun.sleep(5000)]);
    }
  };
  const base = `http://127.0.0.1:${port}`;
  if (!(await answers(`${base}/`, 300))) {
    await stop();
    throw new Error(`the node demo (${mode}) didn't answer on ${base}; see ${log}`);
  }
  return { base, stop, group: proc.pid };
}

/** Signs in with the dev bypass and runs Set up EmVB once (dev server only). */
export async function signInAndSetUp(page: Page, base: string) {
  // A cold dev server reloads the page while Vite optimises dependencies: retry the visit.
  for (let i = 0; ; i++) {
    try {
      // oxlint-disable-next-line no-await-in-loop -- retries
      await page.goto(`${base}/_emdash/api/setup/dev-bypass?redirect=/_emdash/admin`, {
        timeout: 120_000,
      });
      // oxlint-disable-next-line no-await-in-loop -- same
      await page.waitForURL("**/_emdash/admin**", { timeout: 180_000 });
      break;
    } catch (error) {
      if (i === 5) throw error;
    }
  }
  const welcome = page.getByRole("button", { name: "Get Started" });
  const action = page.getByRole("button", { name: /^(Set up|Upgrade) EmVB$/ });
  const ready = page.locator('[data-emvb-setup="ready"]');
  // A cold dev server's first admin load can stall on "Loading EmDash...": reload up to 3 times.
  for (let attempt = 1; ; attempt++) {
    // oxlint-disable-next-line no-await-in-loop -- retries on cold admin stall
    await page.goto(`${base}/_emdash/admin/plugins/emvb/pages`, { timeout: 120_000 });
    // oxlint-disable-next-line no-await-in-loop -- race welcome against setup/ready (no 15 s sleep)
    const shown = await welcome
      .or(action)
      .or(ready)
      .first()
      .waitFor({ timeout: 45_000 })
      .then(
        () => true,
        () => false,
      );
    if (shown) break;
    if (attempt === 3) throw new Error("EmVB setup screen did not load after 3 attempts");
  }
  if (await welcome.isVisible()) {
    await welcome.click();
    await action.or(ready).first().waitFor({ timeout: 60_000 });
  }
  if (await action.isVisible()) await action.click();
  await ready.waitFor({ timeout: 60_000 });
}

/** Creates and publishes an EmVB page through the content API; returns its slug. */
export async function publishPage(
  context: BrowserContext,
  base: string,
  slug: string,
  title: string,
  layout: unknown,
): Promise<string> {
  const headers = { "X-EmDash-Request": "1", "content-type": "application/json" };
  const created = await context.request.post(`${base}/_emdash/api/content/emvb_pages`, {
    headers,
    data: JSON.stringify({ data: { title, layout }, slug }),
  });
  if (!created.ok())
    throw new Error(`creating ${slug}: ${created.status()} ${await created.text()}`);
  const id = ((await created.json()) as { data: { item: { id: string } } }).data.item.id;
  const got = (await (
    await context.request.get(`${base}/_emdash/api/content/emvb_pages/${id}`, { headers })
  ).json()) as { data: Record<string, unknown> };
  const published = await context.request.post(
    `${base}/_emdash/api/content/emvb_pages/${id}/publish`,
    { headers, data: JSON.stringify({ _rev: got.data["_rev"] }) },
  );
  if (!published.ok())
    throw new Error(`publishing ${slug}: ${published.status()} ${await published.text()}`);
  return slug;
}
