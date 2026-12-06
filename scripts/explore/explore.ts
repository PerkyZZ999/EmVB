/**
 * W-1184: exploratory testing with Bombadil (@antithesishq/bombadil, the dev dependency's binary),
 * by persona (campaigns.ts). Each run starts its own node demo on a free port with a throwaway
 * database, signs in, publishes its fixture, lets Bombadil drive it for a time box, then writes
 * `result.json` (and, on a violation, `findings.json` + `findings.md`) in its run folder. Findings
 * are UNVERIFIED until `replay` shows them again on a fresh fixture.
 *
 *   bun scripts/explore/explore.ts run --persona designer [--campaign editor] [--seconds 600]
 *   bun scripts/explore/explore.ts replay <run folder | findings.json | steps.json>
 *   bun scripts/explore/explore.ts reduce <run folder> [--seconds 600]   (smallest failing steps)
 *   bun scripts/explore/explore.ts nightly [--date 2026-12-05] [--per-night 4] [--seconds 600]
 *   bun scripts/explore/explore.ts plan [--date …] [--per-night 4]
 *   bun scripts/explore/explore.ts --input request.json   ({"command":"run","persona":…}, or - for stdin)
 *
 * Options: --out <folder> (default .verify/explore/<time>), --port <n> (default: a free one),
 * --json (stdout is only the result as JSON; progress goes to stderr). Exit 0 when nothing was
 * violated, 1 otherwise (a replay that fails again prints `violated (<property>, …)`, like a
 * failing test, so a seed can name the property), 2 for bad arguments. EMVB_CHROMIUM picks the Chromium Playwright signs in with.
 */
import { chromium, type APIRequestContext } from "@playwright/test";
import { mkdir, mkdtemp, readdir, rm } from "node:fs/promises";
import { basename, dirname, join, resolve } from "node:path";
import { createPage, publishPage } from "../../e2e/support/api.ts";
import { httpRemote } from "../../packages/emvb-mcp/src/remote.ts";
import { LAYOUT_SCHEMA_VERSION } from "../../packages/emvb/src/core/schema/layout.ts";
import {
  CHROMIUM,
  prepareIsolatedNodeDemo,
  signInAndSetUp,
  startNodeDemo,
} from "../quality/demo.ts";
import {
  campaigns,
  isCampaign,
  isPersona,
  isPublicCampaign,
  nightPlan,
  OPEN_CAMPAIGNS,
  PERSONAS,
  type Campaign,
  type RecordedStep,
} from "./campaigns.ts";
import {
  buildFinding,
  findingsMarkdown,
  parseTrace,
  type Environment,
  type Failure,
  type Finding,
} from "./findings.ts";
import { extensionLayout, fixtureLayout, fixtureSlug, fixtureTitle } from "./fixture.ts";
import { publicLayout } from "./public-fixture.ts";

const ROOT = join(import.meta.dir, "../..");
const SUITE = import.meta.dir;
const BOMBADIL = join(
  ROOT,
  "node_modules/@antithesishq/bombadil/binaries",
  `bombadil-${process.platform}-${process.arch}`,
);

export type RunResult = {
  command: "run" | "replay";
  persona: string;
  campaign: Campaign;
  status: "passed" | "violated" | "error";
  /** Bombadil's exit code (0 none, 2 a violation). */
  exitCode: number | null;
  seconds: number;
  states: number;
  completed: number;
  counts: Record<string, number>;
  properties: string[];
  run: string;
  trace: string;
  findings: Finding[];
  error?: string;
};

let quiet = false;
const say = (line: string) => (quiet ? process.stderr : process.stdout).write(`${line}\n`);

async function freePort(): Promise<number> {
  const listener = Bun.listen({ hostname: "127.0.0.1", port: 0, socket: { data() {} } });
  const { port } = listener;
  listener.stop(true);
  return port;
}

const git = async (...args: string[]) =>
  (
    await new Response(Bun.spawn(["git", ...args], { cwd: ROOT, stdout: "pipe" }).stdout).text()
  ).trim();

