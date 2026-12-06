/**
 * W-1179: stress, soak and memory, on a node demo of the job's own (port --port, data in <out>).
 *
 *   bun scripts/quality/soak.ts [--only editor,large,collection,mcp,save,io] [--minutes 60]
 *       [--out <dir>] [--port 7411] [--cycles 20] [--edits 1000] [--posts 10000]
 *
 *   editor      the editor mounted and unmounted `--cycles` times in one document (the admin's own
 *               router, as a user leaving and coming back), then `--edits` edits: after garbage
 *               collection, JS event listeners, DOM nodes and heap per cycle (Chrome's CDP
 *               Performance metrics), detached DOM nodes (CDP heap snapshots), edit latency
 *   large       ten of the largest page bench-large builds (66 sections, 1,915 elements): save,
 *               publish, visit and open in the editor; one section past the limits must be refused
 *               with a 4xx, never a 5xx
 *   collection  the big blog fixture (scripts/quality/sites.ts, `--posts` posts): seeding rate,
 *               its home page Loop and its archive's first, middle and last pages
 *   mcp         open-loop MCP load (requests sent on a fixed schedule, whatever the answers):
 *               a supported rate under the per-token limit (no errors, latency percentiles) and an
 *               overload far over it, which the rate limit must refuse (RATE_LIMITED) with no 5xx
 *               and no more accepted than the limit allows per window
 *   save        save and publish a large page in a loop (time-boxed), server RSS sampled; then the
 *               page's long revision history: the Timeline's list and the editor's open time
 *   io          EmVB data export and re-import (nothing may change) and the Elementor importer's
 *               page saved and deleted, in a loop (time-boxed), server RSS sampled
 *
 * `--minutes` boxes the whole run: the fixed parts first, then `save` and `io` share what is left.
 * The weekly job runs about an hour; a release may ask for 1 to 24 hours (`--minutes 1440`).
 * Budgets: scripts/quality/budgets.json `soak`. Writes <out>/soak.json; exits 1 if any measure is
 * over budget. Supported workloads have budgets; overload has invariants (refused, not crashed).
 */
import { chromium, type BrowserContext, type CDPSession, type Page } from "@playwright/test";
import { readdirSync, readFileSync } from "node:fs";
import { mkdir, rm, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { importElementor } from "../../packages/emvb/src/core/import/elementor/index.ts";
import { emptyDesign, renderPage, snapshotSection } from "../../packages/emvb/src/core/index.ts";
import { countNodes, largeLayout } from "../bench-large.ts";
import { cpuMedianMs } from "./bench.ts";
import budgets from "./budgets.json";
import { CHROMIUM, prepareIsolatedNodeDemo, signInAndSetUp, startNodeDemo } from "./demo.ts";
import { call, loadSite, seedSite } from "./sites.ts";

const ROOT = join(import.meta.dir, "../..");
const PARTS = ["editor", "large", "collection", "mcp", "save", "io"] as const;
export type Part = (typeof PARTS)[number];
const B = budgets.soak;

export type Measure = {
  part: Part;
  name: string;
  value: number;
  budget: number;
  unit: string;
  /** A floor (throughput), not a ceiling. */
  min?: boolean;
};
export const overBudget = (m: Measure) => !(m.min ? m.value >= m.budget : m.value <= m.budget);

const latencies = (list: readonly Answer[]) => list.map((a) => a.ms);

/** The measures of one part, rounded to three decimals; `min` makes the budget a floor. */
const measure =
  (part: Part) =>
  (name: string, value: number, budget: number, unit: string, min = false): Measure => ({
    part,
    name,
    value: Number(value.toFixed(3)),
    budget,
    unit,
    ...(min ? { min } : {}),
  });

// ---------------------------------------------------------------------------------------------
// Statistics (unit-tested in soak.test.ts)

/** The p-th percentile (0–100) by nearest rank; NaN for no values. */
export function percentile(values: readonly number[], p: number): number {
  if (values.length === 0) return Number.NaN;
  const sorted = values.toSorted((a, b) => a - b);
  return sorted[
    Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1))
  ] as number;
}

/** The least-squares slope of y over x; 0 for fewer than two distinct x. */
export function slope(xs: readonly number[], ys: readonly number[]): number {
  const n = Math.min(xs.length, ys.length);
  if (n < 2) return 0;
  const mx = xs.slice(0, n).reduce((a, b) => a + b, 0) / n;
  const my = ys.slice(0, n).reduce((a, b) => a + b, 0) / n;
  let num = 0;
  let den = 0;
  for (let i = 0; i < n; i++) {
    num += ((xs[i] as number) - mx) * ((ys[i] as number) - my);
    den += ((xs[i] as number) - mx) ** 2;
  }
  return den === 0 ? 0 : num / den;
}

