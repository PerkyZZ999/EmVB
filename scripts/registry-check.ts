/**
 * W-1106 (D-075): checks Extension Registry entries against their published package, as CI does
 * on a pull request that adds or changes one.
 *
 *   bun scripts/registry-check.ts registry/<entry>.json ... [--tarball <file.tgz>]
 *
 * For each entry: the entry is valid (scripts/registry.ts), then `npm pack <package>@<version>`
 * (the reviewed version, else the latest), and the package is loaded through `emvb({ extensions })`
 * with the same checks a site build runs. Any build warning, a refused element, panel or source, or
 * a name, id, license or element count that differs from the entry fails the check.
 * `--tarball` checks a local tarball instead of npm (one entry only; the tests use it).
 *
 * This imports the extension, so its code runs: CI runs it on `pull_request` with a read-only
 * token and no secrets, and `npm install` runs no install scripts.
 */
import { mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";
import { emvb } from "../packages/emvb/src/index.ts";
import { clearExtensions } from "../packages/emvb/src/core/extensions/index.ts";
import { entryProblems, registryEntry, type RegistryEntry } from "./registry.ts";

const ROOT = join(import.meta.dir, "..");

async function run(cmd: string[], cwd: string): Promise<string> {
  const child = Bun.spawn(cmd, { cwd, stdout: "pipe", stderr: "pipe" });
  const [out, err, code] = await Promise.all([
    new Response(child.stdout).text(),
    new Response(child.stderr).text(),
    child.exited,
  ]);
  if (code !== 0) throw new Error(`${cmd.join(" ")} failed (exit ${code})\n${out}${err}`);
  return out;
}

type Packed = {
  name?: string;
  license?: string;
  dependencies?: Record<string, string>;
};

/** Unpacks the tarball as `<site>/node_modules/<package>`, with EmVB from this checkout. */
async function install(site: string, tarball: string, name: string): Promise<Packed> {
  const dir = join(site, "node_modules", name);
  mkdirSync(dir, { recursive: true });
  await run(["tar", "-xzf", tarball, "-C", dir, "--strip-components=1"], site);
  const pkg = JSON.parse(readFileSync(join(dir, "package.json"), "utf8")) as Packed;
  if (Object.keys(pkg.dependencies ?? {}).length > 0) {
    await run(
      [
        "npm",
        "install",
        "--omit=dev",
        "--omit=peer",
        "--ignore-scripts",
        "--no-audit",
        "--no-fund",
      ],
      dir,
    );
  }
  mkdirSync(join(site, "node_modules", "@perkyzz"), { recursive: true });
  rmSync(join(site, "node_modules", "@perkyzz", "emvb"), { recursive: true, force: true });
  symlinkSync(join(ROOT, "packages", "emvb"), join(site, "node_modules", "@perkyzz", "emvb"));
  return pkg;
}

type Live = {
  id?: unknown;
  extensionApi?: unknown;
  elements?: unknown[];
  panels?: unknown[];
  sources?: unknown[];
};

/** What is wrong with a published extension for its registry entry; empty when it passes. */
export async function packageProblems(entry: RegistryEntry, tarball: string): Promise<string[]> {
  const name = entry.package;
  if (!name) return [];
  const site = mkdtempSync(join(tmpdir(), "emvb-registry-"));
  const cwd = process.cwd();
  // oxlint-disable-next-line no-console -- emvb() reports build problems through console.warn
  const warn = console.warn;
  const problems: string[] = [];
  try {
    const pkg = await install(site, tarball, name);
    if (pkg.name !== name) problems.push(`the tarball is ${pkg.name}, not ${name}`);
    if (pkg.license !== entry.license) {
      problems.push(`license is ${pkg.license} in package.json, ${entry.license} in the entry`);
    }
    const mod = (await import(Bun.resolveSync(name, site))) as Record<string, unknown>;
    // The page shows `import { exportName }` when it is set, else a default import: check that one.
    const shown = entry.exportName ? mod[entry.exportName] : mod["default"];
    if (entry.exportName && shown === undefined) {
      problems.push(`${name} has no export named ${entry.exportName}`);
    } else if (!entry.exportName && shown === undefined) {
      problems.push(`${name} has no default export; set exportName to its named export`);
    }
    const ext = [shown, mod["default"], ...Object.values(mod)].find(
      (value): value is Live =>
        !!value && typeof value === "object" && (value as Live).extensionApi !== undefined,
    );
    if (!ext) return [...problems, `${name} exports no extension (defineExtension)`];
    if (ext.id !== entry.extensionId) {
      problems.push(`the extension id is ${String(ext.id)}, the entry says ${entry.extensionId}`);
    }
    const warnings: string[] = [];
    // oxlint-disable-next-line no-console -- emvb() reports build problems through console.warn
    console.warn = (...args: unknown[]) => warnings.push(args.map(String).join(" "));
    // The same checks a site build runs, from the site folder (it writes its server entry there).
    process.chdir(site);
    clearExtensions();
    const options = emvb({ extensions: [ext as never] }).options as {
      extensions?: { id: string; elements: unknown[]; panels: unknown[]; sources: unknown[] }[];
    };
    problems.push(...warnings);
    const manifest = options.extensions?.find((m) => m.id === ext.id);
    if (!manifest) return [...problems, `emvb({ extensions }) refused ${name}`];
    for (const part of ["elements", "panels", "sources"] as const) {
      const declared = ext[part]?.length ?? 0;
      if (manifest[part].length !== declared) {
        problems.push(`${declared - manifest[part].length} of ${declared} ${part} were refused`);
      }
    }
    if (entry.elements !== undefined && entry.elements !== manifest.elements.length) {
      problems.push(
        `it has ${manifest.elements.length} elements, the entry says ${entry.elements}`,
      );
    }
    return problems;
  } finally {
    // oxlint-disable-next-line no-console -- emvb() reports build problems through console.warn
    console.warn = warn;
    process.chdir(cwd);
    clearExtensions();
    rmSync(site, { recursive: true, force: true });
  }
}

/** `npm pack`s the version to check: the reviewed one for community entries, else the latest. */
async function packFromNpm(entry: RegistryEntry, dir: string): Promise<string> {
  const version = entry.kind === "community" && entry.reviewedAt ? entry.reviewedAt : "latest";
  const out = await run(
    ["npm", "pack", `${entry.package}@${version}`, "--pack-destination", dir],
    dir,
  );
  return join(dir, out.trim().split("\n").at(-1) ?? "");
}

if (import.meta.main) {
  const args = process.argv.slice(2);
  const at = args.indexOf("--tarball");
  const tarball = at === -1 ? undefined : args[at + 1];
  const files = args.filter((a, i) => a !== "--tarball" && (at === -1 || i !== at + 1));
  if (files.length === 0 || (tarball && files.length > 1)) {
    throw new Error("usage: bun scripts/registry-check.ts registry/<entry>.json ... [--tarball t]");
  }
  let failed = false;
  for (const file of files) {
    const text = readFileSync(file, "utf8");
    // oxlint-disable-next-line no-await-in-loop -- one entry at a time: each changes the cwd
    const problems = entryProblems(basename(file), text);
    if (problems.length === 0) {
      const entry = registryEntry.parse(JSON.parse(text));
      if (!entry.package) {
        process.stdout.write(`skip ${file}: not on npm (an example to copy)\n`);
        continue;
      }
      const dir = mkdtempSync(join(tmpdir(), "emvb-registry-pack-"));
      try {
        // oxlint-disable-next-line no-await-in-loop -- one entry at a time: each changes the cwd
        const packed = tarball ?? (await packFromNpm(entry, dir));
        // oxlint-disable-next-line no-await-in-loop -- same
        problems.push(...(await packageProblems(entry, packed)));
      } finally {
        rmSync(dir, { recursive: true, force: true });
      }
    }
    failed ||= problems.length > 0;
    process.stdout.write(
      problems.length === 0
        ? `ok   ${file}\n`
        : `FAIL ${file}\n${problems.map((p) => `  - ${p}\n`).join("")}`,
    );
  }
  process.exit(failed ? 1 : 0);
}