async function bombadil(args: string[], signal?: AbortSignal) {
  const proc = Bun.spawn([BOMBADIL, ...args], { stdout: "pipe", stderr: "pipe", signal });
  const [out, err, code] = await Promise.all([
    new Response(proc.stdout).text(),
    new Response(proc.stderr).text(),
    proc.exited,
  ]);
  return { output: out + err, code };
}

type Fixture = { url: string; cookies: string[]; pageId: string; request: APIRequestContext };

/** Signs in (dev bypass), runs EmVB setup and publishes the campaign's fixture page. */
async function provision(origin: string, campaign: Campaign) {
  const browser = await chromium.launch({ executablePath: CHROMIUM });
  const context = await browser.newContext({ baseURL: origin });
  const page = await context.newPage();
  await signInAndSetUp(page, origin);
  const fresh = async (): Promise<Fixture> => {
    const publicPage = isPublicCampaign(campaign);
    const slug = `${publicPage ? "bombadil-widgets" : fixtureSlug}-${Date.now().toString(36)}`;
    const layout = publicPage
      ? publicLayout(LAYOUT_SCHEMA_VERSION, campaign)
      : campaign === "extensions"
        ? extensionLayout(LAYOUT_SCHEMA_VERSION)
        : fixtureLayout(LAYOUT_SCHEMA_VERSION);
    const pageId = await createPage(context.request, fixtureTitle, layout, slug);
    await publishPage(context.request, pageId);
    const url = publicPage
      ? `${origin}/${slug}`
      : `${origin}/_emdash/admin/plugins/emvb/editor?entry=${pageId}`;
    if (publicPage) {
      const response = await page.goto(url);
      if (!response?.ok()) throw new Error(`The published fixture returned ${response?.status()}`);
      await page.locator(".emvb-carousel").first().waitFor({ timeout: 30_000 });
    } else {
      await page.goto(url);
      await page.locator("iframe[data-emvb-canvas]").waitFor({ timeout: 60_000 });
    }
    const cookies = (await context.cookies(origin)).map(({ name, value }) => `${name}=${value}`);
    if (cookies.length === 0) throw new Error("The dev sign-in gave no session");
    return { url, cookies, pageId, request: context.request };
  };
  return { fresh, close: () => browser.close() };
}

/**
 * The mcp-agent persona's other half: an agent that proposes an insert over MCP every 2.5 s
 * while Bombadil edits as the person. Every refusal other than a stale revision is a finding.
 */