/**
 * Detached DOM nodes in a V8 heap snapshot: nodes whose `detachedness` is 2 (Chrome 92+), or,
 * from older snapshots, whose name starts with "Detached ".
 */
export function detachedNodes(snapshot: {
  snapshot: { meta: { node_fields: string[] } };
  nodes: number[];
  strings: string[];
}): number {
  const fields = snapshot.snapshot.meta.node_fields;
  const width = fields.length;
  const detached = fields.indexOf("detachedness");
  const name = fields.indexOf("name");
  let count = 0;
  for (let i = 0; i < snapshot.nodes.length; i += width) {
    if (
      detached !== -1
        ? snapshot.nodes[i + detached] === 2
        : (snapshot.strings[snapshot.nodes[i + name] as number] ?? "").startsWith("Detached ")
    )
      count++;
  }
  return count;
}

export type Answer = {
  sentAt: number;
  ms: number;
  status: number;
  limited: boolean;
  error?: string;
  /** The start of a failed answer's body. */
  body?: string;
};

/**
 * What an overload run must show: no server errors or dropped connections, and no more calls
 * accepted than the limit allows in the fixed windows the run touched (every other call refused
 * as RATE_LIMITED). Returns the problems; none is a pass.
 */
export function overloadProblems(
  answers: readonly Answer[],
  limit: number,
  windowMs: number,
): string[] {
  const problems: string[] = [];
  const failed = answers.filter((a) => a.error || a.status >= 500);
  if (failed.length > 0)
    problems.push(`${failed.length} calls failed (${failed[0]?.error ?? failed[0]?.status})`);
  const windows = new Set(answers.map((a) => Math.floor(a.sentAt / windowMs))).size;
  const accepted = answers.filter((a) => !a.limited && !a.error && a.status < 400).length;
  if (accepted > limit * windows)
    problems.push(
      `accepted beyond the rate limit: ${accepted} calls in ${windows} windows of ${limit}`,
    );
  if (answers.length > limit * windows && !answers.some((a) => a.limited))
    problems.push("nothing was refused as RATE_LIMITED");
  return problems;
}

// ---------------------------------------------------------------------------------------------
// The demo server

/** The resident memory of a process group (the demo server and its children), in MB (Linux /proc). */
function serverRssMB(group: number): number {
  let kb = 0;
  for (const pid of readdirSync("/proc").filter((name) => /^\d+$/.test(name))) {
    try {
      const stat = readFileSync(`/proc/${pid}/stat`, "utf8");
      // The fields after the command name: state, ppid, pgrp, ...
      if (Number(stat.slice(stat.lastIndexOf(")") + 2).split(" ")[2]) !== group) continue;
      kb += Number(/VmRSS:\s+(\d+)/.exec(readFileSync(`/proc/${pid}/status`, "utf8"))?.[1] ?? 0);
    } catch {
      // The process ended meanwhile.
    }
  }
  return kb === 0 ? Number.NaN : kb / 1024;
}

type Ctx = { base: string; group: number; context: BrowserContext; page: Page };

const timed = async <T>(work: () => Promise<T>): Promise<[T, number]> => {
  const start = performance.now();
  const result = await work();
  return [result, performance.now() - start];
};

const pageUrl = (base: string, id: string) => `${base}/_emdash/api/content/emvb_pages/${id}`;

async function createPage(ctx: Ctx, slug: string, layout: unknown, publish: boolean) {
  const created = await call<{ item: { id: string }; _rev: string }>(
    ctx.context.request,
    `${ctx.base}/_emdash/api/content/emvb_pages`,
    "POST",
    {
      data: { title: slug, layout },
      slug,
    },
  );
  if (publish)
    await call(ctx.context.request, `${pageUrl(ctx.base, created.item.id)}/publish`, "POST", {
      _rev: created["_rev"],
    });
  return created;
}

// ---------------------------------------------------------------------------------------------
// Parts

