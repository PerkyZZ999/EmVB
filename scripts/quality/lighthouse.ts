/**
 * W-1180: Lighthouse CI (`@lhci/cli`, on Bun, system Chromium) on published fixture pages of the
 * node demo's production build, against the budgets in scripts/quality/budgets.json. Nightly.
 *
 *   bun scripts/quality/lighthouse.ts [--out <dir>] [--port 6711] [--runs 3]
 *
 * Builds the node demo with the job's own data folder (<out>/data: the build bakes its path in),
 * signs in on a dev server on that data, sets up EmVB and publishes the fixture pages, stops it,
 * then starts the production server on port + 1 and runs `lhci collect` (each page `--runs`
 * times) and `lhci assert` (median run) there. Reports stay in <out>/.lighthouseci; the data
 * folder is removed. Exits 1 when a page misses a budget. Never beside another node demo build or
 * dev server in this checkout (verify.ts `excludes`).
 */
import { chromium } from "@playwright/test";
import { mkdir, rm, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { largeLayout } from "../bench-large.ts";
import { benchLayout } from "../bench-render.ts";
import budgets from "./budgets.json";
import {
  buildNodeDemo,
  CHROMIUM,
  prepareIsolatedNodeDemo,
  publishPage,
  signInAndSetUp,
  startNodeDemo,
} from "./demo.ts";

const ROOT = join(import.meta.dir, "../..");
const LHCI = join(ROOT, "node_modules/@lhci/cli/src/cli.js");

/** The pages: a marketing page of about 200 elements, and the 300-node N-002 page. */
export const FIXTURES = [
  { slug: "lh-marketing", title: "Lighthouse marketing", layout: () => largeLayout(7) },
  { slug: "lh-dense", title: "Lighthouse dense", layout: () => benchLayout(300) },
];

/** The lhci configuration: every budget an `error` assertion on the median run. */
export function lhciConfig(urls: readonly string[], runs: number) {
  const assertions: Record<string, [string, Record<string, number | string>]> = {};
  for (const [category, min] of Object.entries(budgets.lighthouse.categories))
    assertions[`categories:${category}`] = [
      "error",
      { minScore: min, aggregationMethod: "median" },
    ];
  for (const [audit, max] of Object.entries(budgets.lighthouse.audits))
    assertions[audit] = ["error", { maxNumericValue: max, aggregationMethod: "median" }];
  return {
    ci: {
      collect: {
        url: urls,
        numberOfRuns: runs,
        chromePath: CHROMIUM,
        settings: { chromeFlags: "--headless=new --no-sandbox" },
      },
      assert: { assertions },
    },
  };
}

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(`--${name}`);
  return i === -1 ? undefined : process.argv[i + 1];
}

async function run(command: string[], cwd: string, env: Record<string, string> = {}) {
  process.stdout.write(`$ ${command.join(" ")}\n`);
  const code = await Bun.spawn(command, {
    cwd,
    env: { ...process.env, ...env },
    stdout: "inherit",
    stderr: "inherit",
  }).exited;
  return code;
}

if (import.meta.main) {
  const out = resolve(arg("out") ?? join(ROOT, ".verify", "lighthouse"));
  const port = Number(arg("port") ?? 6711);
  const runs = Number(arg("runs") ?? 3);
  const data = join(out, "data");
  const demoDir = join(out, "demo");
  await rm(data, { recursive: true, force: true });
  await rm(demoDir, { recursive: true, force: true });
  await mkdir(data, { recursive: true });
  let code = 1;
  try {
    const iso = await prepareIsolatedNodeDemo(demoDir);
    if ((await buildNodeDemo(data, iso)) !== 0) throw new Error("the node demo build failed");
    const dev = await startNodeDemo("dev", port, data, join(out, "dev.log"), ROOT, iso);
    const browser = await chromium.launch({ executablePath: CHROMIUM });
    try {
      const context = await browser.newContext();
      const page = await context.newPage();
      await signInAndSetUp(page, dev.base);
      for (const f of FIXTURES)
        // oxlint-disable-next-line no-await-in-loop -- one page at a time
        await publishPage(context, dev.base, f.slug, f.title, f.layout());
    } finally {
      await browser.close();
      await dev.stop();
    }
    const prod = await startNodeDemo("prod", port + 1, data, join(out, "prod.log"), ROOT, iso);
    try {
      const urls = FIXTURES.map((f) => `${prod.base}/${f.slug}`);
      for (const url of urls) {
        // oxlint-disable-next-line no-await-in-loop -- a published page answers 200, a draft 404
        const res = await fetch(url);
        if (res.status !== 200) throw new Error(`${url} answered ${res.status}, not 200`);
      }
      const rc = join(out, "lighthouserc.json");
      await writeFile(rc, `${JSON.stringify(lhciConfig(urls, runs), null, 2)}\n`);
      await rm(join(out, ".lighthouseci"), { recursive: true, force: true });
      const collected = await run(["bun", "--bun", LHCI, "collect", `--config=${rc}`], out);
      code =
        collected !== 0
          ? collected
          : await run(["bun", "--bun", LHCI, "assert", `--config=${rc}`], out);
    } finally {
      await prod.stop();
    }
  } finally {
    await rm(data, { recursive: true, force: true });
    await rm(demoDir, { recursive: true, force: true });
  }
  process.stdout.write(
    `lighthouse: ${code === 0 ? "every page within budget" : "over budget or failed"}; reports in ${join(out, ".lighthouseci")}\n`,
  );
  process.exit(code);
}