async function startAgent(origin: string, fixture: Fixture) {
  const call = async (method: string, path: string, data?: unknown) => {
    const response = await fixture.request.fetch(`${origin}${path}`, {
      method,
      headers: { "X-EmDash-Request": "1", "content-type": "application/json" },
      ...(data === undefined ? {} : { data: JSON.stringify(data) }),
    });
    if (!response.ok()) throw new Error(`${method} ${path}: HTTP ${response.status()}`);
    return (await response.json()) as { data: Record<string, unknown> };
  };
  await call("PUT", "/_emdash/api/admin/plugins/emvb/mcp", { enabled: true });
  const agents = await call("GET", "/_emdash/api/plugins/emvb/agents");
  const settings = agents.data["settings"] as Record<string, unknown>;
  await call("POST", "/_emdash/api/plugins/emvb/agents/save", {
    settings: { ...settings, mcpEnabled: true },
    revision: agents.data["revision"] ?? null,
  });
  const token = (
    await call("POST", "/_emdash/api/admin/api-tokens", {
      name: "explore agent",
      scopes: ["mcp:tools:emvb"],
    })
  ).data["token"] as string;
  const remote = httpRemote(new URL("/_emdash/api/mcp", origin), token, "explore");
  const problems: Failure[] = [];
  let proposals = 0;
  let conflicts = 0;
  const state = { running: true };
  const loop = (async () => {
    for (let n = 1; state.running; n++) {
      try {
        const outline = (await remote.call("emvb__list_page_outline", { pageId: fixture.pageId }))
          .structuredContent as {
          baseRevision: string;
          baseDesignRevision: string | null;
          pendingProposals: { proposalId: string }[];
        };
        // A page takes 10 waiting proposals; the agent withdraws its oldest before that.
        const oldest = outline.pendingProposals[0];
        if (outline.pendingProposals.length >= 8 && oldest) {
          const withdrawn = await remote.call("emvb__withdraw_proposal", {
            proposalId: oldest.proposalId,
          });
          if (withdrawn.isError)
            problems.push({
              property: "agentWrites",
              operation: "withdraw_proposal",
              message: withdrawn.content[0]?.text ?? "",
            });
        }
        const result = await remote.call("emvb__propose_changes", {
          pageId: fixture.pageId,
          baseRevision: outline.baseRevision,
          baseDesignRevision: outline.baseDesignRevision,
          ops: [
            {
              kind: "insert",
              parentId: "bombroot",
              index: 0,
              node: {
                id: `agent${String(n).padStart(4, "0")}`,
                type: "text",
                props: { text: `Agent ${n}` },
              },
            },
          ],
        });
        const text = result.content[0]?.text ?? "";
        if (!result.isError) proposals += 1;
        else if (/CONFLICT/.test(text)) conflicts += 1;
        else
          problems.push({ property: "agentWrites", operation: "propose_changes", message: text });
      } catch (error) {
        problems.push({ property: "agentWrites", operation: "mcp", message: String(error) });
      }
      await Bun.sleep(2500);
    }
  })();
  return {
    stop: async () => {
      state.running = false;
      await loop;
      await remote.close();
      return { problems, proposals, conflicts };
    },
  };
}

const at = (file: string) => JSON.stringify(join(SUITE, file));

function specification(campaign: Campaign, steps?: RecordedStep[]) {
  if (campaign === "editor") {
    return `import { editorActions } from ${at("editor.ts")};
export {
  noUncaughtExceptions, editorMatchesModel, historyRestoresLayout, draftSavePreservesLayout,
  draftSaveLeavesPublishedLayout, reopenRestoresSavedDraft, dirtyStateProtectsUnsavedEdits,
} from ${at("editor.ts")};
export const exerciseEditor = editorActions(${steps ? JSON.stringify(steps) : ""});
`;
  }
  if (OPEN_CAMPAIGNS.has(campaign)) {
    const own =
      campaign === "adversarial"
        ? "noInjectedScript, "
        : campaign === "extensions"
          ? "extensionsRender, "
          : campaign === "keyboard"
            ? "focusOnVisibleControl, "
            : "";
    const editor = isPublicCampaign(campaign) ? "" : "editorStaysUp, ";
    return `import { openActions } from ${at("open.ts")};
export { noUncaughtExceptions, noUnhandledPromiseRejections, noServerErrors, ${editor}${own}} from ${at("open.ts")};
export const exercise = openActions(${JSON.stringify(campaign)});
`;
  }
  const module = isPublicCampaign(campaign) ? "public" : "churn";
  return `import { ${module}Actions as campaignActions } from ${at(`${module}.ts`)};
export { noUncaughtExceptions, ${module}Behavior } from ${at(`${module}.ts`)};
export const exercise = campaignActions(${JSON.stringify(campaign)}, ${JSON.stringify(steps ?? null)});
`;
}

type RunOptions = {
  persona: string;
  campaign: Campaign;
  seconds: number;
  out: string;
  port?: number;
  /** Replay these steps (step campaigns), or this trace (open campaigns). */
  replay?: RecordedStep[];
  reproduce?: string;
  /** Optional mutex to stagger demo Vite startup across parallel personas. */
  startGate?: () => Promise<() => void>;
};

const WIDTH = 1400;
const HEIGHT = 900;