async function editorPart(ctx: Ctx, cycles: number, edits: number): Promise<Measure[]> {
  const { page, base } = ctx;
  const { item } = await createPage(ctx, `soak-editor-${Date.now()}`, largeLayout(7), false);
  const editorPath = `/_emdash/admin/plugins/emvb/editor?entry=${item.id}`;
  const canvas = page.frameLocator("iframe[data-emvb-canvas]");
  const ready = async () => {
    await page.locator("[data-emvb-editor] .emvb-topbar-title").waitFor({ timeout: 120_000 });
    await canvas
      .getByRole("heading", { name: "Section 7", exact: true })
      .waitFor({ timeout: 120_000 });
  };
  // The admin's router, as its own links do: a route change in the same document.
  const go = (path: string) =>
    page.evaluate((to) => {
      history.pushState({}, "", to);
      dispatchEvent(new PopStateEvent("popstate", { state: {} }));
    }, path);
  await page.goto(`${base}${editorPath}`);
  await ready();
  const cdp: CDPSession = await ctx.context.newCDPSession(page);
  await cdp.send("Performance.enable");
  const metrics = async () => {
    await cdp.send("HeapProfiler.collectGarbage");
    await cdp.send("HeapProfiler.collectGarbage");
    const m = Object.fromEntries(
      (await cdp.send("Performance.getMetrics")).metrics.map((x) => [x.name, x.value]),
    );
    return {
      listeners: m["JSEventListeners"] ?? Number.NaN,
      nodes: m["Nodes"] ?? Number.NaN,
      heapMB: (m["JSHeapUsedSize"] ?? Number.NaN) / 2 ** 20,
    };
  };
  const snapshotDetached = async () => {
    await cdp.send("HeapProfiler.collectGarbage");
    const chunks: string[] = [];
    const onChunk = (e: { chunk: string }) => chunks.push(e.chunk);
    cdp.on("HeapProfiler.addHeapSnapshotChunk", onChunk);
    await cdp.send("HeapProfiler.takeHeapSnapshot", { reportProgress: false });
    cdp.off("HeapProfiler.addHeapSnapshotChunk", onChunk);
    return detachedNodes(JSON.parse(chunks.join("")));
  };
  const cycle = async () => {
    await go("/_emdash/admin/plugins/emvb/pages");
    await page.locator("[data-emvb-editor]").waitFor({ state: "detached", timeout: 60_000 });
    await go(editorPath);
    await ready();
  };
  // Two cycles first: lazy chunks and caches load once.
  for (let i = 0; i < 2; i++) await cycle();
  const first = await metrics();
  const detachedBefore = await snapshotDetached();
  const samples = [first];
  const cycleMs: number[] = [];
  for (let i = 0; i < cycles; i++) {
    const [, ms] = await timed(cycle);
    cycleMs.push(ms);
    samples.push(await metrics());
  }
  const last = samples.at(-1) ?? first;
  const detachedAfter = await snapshotDetached();
  const xs = samples.map((_, i) => i);

  // Edits: the selected heading's Text field, each one waited for on the canvas.
  await canvas.getByRole("heading", { name: "Section 1", exact: true }).click();
  const field = page.locator("[data-emvb-editor]").getByLabel("Text", { exact: true });
  await field.waitFor();
  const beforeEdits = await metrics();
  const editMs: number[] = [];
  for (let i = 1; i <= edits; i++) {
    const text = `Section 1 edit ${i}`;
    const [, ms] = await timed(async () => {
      await field.fill(text);
      await page.waitForFunction(
        (want) => {
          const doc = document.querySelector<HTMLIFrameElement>(
            "iframe[data-emvb-canvas]",
          )?.contentDocument;
          return [...(doc?.querySelectorAll("h2") ?? [])].some((h) => h.textContent === want);
        },
        text,
        { polling: "raf" },
      );
    });
    editMs.push(ms);
  }
  const afterEdits = await metrics();
  const detachedEdits = await snapshotDetached();
  await cdp.detach();
  const e = B.editor;
  const m = measure("editor");
  return [
    m(
      `mount/unmount x${cycles}: JS event listeners per cycle`,
      (last.listeners - first.listeners) / cycles,
      e.listenersPerCycle,
      "listeners",
    ),
    m(
      `mount/unmount x${cycles}: DOM nodes per cycle`,
      (last.nodes - first.nodes) / cycles,
      e.nodesPerCycle,
      "nodes",
    ),
    m(
      `mount/unmount x${cycles}: heap slope`,
      slope(
        xs,
        samples.map((s) => s.heapMB),
      ),
      e.heapMBPerCycle,
      "MB/cycle",
    ),
    m(
      `mount/unmount x${cycles}: detached DOM nodes added`,
      detachedAfter - detachedBefore,
      e.detachedNodes,
      "nodes",
    ),
    m(`mount/unmount: p95 cycle`, percentile(cycleMs, 95), e.cycleP95Ms, "ms"),
    m(`${edits} edits: p95 edit to canvas`, percentile(editMs, 95), e.editP95Ms, "ms"),
    m(`${edits} edits: heap growth`, afterEdits.heapMB - beforeEdits.heapMB, e.editHeapMB, "MB"),
    m(
      `${edits} edits: JS event listeners added`,
      afterEdits.listeners - beforeEdits.listeners,
      e.editListeners,
      "listeners",
    ),
    m(
      `${edits} edits: detached DOM nodes added`,
      detachedEdits - detachedAfter,
      e.detachedNodes,
      "nodes",
    ),
  ];
}

