/** Commands, servers and cached templates for the stock sites (stock-smoke.ts, upgrade-check.ts). */
import { existsSync } from "node:fs";
import { mkdir, rm } from "node:fs/promises";
import { join } from "node:path";
import { createCommands, templateKey } from "./sites.ts";
import type { StockSite } from "./sites.ts";

/** Runs a command with its output in `log`; resolves to its exit code. */
export async function run(
  command: string[],
  cwd: string,
  log: string,
  env: Record<string, string> = {},
) {
  const file = Bun.file(log);
  const proc = Bun.spawn(command, {
    cwd,
    env: { ...process.env, ...env },
    stdout: "pipe",
    stderr: "pipe",
  });
  const [out, err, code] = await Promise.all([
    new Response(proc.stdout).text(),
    new Response(proc.stderr).text(),
    proc.exited,
  ]);
  const before = (await file.exists()) ? await file.text() : "";
  await Bun.write(file, `${before}$ ${command.join(" ")}\n${out}${err}\nexit ${code}\n`);
  return code;
}

/** A server in its own process group (so all of it stops together), with its output in `log`. */
export function serve(
  command: string[],
  cwd: string,
  log: string,
  env: Record<string, string> = {},
) {
  return Bun.spawn(["setsid", ...command], {
    cwd,
    env: { ...process.env, ...env },
    stdout: Bun.file(log),
    stderr: "ignore",
  });
}
export async function stop(proc: { pid: number; exited: Promise<number> }) {
  try {
    process.kill(-proc.pid, "SIGTERM");
  } catch {
    // Already gone.
  }
  await Promise.race([proc.exited, Bun.sleep(5000)]);
  try {
    process.kill(-proc.pid, "SIGKILL");
  } catch {
    // Already gone.
  }
}
export async function up(port: number, seconds = 300): Promise<boolean> {
  const until = Date.now() + seconds * 1000;
  while (Date.now() < until) {
    try {
      // oxlint-disable-next-line no-await-in-loop -- polls until the server answers
      await fetch(`http://127.0.0.1:${port}/`, { signal: AbortSignal.timeout(5000) });
      return true;
    } catch {
      // oxlint-disable-next-line no-await-in-loop -- same
      await Bun.sleep(1000);
    }
  }
  return false;
}

/** The site's template, made (with the network) if it isn't cached yet. */
export async function template(
  site: StockSite,
  templates: string,
  log: string,
  refresh = false,
): Promise<string> {
  const dir = join(templates, templateKey(site));
  if (existsSync(join(dir, "node_modules")) && !refresh) return dir;
  const work = join(templates, `.new-${site.name}`);
  await rm(work, { recursive: true, force: true });
  await mkdir(work, { recursive: true });
  for (const step of createCommands(site)) {
    const cwd = step.cwd === "parent" ? work : join(work, site.name);
    // oxlint-disable-next-line no-await-in-loop -- each step needs the one before
    if ((await run(step.command, cwd, log)) !== 0) throw new Error(`creating ${site.name} failed`);
  }
  await rm(dir, { recursive: true, force: true });
  await run(["mv", join(work, site.name), dir], templates, log);
  await rm(work, { recursive: true, force: true });
  return dir;
}