/** One Bombadil run on a demo of its own. */
export async function runOnce(options: RunOptions): Promise<RunResult> {
  const { campaign, persona } = options;
  await mkdir(options.out, { recursive: true });
  const run = await mkdtemp(join(options.out, `${persona}-${campaign}-`));
  const trace = join(run, "trace.bin");
  const port = options.port ?? (await freePort());
  const origin = `http://127.0.0.1:${port}`;
  const started = performance.now();
  const abort = new AbortController();
  const interrupt = () => abort.abort();
  process.once("SIGINT", interrupt);
  process.once("SIGTERM", interrupt);
  const result: RunResult = {
    command: options.replay || options.reproduce ? "replay" : "run",
    persona,
    campaign,
    status: "error",
    exitCode: null,
    seconds: 0,
    states: 0,
    completed: 0,
    counts: {},
    properties: [],
    run,
    trace,
    findings: [],
  };
  await Bun.write(join(run, "spec.ts"), specification(campaign, options.replay));
  await Bun.write(
    join(run, "campaign.json"),
    `${JSON.stringify({ persona, campaign, seconds: options.seconds }, null, 2)}\n`,
  );
  let demo: Awaited<ReturnType<typeof startNodeDemo>> | undefined;
  let session: Awaited<ReturnType<typeof provision>> | undefined;
  let agent: Awaited<ReturnType<typeof startAgent>> | undefined;
  say(`${persona} / ${campaign}: ${run}`);
  try {
    let fixture: Awaited<ReturnType<Awaited<ReturnType<typeof provision>>["fresh"]>>;
    const releaseStart = await options.startGate?.();
    try {
      const iso = await prepareIsolatedNodeDemo(join(run, "demo"));
      demo = await startNodeDemo("dev", port, join(run, "data"), join(run, "demo.log"), ROOT, iso);
      session = await provision(origin, campaign);
      fixture = await session.fresh();
    } finally {
      releaseStart?.();
    }
    abort.signal.throwIfAborted();
    if (campaign === "agent-editor") agent = await startAgent(origin, fixture);
    const args = [
      "browser",
      "test",
      "--headless",
      "--width",
      String(WIDTH),
      "--height",
      String(HEIGHT),
      "--instrument-javascript",
      "",
      ...(options.reproduce
        ? ["--reproduce", options.reproduce]
        : ["--time-limit", `${options.seconds}s`, "--exit-on-violation"]),
      "--allow-url",
      // Match patterns take no port.
      // Open campaigns may wander the demo site (and are sent back); step campaigns stay put.
      `http://127.0.0.1${OPEN_CAMPAIGNS.has(campaign) ? "/*" : isPublicCampaign(campaign) ? "/bombadil-widgets*" : "/_emdash/admin/plugins/emvb/editor*"}`,
      "--output-path",
      trace,
      ...fixture.cookies.flatMap((cookie) => ["--cookie", cookie]),
      fixture.url,
      join(run, "spec.ts"),
    ];
    const { output, code } = await bombadil(args, abort.signal);
    let log = output;
    for (const cookie of fixture.cookies) log = log.replaceAll(cookie, "[session cookie]");
    await Bun.write(join(run, "bombadil.log"), log);
    result.exitCode = code;
    abort.signal.throwIfAborted();
    const agentResult = await agent?.stop();
    agent = undefined;
    if (!(await Bun.file(trace).exists()))
      throw new Error(`Bombadil exited ${code} without a trace; see bombadil.log`);
    const json = await bombadil(["trace", "--json", trace]);
    const report = parseTrace(
      json.output
        .split("\n")
        .filter((l) => l.startsWith("{"))
        .join("\n"),
      campaign,
    );
    result.states = report.states;
    result.completed = report.completed;
    result.counts = Object.fromEntries(
      campaigns[campaign].map((op) => [op, report.steps.filter(([s]) => s === op).length]),
    );
    const extra = agentResult?.problems ?? [];
    if (agentResult)
      result.counts = { proposals: agentResult.proposals, conflicts: agentResult.conflicts };
    const violated = report.failure !== null || report.violations.length > 0 || extra.length > 0;
    if (violated) {
      let screenshot: string | null = null;
      if (report.failedAt !== null) {
        await bombadil(["trace", "--state", String(report.failedAt), "--screenshots", run, trace]);
        const shot = (await readdir(run)).find((f) => f.startsWith(`${report.failedAt}.`));
        screenshot = shot ? join(run, shot) : null;
      }
      const finding = buildFinding({
        id: `${persona}-${campaign}-${basename(run).split("-").at(-1)}`,
        persona,
        campaign,
        report,
        environment: await environment(),
        trace,
        screenshot,
        replay: `bun scripts/explore/explore.ts replay ${run}`,
        extraProblems: extra,
      });
      result.findings = [finding];
      result.properties = finding.properties;
      await Bun.write(join(run, "findings.json"), `${JSON.stringify(result.findings, null, 2)}\n`);
      await Bun.write(join(run, "findings.md"), findingsMarkdown(result.findings));
      result.status = "violated";
    } else if (code !== 0) {
      throw new Error(`Bombadil exited ${code} with no violation; see bombadil.log`);
    } else if (OPEN_CAMPAIGNS.has(campaign) ? report.states < 2 : !report.completed) {
      throw new Error("The run completed no step; see bombadil.log");
    } else if (options.replay && report.completed !== options.replay.length) {
      throw new Error(`The replay completed ${report.completed} of ${options.replay.length} steps`);
    } else {
      result.status = "passed";
    }
  } catch (error) {
    result.status = "error";
    result.error = error instanceof Error ? error.message : String(error);
  } finally {
    process.off("SIGINT", interrupt);
    process.off("SIGTERM", interrupt);
    await agent?.stop().catch(() => undefined);
    await session?.close().catch(() => undefined);
    await demo?.stop();
    // The throwaway database, isolated demo dir and uploads; the trace, logs and findings stay.
    await rm(join(run, "data"), { recursive: true, force: true });
    await rm(join(run, "demo"), { recursive: true, force: true });
    result.seconds = Math.round((performance.now() - started) / 1000);
    await Bun.write(join(run, "result.json"), `${JSON.stringify(result, null, 2)}\n`);
  }
  say(
    `${persona} / ${campaign}: ${result.status}${result.properties.length ? ` (${result.properties.join(", ")})` : ""} in ${result.seconds} s, ${result.states} states${result.error ? `: ${result.error}` : ""}`,
  );
  return result;
}

