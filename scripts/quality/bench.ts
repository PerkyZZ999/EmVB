/**
 * W-1180: the performance budgets of scripts/quality/budgets.json, measured in one job.
 *
 *   bun run bench [--only render,css,large,image-editor,editor] [--out <dir>] [--port 6611]
 *
 *   render        renderPage on the 300-node page (scripts/bench-render.ts), median of 200 runs:
 *                 wall time against N-002's 20 ms, and CPU time against a tighter regression budget
 *   css           the success page's and the 300-node page's CSS, gzipped (scripts/css-budget.ts)
 *   large         renderPage on the largest test page (scripts/bench-large.ts), CPU median of 21 runs,
 *                 and its CSS and HTML sizes
 *   image-editor  the lazy image-editor chunk and its worker, gzipped (scripts/image-editor-budget.ts)
 *   editor        the editor on a large page (scripts/bench-editor.ts), on a node demo of the job's
 *                 own (port --port, data in <out>/demo): open, duplicate, undo, device switches
 *
 * Timing budgets live here and not in the parallel `bun test`, where load alone failed one
 * (N-002, 2026-12-04). Writes `<out>/bench.json` (each measure, its budget, ok); exits 1 if any is
 * over budget.
 */
import { chromium } from "@playwright/test";
import { mkdir, rm, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { renderPage } from "../../packages/emvb/src/core/index.ts";
import { benchEditor } from "../bench-editor.ts";
import { largeLayout } from "../bench-large.ts";
import { benchLayout, benchRenderMedian } from "../bench-render.ts";
import { cssGzipBytes, densePageCss, successPageCss } from "../css-budget.ts";
import { imageEditorChunks, imageEditorWorker } from "../image-editor-budget.ts";
import budgets from "./budgets.json";
import { CHROMIUM, prepareIsolatedNodeDemo, signInAndSetUp, startNodeDemo } from "./demo.ts";

const ROOT = join(import.meta.dir, "../..");
export const PARTS = ["render", "css", "large", "image-editor", "editor"] as const;
export type Part = (typeof PARTS)[number];

/**
 * The median CPU time of `run` on this thread, in ms: other processes' load changes it far less
 * than wall time (under 2x oversubscription, measured 2.1 -> 2.9 ms for the 300-node page).
 */
export function cpuMedianMs(run: () => unknown, warmup: number, iterations: number): number {
  for (let i = 0; i < warmup; i++) run();
  const times: number[] = [];
  for (let i = 0; i < iterations; i++) {
    const start = process.threadCpuUsage();
    run();
    const used = process.threadCpuUsage(start);
    times.push((used.user + used.system) / 1000);
  }
  return times.toSorted((a, b) => a - b)[Math.floor(iterations / 2)] ?? Number.NaN;
}

export type Measure = { part: Part; name: string; value: number; budget: number; unit: string };
export const overBudget = (m: Measure) => !(m.value <= m.budget);

async function measure(part: Part, out: string, port: number): Promise<Measure[]> {
  const m = (name: string, value: number, budget: number, unit: string): Measure => ({
    part,
    name,
    value: Number(value.toFixed(3)),
    budget,
    unit,
  });
  switch (part) {
    case "render": {
      const layout = benchLayout(budgets.render.nodes);
      const design = { schemaVersion: 17 as const, variables: { colors: [] } };
      return [
        m(
          "renderPage 300 nodes, median (N-002)",
          benchRenderMedian(200, 20),
          budgets.render.medianMs,
          "ms",
        ),
        m(
          "renderPage 300 nodes, CPU median",
          cpuMedianMs(() => renderPage(layout, design), 20, 200),
          budgets.render.cpuMedianMs,
          "ms",
        ),
      ];
    }
    case "css":
      return [
        m("success page CSS gzip", cssGzipBytes(successPageCss()), budgets.cssGzipBytes, "B"),
        m("300-node page CSS gzip", cssGzipBytes(densePageCss()), budgets.cssGzipBytes, "B"),
      ];
    case "large": {
      const layout = largeLayout(budgets.large.sections);
      const design = { schemaVersion: 17 as const, variables: { colors: [] } };
      const { css, html } = renderPage(layout, design);
      return [
        m(
          "renderPage largest page, CPU median",
          cpuMedianMs(() => renderPage(layout, design), 3, 21),
          budgets.large.cpuMedianMs,
          "ms",
        ),
        m("largest page CSS", css.length, budgets.large.cssChars, "chars"),
        m("largest page HTML", html.length, budgets.large.htmlChars, "chars"),
      ];
    }
    case "image-editor": {
      const editor = (await imageEditorChunks()).find((c) => c.photocn);
      const worker = await imageEditorWorker();
      return [
        m(
          "image editor chunk gzip",
          editor?.gzip ?? Number.NaN,
          budgets.imageEditor.gzipBytes,
          "B",
        ),
        m("image editor worker gzip", worker.gzip, budgets.imageEditor.workerGzipBytes, "B"),
      ];
    }
    case "editor": {
      const data = join(out, "demo");
      await rm(data, { recursive: true, force: true });
      const iso = await prepareIsolatedNodeDemo(join(data, "app"));
      const demo = await startNodeDemo(
        "dev",
        port,
        join(data, "db"),
        join(out, "demo.log"),
        ROOT,
        iso,
      );
      const browser = await chromium.launch({ executablePath: CHROMIUM });
      try {
        const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
        await signInAndSetUp(page, demo.base);
        // One untimed round first: a fresh dev server compiles the editor on its first open.
        await benchEditor(page, demo.base, 7);
        const t = await benchEditor(page, demo.base, budgets.editor.sections);
        const e = budgets.editor;
        const what = `editor, ${t.elements} elements`;
        return [
          m(`${what}: open`, t.openMs, e.openMs, "ms"),
          m(`${what}: duplicate`, t.duplicateMs, e.duplicateMs, "ms"),
          m(`${what}: undo`, t.undoMs, e.undoMs, "ms"),
          m(`${what}: to Mobile`, t.mobileMs, e.mobileMs, "ms"),
          m(`${what}: back to Desktop`, t.desktopMs, e.desktopMs, "ms"),
        ];
      } finally {
        await browser.close();
        await demo.stop();
        await rm(data, { recursive: true, force: true });
      }
    }
  }
}

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(`--${name}`);
  return i === -1 ? undefined : process.argv[i + 1];
}

