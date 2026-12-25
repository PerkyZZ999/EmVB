/**
 * W-1178: DAST with OWASP ZAP on the node demo's production build, on this machine only. Weekly.
 *
 *   bun scripts/quality/zap.ts [--out <dir>] [--port 6811] [--minutes 40] [--quick]
 *
 * Builds the node demo on the job's own data folder, signs in on a dev server on that data (the
 * dev bypass, as e2e/support/prod-auth.ts does), sets up EmVB and publishes the fixture pages,
 * stops it, then starts the production server on port + 1. ZAP (the pinned image below) runs as a
 * daemon in a container that can reach nothing but that server: pasta's `--splice-only` gives it
 * no network device, only its loopback port `port + 1` forwarded to the host's. Its proxy and API
 * are published on 127.0.0.1:port + 2.
 *
 * Through ZAP's proxy: an anonymous browser visits the public pages (baseline), then, unless
 * `--quick`, the signed-in browser opens the admin and the editor, and every EmVB route is called
 * once as that user (the API scan's inventory). Then an Automation Framework plan spiders the
 * public site, waits for the passive scan and, unless `--quick`, runs the active scan on what was
 * recorded (signed in, the session's own requests replayed) for at most `--minutes`. Every alert
 * of risk Low or above that scripts/quality/zap-triage.json doesn't accept fails the job.
 * Reports in <out>/wrk (zap-report.json, zap-report.html) and <out>/zap-summary.{json,md}; the
 * data folder is removed. Never beside another node demo build or dev server in this checkout.
 */
import { chromium, request as apiRequest, type BrowserContext } from "@playwright/test";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import * as fc from "fast-check";
import type { z } from "zod";
import { zodArb } from "../../packages/emvb/test/arbitraries/zod.ts";
import { largeLayout } from "../bench-large.ts";
import { createPlugin } from "../../packages/emvb/src/server/plugin.ts";
import {
  buildNodeDemo,
  CHROMIUM,
  prepareIsolatedNodeDemo,
  publishPage,
  signInAndSetUp,
  startNodeDemo,
} from "./demo.ts";
import triageFile from "./zap-triage.json";

const ROOT = join(import.meta.dir, "../..");

/** `stable` on 2026-12-05 (ZAP 2.17.1), by digest: a run never pulls, and never changes under us. */
const IMAGE =
  "ghcr.io/zaproxy/zaproxy@sha256:5ca82326d46caeb263d64ace43af453219ba1c86375017d079b315680e24e2d7";

const FIXTURES = [{ slug: "zap-marketing", title: "ZAP marketing", layout: () => largeLayout(3) }];

/** Paths the active scan leaves alone: they would end the session it scans with. */
export const SCAN_EXCLUDES = [
  ".*/_emdash/api/auth/.*",
  ".*/_emdash/api/admin/users.*",
  ".*/_emdash/api/setup/.*",
];

/**
 * Active rules left out, with why. DOM XSS (40026) starts a Firefox per scanner thread inside the
 * container: OOM-killed at 4 GB twice (2026-12-05). EmVB's public pages run no script but its
 * optional runtimes; XSS in its output is W-1162's and W-1177's (properties, payload grammar).
 */
export const DISABLED_RULES = [
  { id: 40026, name: "Cross Site Scripting (DOM Based)", threshold: "off" },
];

type Routes = Record<string, { input?: z.ZodType }>;

/**
 * Every EmVB route with what to send it: a body its input schema accepts (fixed seed, plain text,
 * the fixture page's id for `pageId`), or nothing (a GET) for a route that takes no input.
 */
export function routeInventory(pageId: string): Promise<[string, unknown][]> {
  const routes = (createPlugin() as unknown as { routes: Routes }).routes;
  const opts = {
    text: fc.constant("ZAP sample"),
    key: (key: string) => (key === "pageId" && pageId ? fc.constant(pageId) : undefined),
  };
  return Promise.all(
    Object.entries(routes).map(async ([route, { input }]): Promise<[string, unknown]> => [
      route,
      input ? (await fc.sample(zodArb(input, opts), { numRuns: 1, seed: 1178 }))[0] : undefined,
    ]),
  );
}

/**
 * The container: no network but its loopback port `demoPort` spliced to the host's (no tap device,
 * so no route anywhere else, not even to other host ports), memory-capped, removed when stopped.
 */