async function largePart(ctx: Ctx): Promise<Measure[]> {
  const L = B.large;
  const layout = largeLayout(budgets.large.sections);
  const design = { schemaVersion: 17 as const, variables: { colors: [] } };
  const saveMs: number[] = [];
  const visitMs: number[] = [];
  const ids: string[] = [];
  const stamp = Date.now();
  for (let i = 0; i < L.pages; i++) {
    const [created, ms] = await timed(() =>
      createPage(ctx, `soak-large-${stamp}-${i}`, layout, true),
    );
    saveMs.push(ms);
    ids.push(created.item.id);
  }
  for (let i = 0; i < L.pages; i++) {
    const [response, ms] = await timed(() => fetch(`${ctx.base}/soak-large-${stamp}-${i}`));
    await response.text();
    if (response.status !== 200) throw new Error(`large page ${i}: ${response.status}`);
    visitMs.push(ms);
  }
  const canvas = ctx.page.frameLocator("iframe[data-emvb-canvas]");
  const [, openMs] = await timed(async () => {
    await ctx.page.goto(`${ctx.base}/_emdash/admin/plugins/emvb/editor?entry=${ids.at(-1)}`);
    await canvas
      .getByRole("heading", { name: `Section ${budgets.large.sections}`, exact: true })
      .waitFor({ timeout: 120_000 });
  });
  // Past the limits (2,000 elements): refused with a clear 4xx, nothing stored.
  const over = largeLayout(L.overSections);
  const refused = await ctx.context.request.post(`${ctx.base}/_emdash/api/content/emvb_pages`, {
    headers: { "X-EmDash-Request": "1", "content-type": "application/json" },
    data: JSON.stringify({ data: { title: "too big", layout: over }, slug: `soak-over-${stamp}` }),
  });
  const m = measure("large");
  return [
    m(
      `${L.pages} pages of ${countNodes(layout)} elements: renderPage CPU median`,
      cpuMedianMs(() => renderPage(layout, design), 2, 9),
      L.renderCpuMs,
      "ms",
    ),
    m(`${L.pages} pages: p95 create and publish`, percentile(saveMs, 95), L.saveP95Ms, "ms"),
    m(`${L.pages} pages: p95 public visit`, percentile(visitMs, 95), L.visitP95Ms, "ms"),
    m("largest page: editor open", openMs, L.openMs, "ms"),
    {
      ...m(
        `${countNodes(over)} elements (over the limit): refused with a 4xx (status ${refused.status()})`,
        refused.status() >= 400 && refused.status() < 500 ? 1 : 0,
        1,
        "yes",
      ),
      min: true,
    },
  ];
}

async function collectionPart(ctx: Ctx, posts: number): Promise<Measure[]> {
  const C = B.collection;
  const rssBefore = serverRssMB(ctx.group);
  const seeded = await seedSite(ctx.context.request, ctx.base, loadSite("blog"), {
    prefix: `soak${Date.now().toString(36)}-`,
    posts,
  });
  const perPage = 20;
  const last = Math.ceil(posts / perPage);
  const median = async (path: string) => {
    const times: number[] = [];
    for (let i = 0; i < 5; i++) {
      const [response, ms] = await timed(() => fetch(`${ctx.base}${path}`));
      await response.text();
      if (response.status !== 200) throw new Error(`${path}: ${response.status}`);
      times.push(ms);
    }
    return percentile(times, 50);
  };
  const archive = `/category/${seeded.category}`;
  const m = measure("collection");
  return [
    m(
      `${posts} posts: seeding rate (create + publish)`,
      posts / (seeded.postSeconds ?? Number.NaN),
      C.seedPostsPerSecond,
      "posts/s",
      true,
    ),
    m(
      `${posts} posts: home page Loop, median`,
      await median(seeded.pages[0]?.path ?? "/"),
      C.loopMs,
      "ms",
    ),
    m(`${posts} posts: archive page 1, median`, await median(archive), C.archiveMs, "ms"),
    m(
      `${posts} posts: archive page ${Math.ceil(last / 2)}, median`,
      await median(`${archive}/page/${Math.ceil(last / 2)}`),
      C.archiveMs,
      "ms",
    ),
    m(
      `${posts} posts: archive page ${last} (last), median`,
      await median(`${archive}/page/${last}`),
      C.archiveMs,
      "ms",
    ),
    m(`${posts} posts: server RSS growth`, serverRssMB(ctx.group) - rssBefore, C.rssGrowthMB, "MB"),
  ];
}

