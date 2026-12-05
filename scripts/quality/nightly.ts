/**
 * W-1182: what the 03:00 systemd user timer runs (scripts/quality/systemd/), one run a night in the
 * 03:00–05:00 window: `verify --profile nightly` Monday to Thursday, and one part of the weekly
 * run on Friday, Saturday and Sunday (each part fits a night on its own). The service holds the
 * heavy-run lock around it and stops it at 04:55.
 *
 *   bun scripts/quality/nightly.ts [--dry-run] [--date 2026-12-05]
 *
 * verify writes its logs, summary and QA report to .verify/<time>/; this appends one line per
 * night to .verify/schedule.log (start, command, exit code, the run's folder). It never pushes,
 * tags or publishes anything.
 */
import { appendFile, mkdir, readdir } from "node:fs/promises";
import { join } from "node:path";

const ROOT = join(import.meta.dir, "../..");

/** Weekday (Date#getDay, Sunday 0) to weekly part; other nights run the nightly profile. */
export const WEEKLY_NIGHTS: Readonly<Record<number, number>> = { 5: 1, 6: 2, 0: 3 };

export function tonight(date: Date): string[] {
  const part = WEEKLY_NIGHTS[date.getDay()];
  return part === undefined
    ? ["bun", "scripts/verify.ts", "--profile", "nightly"]
    : ["bun", "scripts/verify.ts", "--profile", "weekly", "--part", String(part)];
}

async function newestRun(): Promise<string> {
  const runs = (await readdir(join(ROOT, ".verify")).catch(() => [] as string[]))
    .filter((d) => /^\d{4}-\d{2}-\d{2}T/.test(d))
    .toSorted();
  return runs.at(-1) ?? "none";
}

if (import.meta.main) {
  const i = process.argv.indexOf("--date");
  const date = i === -1 ? new Date() : new Date(`${process.argv[i + 1]}T03:00:00`);
  const command = tonight(date);
  if (process.argv.includes("--dry-run")) {
    process.stdout.write(`${command.join(" ")}\n`);
    process.exit(0);
  }
  await mkdir(join(ROOT, ".verify"), { recursive: true });
  const log = join(ROOT, ".verify", "schedule.log");
  const started = new Date().toISOString();
  await appendFile(log, `${started} start ${command.join(" ")}\n`);
  const proc = Bun.spawn(command, { cwd: ROOT, stdout: "inherit", stderr: "inherit" });
  // systemd's stop (RuntimeMaxSec) reaches verify.ts, which stops its jobs' scopes.
  for (const signal of ["SIGTERM", "SIGINT"] as const) process.on(signal, () => proc.kill(signal));
  const code = await proc.exited;
  await appendFile(
    log,
    `${new Date().toISOString()} exit ${code} ${command.join(" ")} run ${await newestRun()}\n`,
  );
  process.exit(code);
}