export function containerCommand(o: {
  name: string;
  demoPort: number;
  zapPort: number;
  wrk: string;
}): string[] {
  return [
    "podman",
    "run",
    "--rm",
    "--init",
    "--pull",
    "never",
    "--name",
    o.name,
    // Java looks its own host name up at start; with no network there is no DNS to ask.
    "--hostname",
    "zap",
    "--add-host",
    "zap:127.0.0.1",
    "--network",
    `pasta:--splice-only,-T,${o.demoPort}`,
    "-p",
    `127.0.0.1:${o.zapPort}:8090`,
    "--memory",
    "4g",
    "--memory-swap",
    "4g",
    "--userns",
    "keep-id:uid=1000,gid=1000",
    "-v",
    `${o.wrk}:/zap/wrk`,
    IMAGE,
    "zap.sh",
    "-daemon",
    "-Xmx3g",
    "-host",
    "0.0.0.0",
    "-port",
    "8090",
    // No update checks or other calls home: there is no network for them anyway.
    "-silent",
    "-config",
    "api.disablekey=true",
    "-config",
    "api.addrs.addr.name=.*",
    "-config",
    "api.addrs.addr.regex=true",
  ];
}

/** The Automation Framework plan (JSON is YAML). */
export function plan(o: { base: string; quick: boolean; minutes: number }) {
  return {
    env: {
      contexts: [{ name: "demo", urls: [`${o.base}/`], excludePaths: SCAN_EXCLUDES }],
      parameters: { failOnError: true, failOnWarning: false, progressToStdout: false },
    },
    jobs: [
      {
        type: "spider",
        parameters: { context: "demo", url: `${o.base}/`, maxDuration: 3, maxChildren: 50 },
      },
      { type: "passiveScan-wait", parameters: { maxDuration: 5 } },
      ...(o.quick
        ? []
        : [
            {
              type: "activeScan",
              parameters: {
                context: "demo",
                maxScanDurationInMins: o.minutes,
                maxRuleDurationInMins: 4,
                threadPerHost: 8,
              },
              policyDefinition: { rules: DISABLED_RULES },
            },
            { type: "passiveScan-wait", parameters: { maxDuration: 5 } },
          ]),
      ...["json", "html"].map((ext) => ({
        type: "report",
        parameters: {
          template: `traditional-${ext}`,
          reportDir: "/zap/wrk",
          reportFile: `zap-report.${ext}`,
        },
      })),
    ],
  };
}

type Instance = { uri: string; method: string; param?: string; evidence?: string };
type Alert = {
  pluginid: string;
  name: string;
  riskcode: string;
  confidence: string;
  instances: Instance[];
};
export type Report = { site: { "@name": string; alerts: Alert[] }[] };
type Rule = {
  pluginId: string;
  alert: string;
  where: string;
  class: string;
  reason: string;
};

const RISKS = ["Informational", "Low", "Medium", "High"] as const;

/** One alert's instances that no rule accepts; the path of each instance is matched. */
type Finding = { pluginId: string; alert: string; risk: string; instances: Instance[] };

/**
 * Alerts of the demo's site sorted into failing (risk Low or above, some instance accepted by no
 * rule), accepted and informational; plus rules that matched nothing (stale, or not reached by a
 * quick run).
 */
export function triage(report: Report, rules: readonly Rule[], base: string) {
  const failing: Finding[] = [];
  const accepted: Finding[] = [];
  const informational: Finding[] = [];
  const used = new Set<Rule>();
  const site = report.site.filter((s) => s["@name"] === base);
  for (const alert of site.flatMap((s) => s.alerts)) {
    const risk = RISKS[Number(alert.riskcode)] ?? "unknown";
    const own = rules.filter((r) => r.pluginId === alert.pluginid);
    const open = alert.instances.filter((i) => {
      const path = i.uri.startsWith(base) ? i.uri.slice(base.length) || "/" : i.uri;
      const rule = own.find((r) => new RegExp(r.where).test(path));
      if (rule) used.add(rule);
      return !rule;
    });
    const finding = { pluginId: alert.pluginid, alert: alert.name, risk };
    if (risk === "Informational") informational.push({ ...finding, instances: alert.instances });
    else if (open.length > 0) failing.push({ ...finding, instances: open });
    else accepted.push({ ...finding, instances: alert.instances });
  }
  return { failing, accepted, informational, unused: rules.filter((r) => !used.has(r)) };
}

const findingRows = (fs: Finding[]) =>
  fs.map(
    (f) =>
      `| ${f.pluginId} | ${f.risk} | ${f.alert} | ${f.instances.length} | ${f.instances
        .slice(0, 3)
        .map((i) => `${i.method} ${i.uri}${i.param ? ` (${i.param})` : ""}`)
        .join("<br>")
        .replaceAll("|", "\\|")} |`,
  );

const findingTable = (title: string, fs: Finding[]) => [
  `## ${title} (${fs.length})`,
  "",
  "| Plugin | Risk | Alert | Instances | First instances |",
  "| --- | --- | --- | --- | --- |",
  ...findingRows(fs),
  "",
];