/** One MCP tool call over plain HTTP (EmDash's stateless streamable endpoint). */
async function mcpCall(base: string, token: string, sentAt: number): Promise<Answer> {
  const wall = Date.now();
  try {
    const response = await fetch(`${base}/_emdash/api/mcp`, {
      method: "POST",
      headers: {
        authorization: `Bearer ${token}`,
        "content-type": "application/json",
        accept: "application/json, text/event-stream",
      },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 1,
        method: "tools/call",
        params: { name: "emvb__list_pages", arguments: { limit: 5 } },
      }),
      signal: AbortSignal.timeout(60_000),
    });
    const text = await response.text();
    return {
      sentAt: wall,
      ms: performance.now() - sentAt,
      status: response.status,
      limited: text.includes("RATE_LIMITED"),
      ...(response.status >= 500 ? { body: text.slice(0, 200) } : {}),
    };
  } catch (error) {
    return {
      sentAt: wall,
      ms: performance.now() - sentAt,
      status: 0,
      limited: false,
      error: String(error),
    };
  }
}

/** Sends at `rate` calls a second for `seconds`, on schedule: latency counts from the planned send. */
async function openLoop(
  base: string,
  token: string,
  rate: number,
  seconds: number,
): Promise<Answer[]> {
  const count = Math.round(rate * seconds);
  const start = performance.now();
  const pending: Promise<Answer>[] = [];
  for (let i = 0; i < count; i++) {
    const at = start + (i * 1000) / rate;
    const wait = at - performance.now();
    if (wait > 0) await Bun.sleep(wait);
    pending.push(mcpCall(base, token, at));
  }
  return Promise.all(pending);
}

/**
 * Starts the next run of `seconds` inside one fixed rate-limit window, waiting for the next one
 * when this one hasn't enough left, so how many calls the limit lets through is exact.
 */
async function inOneWindow(seconds: number, windowMs = 60_000) {
  const left = windowMs - (Date.now() % windowMs);
  if (left < seconds * 1000 + 2000) await Bun.sleep(left + 500);
}

