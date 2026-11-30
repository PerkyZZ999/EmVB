/**
 * R-052 / W-044: `bun pm pack` the emvb package and assert the tarball ships
 * TypeScript source exports (no build step).
 */
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { KITS } from "./release.ts";

const ROOT = join(import.meta.dirname, "..");
const PKG = join(ROOT, "packages/emvb");

const EXPORTS = [".", "./astro", "./astro/forms", "./astro/forms/client", "./admin", "./core"];
const FILES = [
  "package/src/index.ts",
  "package/src/astro/index.ts",
  "package/src/astro/forms/index.ts",
  "package/src/astro/forms/client.ts",
  "package/src/admin/index.tsx",
];

/** The name EmVB is published under on npm (W-123). */
const PACKAGE = "@perkyzz/emvb";
/** Fields npm installs from; a `workspace:` or `catalog:` range there breaks every install. */
const DEP_FIELDS = ["dependencies", "peerDependencies", "optionalDependencies"] as const;

type PackedPackage = {
  name?: string;
  private?: boolean;
  exports?: Record<string, string | { import?: string; default?: string }>;
} & { [field in (typeof DEP_FIELDS)[number]]?: Record<string, string> };

/** Dependency ranges only a workspace understands; npm fails to install them. */
function rangeProblems(pkg: PackedPackage): string[] {
  return DEP_FIELDS.flatMap((field) =>
    Object.entries(pkg[field] ?? {})
      .filter(([, range]) => /^(workspace|catalog):/.test(range))
      .map(([dep, range]) => `${field}.${dep} uses ${range}`),
  );
}

/**
 * What is wrong with a packed package.json and tarball file list; empty when it can be published
 * as is: the right name, not private, TS source exports, no tests and no workspace-only ranges.
 */
export function packProblems(pkg: PackedPackage, names: string): string[] {
  const problems: string[] = [];
  if (pkg.name !== PACKAGE) problems.push(`expected name ${PACKAGE}, got ${pkg.name}`);
  if (pkg.private) problems.push("the package is marked private");
  problems.push(...rangeProblems(pkg));
  for (const key of EXPORTS) {
    const entry = pkg.exports?.[key];
    const path = typeof entry === "string" ? entry : (entry?.import ?? entry?.default ?? "");
    if (!path.includes(".ts")) {
      problems.push(`export ${key} must point at TypeScript source, got ${JSON.stringify(entry)}`);
    }
  }
  for (const need of FILES) if (!names.includes(need)) problems.push(`tarball missing ${need}`);
  for (const name of names.split("\n")) {
    if (/\.test\.tsx?$|\/__snapshots__\//.test(name)) problems.push(`tarball ships ${name}`);
  }
  return problems;
}

type KitPackage = PackedPackage & { version?: string; emvb?: { extension?: unknown } };

/**
 * W-1155: what is wrong with a packed kit, given the extension its source exports: the kit's npm
 * name, publishable, its entry and every file the extension reads (css, runtime) in the tarball,
 * the extension id claimed in package.json (EmVB ignores the kit's css otherwise), no tests.
 */
export function kitProblems(
  name: string,
  pkg: KitPackage,
  names: string,
  ext: { id: string; css?: string; runtime?: string },
): string[] {
  const problems: string[] = [];
  if (pkg.name !== name) problems.push(`expected name ${name}, got ${pkg.name}`);
  if (pkg.private) problems.push(`${name} is marked private`);
  problems.push(...rangeProblems(pkg));
  if (pkg.emvb?.extension !== ext.id) {
    problems.push(`${name}: package.json must set "emvb": { "extension": "${ext.id}" }`);
  }
  const entry = pkg.exports?.["."];
  const entryFile = typeof entry === "string" ? entry : (entry?.import ?? entry?.default ?? "");
  const files = names.split("\n");
  const need = [
    entryFile,
    "./README.md",
    ...[ext.css, ext.runtime].map((f) => f && `./src/${f.slice(2)}`),
  ];
  for (const file of need) {
    if (file && !files.includes(`package/${file.slice(2)}`))
      problems.push(`${name}: tarball missing ${file}`);
  }
  for (const file of files) {
    if (/\.test\.tsx?$/.test(file)) problems.push(`${name}: tarball ships ${file}`);
  }
  return problems;
}

async function run(cmd: string[], cwd?: string) {
  const child = Bun.spawn(cmd, { cwd, stdout: "pipe", stderr: "pipe" });
  const [out, err, code] = await Promise.all([
    new Response(child.stdout).text(),
    new Response(child.stderr).text(),
    child.exited,
  ]);
  if (code !== 0)
    throw new Error(`${cmd.slice(0, 3).join(" ")} failed (exit ${code})\n${out}${err}`);
  return out;
}

/** Packs the emvb package and returns what is wrong with the tarball; empty when it can be published. */
export async function packSmoke(): Promise<string[]> {
  const staging = await mkdtemp(join(tmpdir(), "emvb-pack-"));
  try {
    await run(["bun", "pm", "pack", "--destination", staging], PKG);
    const listing = await Array.fromAsync(
      new Bun.Glob("*.tgz").scan({ cwd: staging, absolute: true }),
    );
    const tarball = listing[0];
    if (!tarball) throw new Error(`No tarball in ${staging}`);
    const pkg = JSON.parse(
      await run(["tar", "-xOf", tarball, "package/package.json"]),
    ) as PackedPackage;
    return packProblems(pkg, await run(["tar", "-tzf", tarball]));
  } finally {
    await rm(staging, { recursive: true, force: true });
  }
}

/** Packs each kit and returns what is wrong with the tarballs; empty when they can be published. */
export async function kitPackSmoke(): Promise<string[]> {
  const staging = await mkdtemp(join(tmpdir(), "emvb-kit-pack-"));
  try {
    const problems = await Promise.all(
      KITS.map(async (kit) => {
        const dir = join(ROOT, kit.dir);
        const out = join(staging, kit.dir.split("/").at(-1) ?? "kit");
        await run(["bun", "pm", "pack", "--destination", out, "--quiet"], dir);
        const [tarball] = await Array.fromAsync(
          new Bun.Glob("*.tgz").scan({ cwd: out, absolute: true }),
        );
        if (!tarball) return [`${kit.name}: no tarball`];
        const pkg = JSON.parse(await run(["tar", "-xOf", tarball, "package/package.json"]));
        const ext = ((await import(join(dir, "src/index.ts"))) as { default: { id: string } })
          .default;
        return kitProblems(kit.name, pkg as KitPackage, await run(["tar", "-tzf", tarball]), ext);
      }),
    );
    return problems.flat();
  } finally {
    await rm(staging, { recursive: true, force: true });
  }
}

async function main() {
  const problems = [...(await packSmoke()), ...(await kitPackSmoke())];
  if (problems.length > 0) throw new Error(problems.join("\n"));
  process.stdout.write(
    "pack-smoke ok: the tarballs export TS source and the kits ship their files\n",
  );
}

if (import.meta.main) {
  try {
    await main();
  } catch (error) {
    process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
    process.exit(1);
  }
}
