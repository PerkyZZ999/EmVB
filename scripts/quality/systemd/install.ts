/**
 * W-1182: installs EmVB's nightly quality run as a systemd *user* timer (no root, no system unit):
 * emvb-quality.timer starts emvb-quality.service at 03:00; the service runs
 * `flock <lock> bun scripts/quality/nightly.ts` in the checkout and is stopped by 04:55.
 *
 *   bun scripts/quality/systemd/install.ts [--repo <checkout>] [--lock <file>] [--dry-run]
 *   bun scripts/quality/systemd/install.ts --uninstall
 *
 *   --repo   the checkout to run in (default: this one). Use the main checkout, not a worktree
 *            that will be removed.
 *   --lock   the heavy-run lock (default: ../logs/heavy.lock beside the checkout when that
 *            folder exists, else .verify/heavy.lock)
 *
 * Writes the units to ~/.config/systemd/user/, reloads and enables the timer. Check it with
 * `systemctl --user list-timers emvb-quality.timer`; run a night by hand with
 * `systemctl --user start emvb-quality.service`; read it with `journalctl --user -u emvb-quality`.
 */
import { existsSync, readFileSync } from "node:fs";
import { mkdir, rm, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { dirname, join, resolve } from "node:path";

const HERE = import.meta.dir;
const UNITS = ["emvb-quality.service", "emvb-quality.timer"] as const;

export type Values = {
  repo: string;
  lock: string;
  bun: string;
  flock: string;
  path: string;
  home: string;
};

/** A unit template with its @NAME@ values filled in; an unknown or missing value throws. */
export function fill(template: string, values: Values): string {
  const map: Record<string, string> = {
    REPO: values.repo,
    LOCK: values.lock,
    BUN: values.bun,
    FLOCK: values.flock,
    PATH: values.path,
    HOME: values.home,
  };
  return template.replace(/@([A-Z]+)@/g, (_, name: string) => {
    const value = map[name];
    if (!value) throw new Error(`no value for @${name}@`);
    // systemd splits ExecStart on spaces: refuse paths it would misread.
    if (/\s/.test(value)) throw new Error(`@${name}@ has a space: ${value}`);
    return value;
  });
}

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(`--${name}`);
  return i === -1 ? undefined : process.argv[i + 1];
}

const systemctl = (...args: string[]) => {
  const r = Bun.spawnSync(["systemctl", "--user", ...args], {
    stdout: "inherit",
    stderr: "inherit",
  });
  if (!r.success) throw new Error(`systemctl --user ${args.join(" ")} failed`);
};

if (import.meta.main) {
  const target = join(homedir(), ".config/systemd/user");
  if (process.argv.includes("--uninstall")) {
    Bun.spawnSync(["systemctl", "--user", "disable", "--now", "emvb-quality.timer"]);
    for (const unit of UNITS) await rm(join(target, unit), { force: true });
    systemctl("daemon-reload");
    process.stdout.write("emvb-quality timer and service removed\n");
    process.exit(0);
  }
  const repo = resolve(arg("repo") ?? join(HERE, "../../.."));
  if (!existsSync(join(repo, "scripts/verify.ts")))
    throw new Error(`${repo} is not an EmVB checkout`);
  const logs = join(dirname(repo), "logs");
  const lock = resolve(
    arg("lock") ?? (existsSync(logs) ? join(logs, "heavy.lock") : join(repo, ".verify/heavy.lock")),
  );
  const bun = Bun.which("bun");
  const flock = Bun.which("flock");
  if (!bun || !flock) throw new Error("bun and flock (util-linux) must be on PATH");
  const values: Values = {
    repo,
    lock,
    bun,
    flock,
    // The jobs need node, chromium, git and systemd-run: the installing shell's PATH.
    path: (process.env["PATH"] ?? "/usr/local/bin:/usr/bin:/bin")
      .split(":")
      .filter((dir) => dir && !/\s/.test(dir))
      .join(":"),
    home: homedir(),
  };
  const units = UNITS.map((unit) => ({
    unit,
    text: fill(readFileSync(join(HERE, unit), "utf8"), values),
  }));
  if (process.argv.includes("--dry-run")) {
    for (const { unit, text } of units) process.stdout.write(`# ${join(target, unit)}\n${text}\n`);
    process.exit(0);
  }
  await mkdir(target, { recursive: true });
  await mkdir(dirname(lock), { recursive: true });
  for (const { unit, text } of units) await writeFile(join(target, unit), text);
  systemctl("daemon-reload");
  systemctl("enable", "--now", "emvb-quality.timer");
  systemctl("list-timers", "emvb-quality.timer");
}