async function mcpPart(ctx: Ctx): Promise<Measure[]> {
  const M = B.mcp;
  const req = ctx.context.request;
  await call(req, `${ctx.base}/_emdash/api/admin/plugins/emvb/mcp`, "PUT", { enabled: true });
  const agents = await call<{ revision: string | null }>(
    req,
    `${ctx.base}/_emdash/api/plugins/emvb/agents`,
  );
  await call(req, `${ctx.base}/_emdash/api/plugins/emvb/agents/save`, "POST", {
    settings: { mcpEnabled: true, publishPages: false, publishStyles: false },
    revision: agents.revision,
  });
  const token = async (name: string) =>
    (
      await call<{ token: string }>(req, `${ctx.base}/_emdash/api/admin/api-tokens`, "POST", {
        name,
        scopes: ["mcp:tools:emvb"],
      })
    ).token;
  // The limit is per token: each load gets its own. Ten calls first warm the server up.
  const supportedToken = await token("soak supported");
  for (let i = 0; i < 10; i++) await mcpCall(ctx.base, supportedToken, performance.now());
  const supported = await openLoop(ctx.base, supportedToken, M.supportedRate, M.supportedSeconds);
  // Over the token's limit inside one window: the limit, not the server, has to say no.
  const overToken = await token("soak overload");
  await inOneWindow(M.overloadSeconds);
  const overload = await openLoop(ctx.base, overToken, M.overloadRate, M.overloadSeconds);
  // Past what the server can serve (a burst under the limit): slower, never broken, and back
  // to normal right after.
  const saturation = await openLoop(
    ctx.base,
    await token("soak saturation"),
    M.saturationRate,
    M.saturationSeconds,
  );
  const [after] = await openLoop(ctx.base, await token("soak after"), 1, 1);
  const health = await fetch(`${ctx.base}/_emdash/api/plugins/emvb/health`);
  const ok = supported.filter((a) => !a.error && a.status < 400 && !a.limited);
  const problems = overloadProblems(overload, M.readLimit, 60_000);
  for (const p of problems) process.stdout.write(`overload: ${p}\n`);
  const broken = saturation.filter((a) => a.error || a.status >= 500);
  const kinds = new Map<string, number>();
  for (const a of [...broken, ...overload.filter((x) => x.error || x.status >= 500)]) {
    const kind = a.error ?? `HTTP ${a.status} ${a.body ?? ""}`.slice(0, 200);
    kinds.set(kind, (kinds.get(kind) ?? 0) + 1);
  }
  for (const [kind, count] of kinds) process.stdout.write(`mcp failure x${count}: ${kind}\n`);
  const accepted = overload.filter((a) => !a.limited && !a.error && a.status < 400);
  const m = measure("mcp");
  return [
    m(
      `supported ${M.supportedRate}/s for ${M.supportedSeconds} s: calls that failed or were refused`,
      supported.length - ok.length,
      0,
      "calls",
    ),
    m(`supported ${M.supportedRate}/s: p50`, percentile(latencies(supported), 50), M.p50Ms, "ms"),
    m(`supported ${M.supportedRate}/s: p95`, percentile(latencies(supported), 95), M.p95Ms, "ms"),
    m(`supported ${M.supportedRate}/s: p99`, percentile(latencies(supported), 99), M.p99Ms, "ms"),
    m(
      `overload ${M.overloadRate}/s for ${M.overloadSeconds} s in one window (${overload.length} calls, ${accepted.length} accepted): problems`,
      problems.length,
      0,
      "problems",
    ),
    m(
      `overload ${M.overloadRate}/s: p99`,
      percentile(latencies(overload), 99),
      M.overloadP99Ms,
      "ms",
    ),
    m(
      `saturation ${M.saturationRate}/s for ${M.saturationSeconds} s: failed calls (5xx, dropped)`,
      broken.length,
      0,
      "calls",
    ),
    m(
      `saturation ${M.saturationRate}/s: p99 (informational ceiling)`,
      percentile(latencies(saturation), 99),
      M.saturationP99Ms,
      "ms",
    ),
    m(
      "right after: one call",
      after?.error ? Number.NaN : (after?.ms ?? Number.NaN),
      M.p99Ms,
      "ms",
    ),
    m("right after: health answers 200", health.status === 200 ? 1 : 0, 1, "yes", true),
  ];
}

async function savePart(ctx: Ctx, until: number): Promise<Measure[]> {
  const S = B.save;
  const req = ctx.context.request;
  const layout = largeLayout(33);
  const { item } = await createPage(ctx, `soak-save-${Date.now()}`, layout, true);
  // Publishing made a new revision.
  let rev = (await call<{ _rev: string }>(req, pageUrl(ctx.base, item.id)))["_rev"];
  const saveMs: number[] = [];
  const publishMs: number[] = [];
  const rss: { at: number; mb: number }[] = [];
  let errors = 0;
  let n = 0;
  while (n < S.minIterations || Date.now() < until) {
    n++;
    const section = layout.root.children?.[0] as { children?: { props: { text?: string } }[] };
    const heading = section.children?.[0];
    if (heading) heading.props.text = `Section 1 save ${n}`;
    try {
      const [saved, ms] = await timed(() =>
        call<{ _rev: string }>(req, pageUrl(ctx.base, item.id), "PUT", {
          data: { layout },
          _rev: rev,
        }),
      );
      rev = saved["_rev"];
      saveMs.push(ms);
      if (n % 10 === 0) {
        const [published, pms] = await timed(() =>
          call<{ _rev?: string; item: unknown }>(
            req,
            `${pageUrl(ctx.base, item.id)}/publish`,
            "POST",
            { _rev: rev },
          ),
        );
        publishMs.push(pms);
        // Publishing makes a new revision: read the page's current one.
        rev =
          published["_rev"] ??
          (await call<{ _rev: string }>(req, pageUrl(ctx.base, item.id)))["_rev"];
      }
    } catch (error) {
      errors++;
      process.stdout.write(`save ${n}: ${String(error).slice(0, 300)}\n`);
      rev = (await call<{ _rev: string }>(req, pageUrl(ctx.base, item.id)))["_rev"];
    }
    if (n % 25 === 0) rss.push({ at: n, mb: serverRssMB(ctx.group) });
  }
  // The page's history: what the editor's Timeline asks for, and the editor opening it.
  const [history, listMs] = await timed(async () => {
    const response = await req.get(`${pageUrl(ctx.base, item.id)}/revisions?limit=50`, {
      headers: { "X-EmDash-Request": "1" },
    });
    return { status: response.status(), bytes: (await response.body()).length };
  });
  const canvas = ctx.page.frameLocator("iframe[data-emvb-canvas]");
  const [, openMs] = await timed(async () => {
    await ctx.page.goto(`${ctx.base}/_emdash/admin/plugins/emvb/editor?entry=${item.id}`);
    await canvas
      .getByRole("heading", { name: "Section 33", exact: true })
      .waitFor({ timeout: 120_000 });
  });
  const half = rss.slice(Math.floor(rss.length / 2));
  const m = measure("save");
  return [
    m(`${n} saves of a ${countNodes(layout)}-element page: errors`, errors, 0, "errors"),
    m(`${n} saves: p95 save`, percentile(saveMs, 95), S.saveP95Ms, "ms"),
    m(
      `${publishMs.length} publishes: p95 publish`,
      percentile(publishMs, 95),
      S.publishP95Ms,
      "ms",
    ),
    m(
      `${n} saves: server RSS slope over the second half`,
      slope(
        half.map((r) => r.at),
        half.map((r) => r.mb),
      ) * 1000,
      S.rssMBPer1000,
      "MB/1000 saves",
    ),
    m(
      `${n} revisions: Timeline list (limit 50, ${(history.bytes / 2 ** 20).toFixed(1)} MB, status ${history.status})`,
      listMs,
      S.revisionsListMs,
      "ms",
    ),
    m(`${n} revisions: editor open`, openMs, S.revisionsOpenMs, "ms"),
  ];
}