async function environment(): Promise<Environment> {
  const { output } = await bombadil(["--version"]);
  return {
    emvbCommit: (await git("rev-parse", "--short=12", "HEAD")) || "unknown",
    bombadil: output.trim().replace(/^bombadil\s+/, ""),
    platform: `${process.platform}-${process.arch}, Bun ${Bun.version}`,
    demo: "node demo (astro dev, SQLite)",
    viewport: `${WIDTH}x${HEIGHT}`,
    date: new Date().toISOString(),
  };
}

/** What a replay needs from a run folder, a findings.json or a steps.json (`{campaign, steps}`). */
async function replaySource(path: string) {
  const full = resolve(path);
  const folder = (await Bun.file(join(full, "result.json")).exists()) ? full : dirname(full);
  const result = Bun.file(join(folder, "result.json"));
  if (await result.exists()) {
    const r = (await result.json()) as RunResult;
    const finding = r.findings[0];
    const steps = finding?.minimized ?? finding?.steps ?? [];
    return { persona: r.persona, campaign: r.campaign, steps, trace: r.trace };
  }
  const given = (await Bun.file(full).json()) as {
    persona?: string;
    campaign: string;
    steps: RecordedStep[];
  };
  if (!isCampaign(given.campaign)) throw new Error(`Unknown campaign in ${path}`);
  return {
    persona: given.persona ?? "replay",
    campaign: given.campaign,
    steps: given.steps,
    trace: "",
  };
}

