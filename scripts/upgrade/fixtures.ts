/**
 * W-1170: the historical corpus. For each past release, a real installation: a stock EmDash site,
 * that release's packed tarballs installed as a user would, Set up EmVB pressed in its own admin,
 * then filled through its own routes (corpus.ts). What is kept is compact: the database
 * (VACUUM INTO), the uploads, the snapshot of everything EmVB stored, each published page's HTML
 * as that release rendered it, and a manifest. The site itself is deleted.
 */
import { existsSync } from "node:fs";
import { cp, mkdir, readdir, rm, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { compareVersions, Site, seedCorpus } from "./corpus.ts";
import type { ReleaseCore } from "./corpus.ts";
import {
  copyDatabase,
  halt,
  makeSite,
  remove,
  renderPages,
  setupInBrowser,
  start,
} from "./site.ts";
import { readSnapshot } from "./snapshot.ts";

export type FixtureSpec = { release: string; emdash: string };
export const fixtureName = (f: FixtureSpec) => `${f.release}-emdash-${f.emdash}`;

/** Every 1.x release on the EmDash floor all of them support (1.4.0), and 1.6.0 on EmDash 1.6.0. */
export const RELEASES = [
  "1.0.0",
  "1.1.0",
  "1.1.1",
  "1.1.2",
  "1.2.0",
  "1.3.0",
  "1.4.0",
  "1.4.1",
  "1.4.2",
  "1.5.0",
  "1.5.1",
  "1.6.0",
];
export const FIXTURES: FixtureSpec[] = [
  ...RELEASES.map((release) => ({ release, emdash: "1.4.0" })),
  { release: "1.6.0", emdash: "1.6.0" },
];

/** The extensions a release's site configures: the hello extension (1.4+), the five kits (1.6+). */
export function extensionsOf(release: string): string[] {
  if (compareVersions(release, "1.6.0") >= 0)
    return ["hello", "bulma", "carbon", "uikit", "pure", "spectrum"];
  return compareVersions(release, "1.4.0") >= 0 ? ["hello"] : [];
}

/**
 * The release's tarballs: from dogfood/release-<v>/ where the release kept them, else npm's
 * (`npm pack @perkyzz/emvb@<v>`), with the hello extension packed from this checkout.
 */
/**
 * PROJECT_EMVB/dogfood: the first ancestor of this checkout holding one. The main checkout is one
 * level below PROJECT_EMVB and a worktree two, so a fixed `../` count found it from one only.
 */
export function dogfoodDir(from = import.meta.dir): string {
  for (let dir = from; dir !== dirname(dir); dir = dirname(dir)) {
    if (existsSync(join(dir, "dogfood"))) return join(dir, "dogfood");
  }
  return join(from, "dogfood");
}

export async function releaseTarballs(
  release: string,
  cache: string,
  helloTarball: string,
): Promise<string[]> {
  const dogfood = join(dogfoodDir(), `release-${release}`);
  const dir = existsSync(dogfood) ? dogfood : join(cache, release);
  const names = ["emvb-icons", "emvb"];
  if (compareVersions(release, "1.6.0") >= 0)
    names.push(...["bulma", "carbon", "uikit", "pure", "spectrum"].map((k) => `emvb-kit-${k}`));
  if (!existsSync(dogfood)) {
    await mkdir(dir, { recursive: true });
    for (const name of names) {
      const proc = Bun.spawn(
        ["npm", "pack", `@perkyzz/${name}@${release}`, "--pack-destination", dir],
        { stdout: "ignore", stderr: "inherit" },
      );
      // oxlint-disable-next-line no-await-in-loop -- one download after another
      if ((await proc.exited) !== 0) throw new Error(`npm pack @perkyzz/${name}@${release} failed`);
    }
  }
  const tarballs = names.map((name) => join(dir, `perkyzz-${name}-${release}.tgz`));
  for (const t of tarballs) if (!existsSync(t)) throw new Error(`missing ${t}`);
  return [...tarballs, ...(extensionsOf(release).includes("hello") ? [helloTarball] : [])];
}

export async function buildFixture(o: {
  spec: FixtureSpec;
  out: string;
  sites: string;
  templates: string;
  logs: string;
  port: number;
  tarballs: string[];
}): Promise<{ ok: boolean; seconds: number; detail: string }> {
  const started = performance.now();
  const name = fixtureName(o.spec);
  const log = join(o.logs, `fixture-${name}.log`);
  const site = await makeSite({
    dir: join(o.sites, `fixture-${name}`),
    templates: o.templates,
    emdash: o.spec.emdash,
    tarballs: o.tarballs,
    extensions: extensionsOf(o.spec.release),
    port: o.port,
    log,
  });
  try {
    await start(site);
    const cookie = await setupInBrowser(site.base);
    const core = (await import(
      join(site.dir, "node_modules/@perkyzz/emvb/src/core/index.ts")
    )) as ReleaseCore;
    const seeded = await seedCorpus(
      new Site(site.base, cookie),
      core,
      o.spec.release,
      extensionsOf(o.spec.release).includes("hello"),
    );
    const { manifest } = seeded;
    if (manifest.failures.length > 0)
      return { ok: false, seconds: secs(started), detail: manifest.failures.join("; ") };
    const slugs = manifest.pages.map((p) => p.slug);
    const render = await renderPages(site.base, slugs);
    const unrendered = manifest.pages.filter(
      (p) => p.published && !render[p.slug]?.startsWith("<!-- status 200 -->"),
    );
    if (unrendered.length > 0)
      return {
        ok: false,
        seconds: secs(started),
        detail: `not 200: ${unrendered.map((p) => p.slug).join(", ")}`,
      };
    await halt(site);
    const dir = join(o.out, name);
    await rm(dir, { recursive: true, force: true });
    await mkdir(join(dir, "render"), { recursive: true });
    await copyDatabase(site, join(dir, "data.db"));
    await cp(join(site.dir, "uploads"), join(dir, "uploads"), { recursive: true });
    const snapshot = readSnapshot(join(dir, "data.db"), join(dir, "uploads"));
    await writeFile(join(dir, "before.json"), JSON.stringify(snapshot));
    for (const [slug, html] of Object.entries(render))
      await writeFile(join(dir, "render", `${slug}.html`), html);
    await writeFile(
      join(dir, "manifest.json"),
      `${JSON.stringify({ ...manifest, emdash: o.spec.emdash, extensions: extensionsOf(o.spec.release), createdAt: new Date().toISOString() }, null, 2)}\n`,
    );
    const docs = Object.values(snapshot.tables).reduce(
      (n, rows) => n + Object.keys(rows).length,
      0,
    );
    return {
      ok: true,
      seconds: secs(started),
      detail: `${manifest.pages.length} pages, ${manifest.parts.length} parts, ${docs} rows, ${Object.keys(snapshot.files).length} files; refused by ${o.spec.release}: ${[...new Set(manifest.dropped.map((d) => d.message.match(/\(([\w:/-]+) /)?.[1] ?? d.message))].join(", ") || "none"}`,
    };
  } finally {
    await remove(site);
  }
}

const secs = (started: number) => Math.round((performance.now() - started) / 1000);

/** sha256 of every file of every fixture, for the committed manifest (content, not timestamps). */
export async function fixtureChecksums(out: string): Promise<Record<string, string>> {
  const sums: Record<string, string> = {};
  for (const name of (await readdir(out)).toSorted()) {
    if (!existsSync(join(out, name, "before.json"))) continue;
    // The snapshot is what the checks compare; the database file itself carries page-level noise.
    sums[name] = new Bun.CryptoHasher("sha256")
      .update(await Bun.file(join(out, name, "before.json")).text())
      .digest("hex");
  }
  return sums;
}
