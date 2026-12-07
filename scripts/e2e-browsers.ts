/**
 * Parallel cross-browser Playwright runner (W-1172): launches one Playwright browsers container
 * (`mcr.microsoft.com/playwright`) once, then runs independent shards side by side against it with
 * `EMVB_PW_SERVER_REUSE=1` and `--trace=off`. Each shard keeps `workers: 1` on its own demo
 * server, ports, data folder, sign-in directory and reflinked Vite cache.
 *
 *   bun scripts/e2e-browsers.ts --mode full|editor|public|matrix [--shards 2] [--parallel 4]
 *       [--port-base 6911] [--server-port 3558] [--output test-results/browsers-full]
 */
import { existsSync, readFileSync, statSync } from "node:fs";
import { mkdir, rm } from "node:fs/promises";
import { join } from "node:path";
import { nightlySpecs } from "../playwright.shared.ts";
import {
  mergeTimings,
  partition,
  shardPorts,
  START_S,
  startGates,
  takeStartLock,
  type Timings,
} from "./e2e-shards.ts";

const ROOT = join(import.meta.dir, "..");
const VERSION = (
  JSON.parse(readFileSync(join(ROOT, "package.json"), "utf8")) as {
    devDependencies: Record<string, string>;
  }
).devDependencies["@playwright/test"];
const IMAGE = `mcr.microsoft.com/playwright:v${VERSION}-noble`;

export type BrowserMode = "full" | "editor" | "public" | "matrix";

export type BrowserShard = {
  name: string;
  platform: "node" | "cloudflare";
  prod: boolean;
  projects: string[];
  files: string[];
  nightly?: boolean;
};

/** Builds the independent shards for a cross-browser mode (pure, unit-tested). */
export function buildBrowserShards(
  mode: BrowserMode,
  opts: {
    specs: readonly string[];
    shardsPerEngine: number;
    timings?: Readonly<Record<string, number>>;
  },
): BrowserShard[] {
  if (mode === "public") {
    return [
      {
        name: "node-public",
        platform: "node",
        prod: true,
        projects: [
          "node-public-firefox",
          "node-public-webkit",
          "node-public-chromium",
          "node-public-webkit-iphone",
          "node-public-chromium-pixel",
          "node-public-firefox-phone",
        ],
        files: [],
      },
      {
        name: "cloudflare-public",
        platform: "cloudflare",
        prod: true,
        projects: [
          "cloudflare-public-firefox",
          "cloudflare-public-webkit",
          "cloudflare-public-chromium",
          "cloudflare-public-webkit-iphone",
          "cloudflare-public-chromium-pixel",
          "cloudflare-public-firefox-phone",
        ],
        files: [],
      },
    ];
  }
  if (mode === "editor") {
    const files = ["e2e/engines.e2e.ts", "e2e/bombadil.e2e.ts"];
    return [
      {
        name: "editor-firefox",
        platform: "node",
        prod: false,
        projects: ["node-firefox", "node-firefox-phone"],
        files,
      },
      {
        name: "editor-webkit",
        platform: "node",
        prod: false,
        projects: ["node-webkit", "node-webkit-iphone"],
        files,
      },
      {
        name: "editor-chromium",
        platform: "node",
        prod: false,
        projects: ["node-chromium", "node-chromium-pixel"],
        files,
      },
    ];
  }
  if (mode === "matrix") {
    const files = ["e2e/matrix.e2e.ts"];
    return (["cloudflare", "node"] as const).flatMap((platform) =>
      (["firefox", "webkit", "chromium"] as const).map((engine): BrowserShard => ({
        name: `matrix-${platform}-${engine}`,
        platform,
        prod: false,
        projects: [`${platform}-${engine}`],
        files,
        nightly: true,
      })),
    );
  }
  const n = Math.max(1, opts.shardsPerEngine);
  const groups = partition(opts.specs, n, opts.timings ?? {}, START_S);
  return (["firefox", "webkit"] as const).flatMap((engine) =>
    groups.map((files, i): BrowserShard => ({
      name: `node-${engine}-${i + 1}`,
      platform: "node",
      prod: false,
      projects: [`node-${engine}`],
      files,
    })),
  );
}

const viteStamp = (dir: string) => {
  const meta = join(dir, "deps", "_metadata.json");
  return existsSync(meta) ? statSync(meta).mtimeMs : -1;
};

