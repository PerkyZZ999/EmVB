/**
 * W-1180: a node demo of a quality job's own (its port, its data folder, its log), for the editor
 * bench and Lighthouse: started in its own process group and stopped as a whole, like the box
 * round's (scripts/box-round.ts).
 */
import type { BrowserContext, Page } from "@playwright/test";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";

const ROOT = join(import.meta.dir, "../..");
export const CHROMIUM = process.env["EMVB_CHROMIUM"] ?? "/usr/bin/chromium";

/** W-1179: `group` is the server's process group (its whole process tree), for its memory. */
export type Demo = { base: string; stop: () => Promise<void>; group: number };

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
): Promise<Demo> {
  await mkdir(data, { recursive: true });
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
    cwd: join(root, "demos/node"),
    env: {
      ...process.env,
      ASTRO_DEV_BACKGROUND: "1",
      EMVB_DEMO_DATA: data,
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
  await page.goto(`${base}/_emdash/admin/plugins/emvb/pages`, { timeout: 120_000 });
  const welcome = page.getByRole("button", { name: "Get Started" });
  await welcome.waitFor({ timeout: 15_000 }).catch(() => undefined);
  if (await welcome.isVisible()) await welcome.click();
  const action = page.getByRole("button", { name: /^(Set up|Upgrade) EmVB$/ });
  const ready = page.locator('[data-emvb-setup="ready"]');
  await action.or(ready).first().waitFor({ timeout: 120_000 });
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