async function replay(path: string, out: string, port?: number, expected?: string) {
  const source = await replaySource(path);
  const open = OPEN_CAMPAIGNS.has(source.campaign);
  if (!open && source.steps.length === 0) throw new Error("Nothing to replay: no recorded steps");
  const result = await runOnce({
    persona: source.persona,
    campaign: source.campaign,
    // Long enough for every step (a deadline step waits up to 90 s), stopped once they are done.
    seconds: Math.max(120, source.steps.length * 20),
    out,
    ...(port ? { port } : {}),
    ...(open ? { reproduce: source.trace } : { replay: source.steps }),
  });
  for (const f of result.findings) f.status = "reproduced";
  if (result.findings.length) {
    await Bun.write(
      join(result.run, "findings.json"),
      `${JSON.stringify(result.findings, null, 2)}\n`,
    );
    await Bun.write(join(result.run, "findings.md"), findingsMarkdown(result.findings));
  }
  const ok = expected ? result.properties.includes(expected) : result.status === "passed";
  return { result, ok };
}

/**
 * Step campaigns: drops steps one at a time (from the end, then the start) while the replay
 * still breaks the same property, within the time box. Each try is a replay on a fresh demo.
 */
async function reduce(path: string, out: string, seconds: number, port?: number) {
  const source = await replaySource(path);
  if (OPEN_CAMPAIGNS.has(source.campaign))
    throw new Error("Open campaigns shrink with `bombadil browser shrink` on their trace");
  const first = await replay(path, out, port);
  const property = first.result.properties[0];
  if (!property) return { reproduced: false, steps: source.steps, tries: 1 };
  const until = Date.now() + seconds * 1000;
  let steps = source.steps;
  let tries = 1;
  for (let i = steps.length - 1; i >= 0 && Date.now() < until; i--) {
    const fewer = steps.filter((_, n) => n !== i);
    if (fewer.length === 0) break;
    const file = join(out, `reduce-${tries}.json`);
    await Bun.write(file, JSON.stringify({ campaign: source.campaign, steps: fewer }));
    tries += 1;
    const attempt = await replay(file, out, port, property);
    if (attempt.ok) steps = fewer;
  }
  const finding = first.result.findings[0];
  if (finding) {
    finding.minimized = steps;
    await Bun.write(
      join(first.result.run, "findings.json"),
      `${JSON.stringify([finding], null, 2)}\n`,
    );
    await Bun.write(join(first.result.run, "findings.md"), findingsMarkdown([finding]));
  }
  return { reproduced: true, property, steps, tries, run: first.result.run };
}

function option(args: Record<string, unknown>, name: string): string | undefined {
  const value = args[name];
  return value === undefined ? undefined : String(value);
}