async function seedViteCache(platform: "node" | "cloudflare", cacheRel: string) {
  const demo = join(ROOT, "demos", platform);
  const from = join(demo, "node_modules/.vite");
  const to = join(demo, cacheRel);
  if (to === from || viteStamp(from) < 0 || viteStamp(to) >= viteStamp(from)) return;
  await rm(to, { recursive: true, force: true });
  await Bun.spawn(["cp", "-a", "--reflink=auto", from, to]).exited;
}

async function startContainer(serverPort: number): Promise<() => Promise<void>> {
  const name = `emvb-browsers-${serverPort}`;
  await mkdir(join(ROOT, "test-results"), { recursive: true });
  Bun.spawnSync(["podman", "rm", "-f", "-t", "2", name], { stdout: "ignore", stderr: "ignore" });
  const net = Bun.spawnSync(["podman", "network", "exists", "emvb-browsers"]);
  if (net.exitCode !== 0) {
    Bun.spawnSync(["podman", "network", "create", "--internal", "emvb-browsers"], {
      stdout: "ignore",
      stderr: "ignore",
    });
  }
  const proc = Bun.spawn(
    [
      "podman",
      "run",
      "--rm",
      "--init",
      "--name",
      name,
      "--network",
      "emvb-browsers",
      "-p",
      `127.0.0.1:${serverPort}:${serverPort}`,
      "--memory",
      "8g",
      "--memory-swap",
      "8g",
      "--shm-size",
      "1g",
      "--ipc=private",
      "-v",
      `${ROOT}/node_modules/.bun/playwright-core@${VERSION}/node_modules/playwright-core:/pw:ro`,
      // Specs open files they wrote (an HTML export) by their host path: same path, read-only.
      "-v",
      `${ROOT}/test-results:${ROOT}/test-results:ro`,
      IMAGE,
      "node",
      "/pw/cli.js",
      "run-server",
      "--port",
      String(serverPort),
      "--host",
      "0.0.0.0",
    ],
    { stdout: "ignore", stderr: "pipe" },
  );
  const stop = async () => {
    Bun.spawnSync(["podman", "rm", "-f", "-t", "2", name], { stdout: "ignore", stderr: "ignore" });
    proc.kill("SIGTERM");
    await Promise.race([proc.exited, Bun.sleep(3000)]);
  };
  const until = Date.now() + 120_000;
  while (Date.now() < until) {
    try {
      const res = await fetch(`http://127.0.0.1:${serverPort}/`, {
        signal: AbortSignal.timeout(2000),
      });
      if (res.status < 500) return stop;
    } catch {
      // Waiting for run-server to accept connections.
    }
    await Bun.sleep(500);
  }
  await stop();
  throw new Error(`Playwright browsers container did not answer on port ${serverPort}`);
}

async function warmedUp(auth: string, since: number, exited: Promise<number>, ms = 300_000) {
  const state = { ended: false };
  void exited.then(() => {
    state.ended = true;
  });
  const until = Date.now() + ms;
  while (Date.now() < until && !state.ended) {
    if (existsSync(auth) && statSync(auth).mtimeMs >= since) return;
    await Bun.sleep(500);
  }
}

function option(argv: readonly string[], name: string): string | undefined {
  const i = argv.indexOf(`--${name}`);
  if (i !== -1) return argv[i + 1];
  const inline = argv.find((a) => a.startsWith(`--${name}=`));
  return inline?.slice(name.length + 3);
}

const readTimingsFile = async (path: string): Promise<Timings> =>
  existsSync(path) ? ((await Bun.file(path).json()) as Timings) : {};