async function ioPart(ctx: Ctx, until: number): Promise<Measure[]> {
  const I = B.io;
  const req = ctx.context.request;
  const plugin = `${ctx.base}/_emdash/api/plugins/emvb`;
  const stores = ["design", "icons", "fonts", "emvb_saved_sections"] as const;
  const elementor = JSON.parse(
    readFileSync(join(ROOT, "packages/emvb/test/fixtures/elementor/container-page.json"), "utf8"),
  );
  // Rows for the export to carry: icons, saved sections and a font (Site styles as setup left them).
  for (let i = 0; i < 5; i++) {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><rect x="2" y="2" width="${i + 3}" height="7"/></svg>`;
    await call(req, `${plugin}/icons/upload`, "POST", { name: `soak-${i}.svg`, svg });
    const layout = largeLayout(2);
    const snap = snapshotSection(
      layout,
      layout.root.children?.[0]?.id ?? "",
      emptyDesign(),
      `Soak section ${i}`,
      new Date().toISOString(),
    );
    if (!snap.ok) throw new Error(snap.reason);
    await call(req, `${plugin}/saved-sections/save`, "POST", { record: snap.record });
  }
  const font = new Uint8Array(2048);
  new DataView(font.buffer).setUint32(0, 0x774f4632);
  new DataView(font.buffer).setUint32(4, 0x00010000);
  new DataView(font.buffer).setUint32(8, font.byteLength);
  await call(req, `${plugin}/fonts/upload`, "POST", {
    name: "soak.woff2",
    data: Buffer.from(font).toString("base64"),
  });
  const exportMs: number[] = [];
  const importMs: number[] = [];
  const pageMs: number[] = [];
  const rss: { at: number; mb: number }[] = [];
  let changed = 0;
  let errors = 0;
  let n = 0;
  while (n < I.minIterations || Date.now() < until) {
    n++;
    try {
      for (const store of stores) {
        const rows: { id: string; data: unknown }[] = [];
        let cursor: string | undefined;
        const [, ems] = await timed(async () => {
          do {
            const page = await call<{ rows: typeof rows; cursor?: string }>(
              req,
              `${plugin}/data/export`,
              "POST",
              { store, ...(cursor ? { cursor } : {}) },
            );
            rows.push(...page.rows);
            cursor = page.cursor;
          } while (cursor);
        });
        exportMs.push(ems);
        for (let i = 0; i < rows.length; i += 100) {
          const [result, ims] = await timed(() =>
            call<{ results: { status: string }[] }>(req, `${plugin}/data/import`, "POST", {
              store,
              rows: rows.slice(i, i + 100),
              write: true,
              replace: true,
            }),
          );
          importMs.push(ims);
          changed += result.results.filter((r) => r.status !== "same").length;
        }
      }
      const imported = importElementor(elementor);
      if (!imported.ok) throw new Error(imported.error);
      const [created, pms] = await timed(() =>
        createPage(ctx, `soak-io-${Date.now()}-${n}`, imported.layout, true),
      );
      pageMs.push(pms);
      await call(req, pageUrl(ctx.base, created.item.id), "DELETE");
    } catch (error) {
      errors++;
      process.stdout.write(`io ${n}: ${String(error).slice(0, 300)}\n`);
    }
    if (n % 10 === 0) rss.push({ at: n, mb: serverRssMB(ctx.group) });
  }
  const half = rss.slice(Math.floor(rss.length / 2));
  const m = measure("io");
  return [
    m(`${n} export/import rounds: errors`, errors, 0, "errors"),
    m(`${n} rounds: rows the re-import changed (must be none)`, changed, 0, "rows"),
    m(`${n} rounds: p95 export of a store`, percentile(exportMs, 95), I.exportP95Ms, "ms"),
    m(`${n} rounds: p95 import of 100 rows`, percentile(importMs, 95), I.importP95Ms, "ms"),
    m(`${n} Elementor imports: p95 save and publish`, percentile(pageMs, 95), I.pageP95Ms, "ms"),
    m(
      `${n} rounds: server RSS slope over the second half`,
      slope(
        half.map((r) => r.at),
        half.map((r) => r.mb),
      ) * 1000,
      I.rssMBPer1000,
      "MB/1000 rounds",
    ),
  ];
}

// ---------------------------------------------------------------------------------------------

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(`--${name}`);
  return i === -1 ? undefined : process.argv[i + 1];
}

if (import.meta.main) {
  const only = (arg("only") ?? PARTS.join(",")).split(",").filter(Boolean);
  const unknown = only.filter((p) => !(PARTS as readonly string[]).includes(p));
  if (unknown.length > 0) throw new Error(`unknown parts: ${unknown.join(", ")}`);
  const minutes = Number(arg("minutes") ?? 60);
  const out = resolve(arg("out") ?? join(ROOT, ".verify", "soak"));
  const port = Number(arg("port") ?? 7411);
  const started = Date.now();
  const deadline = started + minutes * 60_000;
  await mkdir(out, { recursive: true });
  const data = join(out, "demo");
  await rm(data, { recursive: true, force: true });
  const iso = await prepareIsolatedNodeDemo(join(data, "app"));
  const demo = await startNodeDemo("dev", port, join(data, "db"), join(out, "demo.log"), ROOT, iso);
  const browser = await chromium.launch({
    executablePath: CHROMIUM,
    args: ["--js-flags=--expose-gc"],
  });
  const results: Measure[] = [];
  try {
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const page = await context.newPage();
    await signInAndSetUp(page, demo.base);
    const ctx: Ctx = { base: demo.base, group: demo.group, context, page };
    const timeBoxed: string[] = only.filter((p) => p === "save" || p === "io");
    for (const part of only as Part[]) {
      const partStart = Date.now();
      const left = Math.max(0, deadline - Date.now());
      // The time-boxed loops share what the fixed parts leave.
      const share = timeBoxed.includes(part)
        ? left / Math.max(1, timeBoxed.length - timeBoxed.indexOf(part))
        : 0;
      const until = Date.now() + share;
      const got =
        part === "editor"
          ? await editorPart(
              ctx,
              Number(arg("cycles") ?? B.editor.cycles),
              Number(arg("edits") ?? B.editor.edits),
            )
          : part === "large"
            ? await largePart(ctx)
            : part === "collection"
              ? await collectionPart(ctx, Number(arg("posts") ?? B.collection.posts))
              : part === "mcp"
                ? await mcpPart(ctx)
                : part === "save"
                  ? await savePart(ctx, until)
                  : await ioPart(ctx, until);
      results.push(...got);
      for (const r of got)
        process.stdout.write(
          `${overBudget(r) ? "OVER" : "ok  "} ${r.part}: ${r.name}: ${r.value} ${r.unit} (budget ${r.min ? ">=" : "<="} ${r.budget})\n`,
        );
      process.stdout.write(
        `${part}: ${((Date.now() - partStart) / 1000).toFixed(0)} s, server RSS ${serverRssMB(demo.group).toFixed(0)} MB\n`,
      );
    }
    await context.close();
  } finally {
    await browser.close();
    await demo.stop();
    await rm(data, { recursive: true, force: true });
  }
  await writeFile(
    join(out, "soak.json"),
    `${JSON.stringify({ minutes, wallS: Math.round((Date.now() - started) / 1000), measures: results.map((r) => ({ ...r, ok: !overBudget(r) })) }, null, 2)}\n`,
  );
  const over = results.filter(overBudget);
  process.stdout.write(
    `soak: ${results.length} measures, ${over.length} over budget${over.length ? `: ${over.map((r) => `${r.part}: ${r.name}`).join("; ")}` : ""}\n`,
  );
  process.exit(over.length === 0 ? 0 : 1);
}