if (import.meta.main) {
  const only = (arg("only") ?? PARTS.join(",")).split(",").filter(Boolean);
  const unknown = only.filter((p) => !(PARTS as readonly string[]).includes(p));
  if (unknown.length > 0) throw new Error(`unknown parts: ${unknown.join(", ")}`);
  const out = resolve(arg("out") ?? join(ROOT, ".verify", "bench"));
  await mkdir(out, { recursive: true });
  const port = Number(arg("port") ?? 6611);
  const results: Measure[] = [];
  for (const part of only as Part[]) {
    // oxlint-disable-next-line no-await-in-loop -- one at a time: timings must not share the CPU
    const got = await measure(part, out, port);
    results.push(...got);
    for (const r of got)
      process.stdout.write(
        `${overBudget(r) ? "OVER" : "ok  "} ${r.name}: ${r.value} ${r.unit} (budget ${r.budget} ${r.unit})\n`,
      );
  }
  await writeFile(
    join(out, "bench.json"),
    `${JSON.stringify(
      results.map((r) => ({ ...r, ok: !overBudget(r) })),
      null,
      2,
    )}\n`,
  );
  const over = results.filter(overBudget);
  process.stdout.write(
    `bench: ${results.length} measures, ${over.length} over budget${over.length ? `: ${over.map((r) => r.name).join("; ")}` : ""}\n`,
  );
  process.exit(over.length === 0 ? 0 : 1);
}