if (import.meta.main) {
  const argv = process.argv.slice(2);
  const mode = (option(argv, "mode") ?? "full") as BrowserMode;
  if (!(["full", "editor", "public", "matrix"] as const).includes(mode))
    throw new Error("--mode must be full, editor, public, or matrix");
  const shardsPerEngine = Math.max(1, Number(option(argv, "shards") ?? 2) || 1);
  const parallel = Math.max(1, Number(option(argv, "parallel") ?? 4) || 1);
  const portBase = Number(option(argv, "port-base") ?? 6911);
  const serverPort = Number(option(argv, "server-port") ?? 3558);
  const outputRoot = option(argv, "output") ?? `test-results/browsers-${mode}`;
  const local = process.env["EMVB_BROWSERS_LOCAL"] === "1";

  const specs = (await Array.fromAsync(new Bun.Glob("e2e/*.e2e.ts").scan({ cwd: ROOT })))
    .filter((spec) => !nightlySpecs.some((pattern) => pattern.test(spec)))
    .toSorted();
  const timings = mergeTimings(
    await readTimingsFile(join(ROOT, "e2e/timings.json")),
    await readTimingsFile(join(ROOT, "e2e/.results/timings.json")),
  );
  const shards = buildBrowserShards(mode, { specs, shardsPerEngine, timings: timings["node"] });
  const resultsDir = join(ROOT, "e2e/.results");
  await mkdir(resultsDir, { recursive: true });

  const stopContainer = local ? async () => undefined : await startContainer(serverPort);
  const onSignal = () => {
    void stopContainer().finally(() => process.exit(130));
  };
  process.once("SIGINT", onSignal);
  process.once("SIGTERM", onSignal);

  const started = Date.now();
  const turn = startGates();
  const outcomes: {
    name: string;
    code: number;
    summary: string;
    failures: string[];
    min: string;
  }[] = [];
  try {
    let next = 0;
    const slots = Math.min(parallel, shards.length);
    await Promise.all(
      Array.from({ length: slots }, async () => {
        while (next < shards.length) {
          const index = next++;
          const shard = shards[index] as BrowserShard;
          const ports = shardPorts(portBase, index);
          const done = await turn(shard.platform);
          const unlock = await takeStartLock(join(resultsDir, ".start.lock"));
          const viteCache = `node_modules/.vite-bw-${portBase}-${index + 1}`;
          if (!shard.prod) await seedViteCache(shard.platform, viteCache);
          const authDir = `e2e/.auth-bw-${portBase}/shard-${index + 1}`;
          const runStarted = Date.now();
          const script = shard.prod ? "e2e:browsers:prod" : "e2e:browsers";
          const child = Bun.spawn(
            [
              "bun",
              "run",
              script,
              ...shard.projects.map((p) => `--project=${p}`),
              `--output=${outputRoot}-${shard.name}`,
              "--trace=off",
              ...shard.files,
            ],
            {
              cwd: ROOT,
              env: {
                ...process.env,
                CI: "1",
                ...(local ? {} : { EMVB_PW_SERVER_REUSE: "1" }),
                EMVB_PW_SERVER_PORT: String(serverPort),
                EMVB_E2E_NODE_PORT: String(ports.node),
                EMVB_E2E_CF_PORT: String(ports.cloudflare),
                EMVB_E2E_NODE_PROD_PORT: String(ports.node + 200),
                EMVB_E2E_CF_PROD_PORT: String(ports.cloudflare + 200),
                EMVB_E2E_AUTH_DIR: authDir,
                ...(shard.prod ? {} : { EMVB_VITE_CACHE: viteCache }),
                ...(shard.nightly ? { EMVB_E2E_NIGHTLY: "1" } : {}),
              },
              stdout: "pipe",
              stderr: "pipe",
            },
          );
          void warmedUp(
            join(ROOT, authDir, `${shard.platform}.json`),
            runStarted,
            child.exited,
          ).then(() => {
            unlock();
            done();
          });
          const [stdout, stderr] = await Promise.all([
            new Response(child.stdout).text(),
            new Response(child.stderr).text(),
          ]);
          const code = await child.exited;
          const summary = (
            stdout.match(/^\s+\d+ (passed|failed|flaky|skipped|did not run).*$/gm) ?? []
          )
            .map((line) => line.trim())
            .join(", ");
          const failures = stdout.match(/^\s+✘.*$/gm) ?? [];
          const min = ((Date.now() - runStarted) / 60_000).toFixed(1);
          outcomes[index] = { name: shard.name, code, summary, failures, min };
          process.stdout.write(
            `${shard.name}: ${code === 0 ? "ok" : `exit ${code}`} — ${summary || "no summary"} [${min} min]\n`,
          );
          if (code !== 0) {
            for (const line of failures) process.stdout.write(`  ${line.trim()}\n`);
            if (stderr.trim())
              process.stderr.write(`${shard.name} stderr:\n${stderr.slice(-1500)}\n`);
          }
        }
      }),
    );
  } finally {
    process.off("SIGINT", onSignal);
    process.off("SIGTERM", onSignal);
    await stopContainer();
  }
  const minutes = ((Date.now() - started) / 60_000).toFixed(1);
  process.stdout.write(`e2e:browsers (${mode}) finished in ${minutes} min\n`);
  process.exit(outcomes.every((o) => o && o.code === 0) ? 0 : 1);
}