function summaryMarkdown(t: ReturnType<typeof triage>, meta: Record<string, string>) {
  return [
    "# ZAP scan",
    "",
    ...Object.entries(meta).map(([k, v]) => `- ${k}: ${v}`),
    "",
    ...findingTable("Failing", t.failing),
    ...findingTable("Accepted by zap-triage.json", t.accepted),
    ...findingTable("Informational", t.informational),
    `Rules that matched nothing: ${t.unused.map((r) => `${r.pluginId} (${r.where})`).join(", ") || "none"}`,
    "",
  ].join("\n");
}

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(`--${name}`);
  return i === -1 ? undefined : process.argv[i + 1];
}

async function run(command: string[], cwd: string, env: Record<string, string> = {}) {
  process.stdout.write(`$ ${command.join(" ")}\n`);
  return Bun.spawn(command, { cwd, env: { ...process.env, ...env }, stdout: "inherit" }).exited;
}

/** ZAP's API, reached through its own proxy (it answers for the host `zap`). */
const zapApi = async (proxy: string, path: string): Promise<Record<string, unknown>> => {
  const res = await fetch(`http://zap/JSON/${path}`, {
    proxy,
    signal: AbortSignal.timeout(30_000),
  });
  if (!res.ok) throw new Error(`ZAP API ${path}: ${res.status} ${await res.text()}`);
  return (await res.json()) as Record<string, unknown>;
};

async function waitForZap(proxy: string, exited: Promise<number>) {
  const until = Date.now() + 180_000;
  while (Date.now() < until) {
    try {
      // oxlint-disable-next-line no-await-in-loop -- polls until ZAP has started
      return String((await zapApi(proxy, "core/view/version/"))["version"]);
    } catch {
      // oxlint-disable-next-line no-await-in-loop -- same
      const code = await Promise.race([exited, Bun.sleep(2000).then(() => undefined)]);
      if (code !== undefined) throw new Error(`the ZAP container exited with ${code}`);
    }
  }
  throw new Error("ZAP didn't start within 3 minutes");
}

/** Visits `paths` in `context`; each must answer `status` (the fixtures 200), through ZAP. */
async function visit(context: BrowserContext, base: string, paths: [string, number][]) {
  const page = await context.newPage();
  for (const [path, status] of paths) {
    // oxlint-disable-next-line no-await-in-loop -- one page at a time
    const res = await page.goto(`${base}${path}`, { waitUntil: "networkidle", timeout: 120_000 });
    if (res?.status() !== status)
      throw new Error(`${path} answered ${res?.status()} through ZAP, not ${status}`);
  }
  await page.close();
}