async function main(argv: string[]): Promise<number> {
  let args: Record<string, unknown> = {};
  const positional: string[] = [];
  for (let i = 0; i < argv.length; i++) {
    const word = argv[i] ?? "";
    if (word.startsWith("--")) {
      const next = argv[i + 1];
      if (next === undefined || next.startsWith("--")) args[word.slice(2)] = true;
      else {
        args[word.slice(2)] = next;
        i++;
      }
    } else positional.push(word);
  }
  const input = option(args, "input");
  if (input) {
    const text = input === "-" ? await Bun.stdin.text() : await Bun.file(input).text();
    args = { ...args, ...(JSON.parse(text) as Record<string, unknown>), json: true };
  }
  quiet = args["json"] === true;
  const command = option(args, "command") ?? positional[0] ?? "run";
  const out = resolve(
    option(args, "out") ??
      join(ROOT, ".verify/explore", new Date().toISOString().replace(/[:.]/g, "-")),
  );
  const port = option(args, "port") ? Number(option(args, "port")) : undefined;
  const seconds = Number(option(args, "seconds") ?? 600);
  const date = option(args, "date") ? new Date(`${option(args, "date")}T03:00:00`) : new Date();
  const perNight = Number(option(args, "per-night") ?? 4);
  const print = (value: unknown) => {
    if (quiet) process.stdout.write(`${JSON.stringify(value, null, 2)}\n`);
  };
  if (
    !Number.isFinite(seconds) ||
    seconds < 0 ||
    (port !== undefined && !(port > 1023 && port < 65536))
  ) {
    process.stderr.write("--seconds must be a number and --port 1024 to 65535\n");
    return 2;
  }

  if (command === "plan") {
    const plan = nightPlan(date, perNight);
    print({ date: date.toISOString().slice(0, 10), seconds, plan });
    if (!quiet)
      for (const p of plan) say(`${p.persona}\t${p.campaign}\t${PERSONAS[p.persona].title}`);
    return 0;
  }
  if (command === "run") {
    const persona = option(args, "persona") ?? "designer";
    if (!isPersona(persona)) {
      process.stderr.write(
        `Unknown persona ${persona}; one of ${Object.keys(PERSONAS).join(", ")}\n`,
      );
      return 2;
    }
    const campaign = option(args, "campaign") ?? PERSONAS[persona].campaigns[0];
    if (!isCampaign(campaign)) {
      process.stderr.write(`Unknown campaign ${campaign}\n`);
      return 2;
    }
    const result = await runOnce({ persona, campaign, seconds, out, ...(port ? { port } : {}) });
    print(result);
    return result.status === "passed" ? 0 : 1;
  }
  if (command === "replay" || command === "reduce") {
    const path = option(args, "path") ?? positional[1];
    if (!path) {
      process.stderr.write(`${command} needs a run folder or a steps file\n`);
      return 2;
    }
    if (command === "reduce") {
      const reduced = await reduce(path, out, seconds, port);
      print(reduced);
      say(`reduced to ${reduced.steps.length} steps: ${JSON.stringify(reduced.steps)}`);
      return reduced.reproduced ? 0 : 1;
    }
    const { result, ok } = await replay(path, out, port);
    print(result);
    return ok ? 0 : 1;
  }
  if (command === "nightly") {
    const plan = nightPlan(date, perNight);
    const parallel = Math.max(1, Number(option(args, "parallel") ?? 1) || 1);
    const results = Array.from<RunResult>({ length: plan.length });
    // Serialize isolated demo Vite warmups so parallel personas never overlap their 3–4 GB spikes.
    let startChain = Promise.resolve();
    const startGate = async (): Promise<() => void> => {
      const prev = startChain;
      const next = Promise.withResolvers<void>();
      startChain = next.promise;
      await prev;
      return next.resolve;
    };
    let next = 0;
    const slots = Math.min(parallel, plan.length);
    await Promise.all(
      Array.from({ length: slots }, async () => {
        while (next < plan.length) {
          const index = next++;
          const { persona, campaign } = plan[index] as (typeof plan)[number];
          // oxlint-disable-next-line no-await-in-loop -- one persona at a time per worker slot
          results[index] = await runOnce({
            persona,
            campaign,
            seconds,
            out,
            ...(port && parallel === 1 ? { port } : {}),
            ...(parallel > 1 ? { startGate } : {}),
          });
        }
      }),
    );
    const findings = results.flatMap((r) => r.findings);
    const summary = {
      date: date.toISOString().slice(0, 10),
      seconds,
      runs: results.map(({ persona, campaign, status, seconds: s, states, error }) => ({
        persona,
        campaign,
        status,
        seconds: s,
        states,
        ...(error ? { error } : {}),
      })),
      findings,
    };
    await Bun.write(join(out, "summary.json"), `${JSON.stringify(summary, null, 2)}\n`);
    await Bun.write(join(out, "findings.md"), findingsMarkdown(findings));
    print(summary);
    // A violation is an (unverified) finding, so the night fails until someone looks at it.
    return results.every((r) => r.status === "passed") ? 0 : 1;
  }
  process.stderr.write(`Unknown command ${command}\n`);
  return 2;
}

if (import.meta.main) process.exit(await main(process.argv.slice(2)));