if (import.meta.main) {
  const started = Date.now();
  const out = resolve(arg("out") ?? join(ROOT, ".verify", "zap"));
  const port = Number(arg("port") ?? 6811);
  const minutes = Number(arg("minutes") ?? 40);
  const quick = process.argv.includes("--quick");
  const data = join(out, "data");
  const demoDir = join(out, "demo");
  const wrk = join(out, "wrk");
  const proxy = `http://127.0.0.1:${port + 2}`;
  await rm(data, { recursive: true, force: true });
  await rm(demoDir, { recursive: true, force: true });
  await rm(wrk, { recursive: true, force: true });
  await mkdir(data, { recursive: true });
  await mkdir(wrk, { recursive: true });
  let code = 1;
  try {
    const iso = await prepareIsolatedNodeDemo(demoDir);
    if ((await buildNodeDemo(data, iso)) !== 0) throw new Error("the node demo build failed");
    const dev = await startNodeDemo("dev", port, data, join(out, "dev.log"), ROOT, iso);
    const browser = await chromium.launch({ executablePath: CHROMIUM });
    let storageState: Awaited<ReturnType<BrowserContext["storageState"]>>;
    try {
      const context = await browser.newContext();
      await signInAndSetUp(await context.newPage(), dev.base);
      for (const f of FIXTURES)
        // oxlint-disable-next-line no-await-in-loop -- one page at a time
        await publishPage(context, dev.base, f.slug, f.title, f.layout());
      // The session lives in the database, so it holds on the production server too.
      storageState = await context.storageState();
    } finally {
      await browser.close();
      await dev.stop();
    }
    const prod = await startNodeDemo("prod", port + 1, data, join(out, "prod.log"), ROOT, iso);
    const name = `emvb-zap-${port}`;
    const zap = Bun.spawn(containerCommand({ name, demoPort: port + 1, zapPort: port + 2, wrk }), {
      stdout: Bun.file(join(out, "zap-container.log")),
      stderr: "inherit",
    });
    try {
      const version = await waitForZap(proxy, zap.exited);
      const base = prod.base;
      const viaZap = await chromium.launch({
        executablePath: CHROMIUM,
        // Chromium skips the proxy for loopback addresses unless told otherwise.
        proxy: { server: proxy, bypass: "<-loopback>" },
      });
      try {
        const anonymous = await viaZap.newContext();
        await visit(anonymous, base, [
          ["/", 200],
          ...FIXTURES.map((f): [string, number] => [`/${f.slug}`, 200]),
          ["/search?q=section", 200],
          ["/no-such-page", 404],
        ]);
        await anonymous.close();
        if (!quick) {
          const admin = await viaZap.newContext({ storageState });
          await visit(admin, base, [["/_emdash/admin/plugins/emvb/pages", 200]]);
          const page = await admin.newPage();
          const list = await (
            await admin.request.get(`${base}/_emdash/api/content/emvb_pages?limit=10`)
          ).json();
          const id = (list as { data: { items: { id: string }[] } }).data.items[0]?.id;
          await page.goto(`${base}/_emdash/admin/plugins/emvb/editor?entry=${id}`);
          await page.locator(".emvb-topbar-title").waitFor({ timeout: 60_000 });
          await page.close();
          // The API scan's inventory: every EmVB route once, signed in, with the CSRF header and
          // a body its input schema accepts (so the active scan has fields to attack).
          const api = await apiRequest.newContext({
            baseURL: base,
            storageState,
            proxy: { server: proxy },
            extraHTTPHeaders: { "X-EmDash-Request": "1" },
          });
          for (const [route, body] of await routeInventory(id ?? "")) {
            const url = `/_emdash/api/plugins/emvb/${route}`;
            // oxlint-disable-next-line no-await-in-loop -- one request at a time
            await (body === undefined ? api.get(url) : api.post(url, { data: body }));
          }
          await api.dispose();
          await admin.close();
        }
      } finally {
        await viaZap.close();
      }
      const recorded = (await zapApi(proxy, "core/view/urls/"))["urls"] as string[];
      for (const f of FIXTURES)
        if (!recorded.includes(`${base}/${f.slug}`))
          throw new Error(`ZAP never saw /${f.slug}: the proxy isn't in the path`);
      await writeFile(join(wrk, "plan.yaml"), JSON.stringify(plan({ base, quick, minutes })));
      const { planId } = (await zapApi(
        proxy,
        "automation/action/runPlan/?filePath=/zap/wrk/plan.yaml",
      )) as {
        planId: string;
      };
      const until = Date.now() + (minutes + 20) * 60_000;
      let progress: Record<string, unknown> = {};
      while (!progress["finished"]) {
        if (Date.now() > until) throw new Error("the ZAP plan ran past its time box");
        // oxlint-disable-next-line no-await-in-loop -- polls the plan
        await Bun.sleep(5000);
        // oxlint-disable-next-line no-await-in-loop -- same
        const gone = await Promise.race([zap.exited, Bun.sleep(0).then(() => undefined)]);
        if (gone !== undefined)
          throw new Error(`the ZAP container exited with ${gone} mid-plan (out of memory?)`);
        // oxlint-disable-next-line no-await-in-loop -- same
        progress = await zapApi(proxy, `automation/view/planProgress/?planId=${planId}`);
      }
      await writeFile(join(wrk, "plan-progress.json"), JSON.stringify(progress, null, 2));
      const errors = progress["error"] as string[];
      if (errors.length > 0) throw new Error(`the ZAP plan failed: ${errors.join("; ")}`);
      const report = JSON.parse(await readFile(join(wrk, "zap-report.json"), "utf8")) as Report;
      const result = triage(report, triageFile.accepted, base);
      const meta = {
        mode: quick ? "quick (baseline only)" : `full (active scan up to ${minutes} min)`,
        zap: `${version} (${IMAGE.split("@")[1]})`,
        urls: String(((await zapApi(proxy, "core/view/urls/"))["urls"] as string[]).length),
        minutes: ((Date.now() - started) / 60_000).toFixed(1),
      };
      await writeFile(join(out, "zap-summary.json"), JSON.stringify({ meta, ...result }, null, 2));
      await writeFile(join(out, "zap-summary.md"), summaryMarkdown(result, meta));
      for (const f of result.failing)
        process.stdout.write(
          `FAIL ${f.pluginId} ${f.risk}: ${f.alert} at ${f.instances.map((i) => `${i.method} ${i.uri}`).join(", ")}\n`,
        );
      code = result.failing.length > 0 ? 1 : 0;
    } finally {
      await run(["podman", "stop", "--time", "10", name], ROOT);
      await zap.exited;
      await prod.stop();
    }
  } finally {
    await rm(data, { recursive: true, force: true });
    await rm(demoDir, { recursive: true, force: true });
  }
  process.stdout.write(
    `zap: ${code === 0 ? "no alert outside the triage rules" : "alerts outside the triage rules, or the scan failed"}; ${((Date.now() - started) / 60_000).toFixed(1)} min; summary in ${join(out, "zap-summary.md")}\n`,
  );
  process.exit(code);
}
