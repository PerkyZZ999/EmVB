/**
 * W-1181: supply chain checks for a release.
 *
 *   bun scripts/quality/sbom.ts [--out <dir>] [--no-pack]
 *
 * 1. Reproducible tarballs: copies the checkout's files (tracked and untracked, nothing ignored)
 *    into two clean folders, packs every published package (scripts/release.ts PACKAGES, kits
 *    included) in each, and compares their sha512: a difference means a pack embeds the time,
 *    the machine or the folder, and fails.
 * 2. A CycloneDX 1.6 SBOM (`<out>/sbom.cdx.json`): every package in bun.lock with its version,
 *    purl, sha512 and licence (from its installed package.json), marked `runtime` (what installing
 *    the published packages pulls in), `bundled` (dev packages whose files ship inside ours: the
 *    icon sets) or `dev`; plus the tarballs with their sha512.
 * 3. Licence allowlist on runtime and bundled packages (LICENCE_ALLOWLIST; an `OR` needs one
 *    allowed licence, an `AND` all), and the Remix Icon rule (D-052): remixicon stays below 4.9,
 *    whose licence forbids redistribution inside an icon library.
 *
 * Exits 1 on any problem. `--no-pack` skips 1 (and leaves the tarballs out of the SBOM).
 */
import { randomUUID } from "node:crypto";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { cp, mkdir, mkdtemp, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { PACKAGES } from "../release.ts";

const ROOT = join(import.meta.dir, "../..");

export const LICENCE_ALLOWLIST = new Set([
  "MIT",
  "ISC",
  "Apache-2.0",
  "BSD-2-Clause",
  "BSD-3-Clause",
  "0BSD",
  "CC0-1.0",
  "CC-BY-4.0",
  "OFL-1.1",
  "BlueOak-1.0.0",
  "Unlicense",
]);

/** Dev dependencies whose files we ship (scripts/build-icon-sets.ts copies their icons). */
export const BUNDLED = [
  "remixicon",
  "lucide-static",
  "@tabler/icons",
  "@fortawesome/fontawesome-free",
];

/** D-052: Remix Icon 4.9+ is under the Remix Icon License v1.0. */
export const REMIX_MAX_EXCLUSIVE = [4, 9, 0] as const;

/** One bun.lock entry: [name@version, registry, info, integrity]; workspaces have only the first. */
type LockEntry = [string, string?, LockInfo?, string?];
type LockInfo = {
  dependencies?: Record<string, string>;
  optionalDependencies?: Record<string, string>;
};
export type Lock = { packages: Record<string, LockEntry> };

export const readLock = (root = ROOT): Lock =>
  Bun.JSONC.parse(readFileSync(join(root, "bun.lock"), "utf8")) as Lock;

export function splitSpec(spec: string): { name: string; version: string } {
  const at = spec.lastIndexOf("@");
  return { name: spec.slice(0, at), version: spec.slice(at + 1) };
}

/**
 * bun.lock's resolution: a dependency of the package at key `from` is the nearest key
 * `<ancestor>/<dep>`, walking up from `from` to the top level.
 */
export function resolveKey(lock: Lock, from: string, dep: string): string | undefined {
  // The key's package names: a scoped name keeps its two slash-separated parts together.
  const parts: string[] = [];
  for (const piece of from ? from.split("/") : []) {
    const last = parts.at(-1);
    if (last?.startsWith("@") && !last.includes("/")) parts[parts.length - 1] = `${last}/${piece}`;
    else parts.push(piece);
  }
  for (let i = parts.length; i >= 0; i--) {
    const prefix = parts.slice(0, i).join("/");
    const key = prefix ? `${prefix}/${dep}` : dep;
    if (lock.packages[key]) return key;
  }
  return undefined;
}

/** Lock keys of everything installing these packages pulls in (dependencies and optional ones). */
export function closure(lock: Lock, roots: readonly string[]): Set<string> {
  const seen = new Set<string>();
  const queue = [...roots];
  while (queue.length > 0) {
    const key = queue.pop() as string;
    if (seen.has(key) || !lock.packages[key]) continue;
    seen.add(key);
    const info = lock.packages[key]?.[2] ?? {};
    for (const dep of Object.keys({ ...info.dependencies, ...info.optionalDependencies })) {
      const found = resolveKey(lock, key, dep);
      if (found) queue.push(found);
    }
  }
  return seen;
}

/** Whether an SPDX expression is allowed: `A OR B` needs one, `A AND B` both (no nesting beyond). */
export function licenceAllowed(expression: string): boolean {
  const e = expression.trim().replace(/^\((.*)\)$/, "$1");
  if (/ OR /i.test(e)) return e.split(/ OR /i).some(licenceAllowed);
  if (/ AND /i.test(e)) return e.split(/ AND /i).every(licenceAllowed);
  return LICENCE_ALLOWLIST.has(e.replace(/[()]/g, "").trim());
}

export function remixProblem(lock: Lock): string | undefined {
  for (const entry of Object.values(lock.packages)) {
    const { name, version } = splitSpec(entry[0]);
    if (name !== "remixicon") continue;
    const v = version.split(".").map(Number);
    const [a = 0, b = 0, c = 0] = v;
    const [x, y, z] = REMIX_MAX_EXCLUSIVE;
    if (a > x || (a === x && (b > y || (b === y && c >= z))))
      return `remixicon ${version}: 4.9 and later forbid redistribution inside an icon library (D-052); stay on 4.8`;
  }
  return undefined;
}

/** The licence an installed package declares, from Bun's store; undefined when not installed. */
export function installedLicence(root: string, name: string, version: string): string | undefined {
  const store = join(root, "node_modules/.bun");
  const prefix = `${name.replace("/", "+")}@${version}`;
  const dir = existsSync(store)
    ? readdirSync(store).find((d) => d === prefix || d.startsWith(`${prefix}+`))
    : undefined;
  const file = dir ? join(store, dir, "node_modules", name, "package.json") : undefined;
  if (!file || !existsSync(file)) return undefined;
  const pkg = JSON.parse(readFileSync(file, "utf8")) as {
    license?: string | { type?: string };
    licenses?: { type?: string }[];
  };
  if (typeof pkg.license === "string") return pkg.license;
  if (pkg.license?.type) return pkg.license.type;
  const list = pkg.licenses?.map((l) => l.type).filter(Boolean);
  return list?.length ? list.join(" OR ") : "UNKNOWN";
}

const purl = (name: string, version: string) =>
  `pkg:npm/${name.startsWith("@") ? `%40${name.slice(1)}` : name}@${version}`;
const sha512Hex = (integrity?: string) =>
  integrity?.startsWith("sha512-")
    ? Buffer.from(integrity.slice(7), "base64").toString("hex")
    : undefined;

export type Tarball = { name: string; version: string; file: string; sha512: string };

export function buildSbom(lock: Lock, root: string, tarballs: readonly Tarball[]) {
  const published = new Set<string>(PACKAGES.map((p) => p.name));
  const runtimeRoots = Object.entries(lock.packages)
    .filter(([key]) => published.has(key))
    .flatMap(([key, entry]) => {
      // A workspace entry has no info: read its package.json's dependencies.
      const dir = entry[0].split("@workspace:")[1];
      const pkg = dir
        ? (JSON.parse(readFileSync(join(root, dir, "package.json"), "utf8")) as {
            dependencies?: Record<string, string>;
          })
        : {};
      return Object.keys(pkg.dependencies ?? {}).map((d) => resolveKey(lock, key, d) ?? d);
    });
  const runtime = closure(lock, runtimeRoots);
  const bundled = new Set(BUNDLED.filter((b) => lock.packages[b]));
  const components = [];
  const problems: string[] = [];
  const unchecked: string[] = [];
  for (const [key, entry] of Object.entries(lock.packages).toSorted(([a], [b]) =>
    a.localeCompare(b),
  )) {
    if (entry[0].includes("@workspace:")) continue;
    const { name, version } = splitSpec(entry[0]);
    const role = runtime.has(key) ? "runtime" : bundled.has(key) ? "bundled" : "dev";
    const licence = installedLicence(root, name, version);
    if (role !== "dev") {
      if (licence === undefined) unchecked.push(`${name}@${version}`);
      else if (!licenceAllowed(licence))
        problems.push(`${name}@${version} (${role}): licence ${licence} is not on the allowlist`);
    }
    const hash = sha512Hex(entry[3]);
    components.push({
      type: "library",
      "bom-ref": `${purl(name, version)}#${key}`,
      name,
      version,
      purl: purl(name, version),
      scope: role === "dev" ? "excluded" : "required",
      ...(hash ? { hashes: [{ alg: "SHA-512", content: hash }] } : {}),
      ...(licence ? { licenses: [{ expression: licence }] } : {}),
      properties: [{ name: "emvb:role", value: role }],
    });
  }
  for (const t of tarballs) {
    components.push({
      type: "library",
      "bom-ref": `${purl(t.name, t.version)}#tarball`,
      name: t.name,
      version: t.version,
      purl: purl(t.name, t.version),
      scope: "required",
      hashes: [{ alg: "SHA-512", content: t.sha512 }],
      properties: [
        { name: "emvb:role", value: "published" },
        { name: "emvb:file", value: t.file },
      ],
    });
  }
  const remix = remixProblem(lock);
  if (remix) problems.push(remix);
  const version = (
    JSON.parse(readFileSync(join(root, "packages/emvb/package.json"), "utf8")) as {
      version: string;
    }
  ).version;
  const sbom = {
    bomFormat: "CycloneDX",
    specVersion: "1.6",
    serialNumber: `urn:uuid:${randomUUID()}`,
    version: 1,
    metadata: {
      timestamp: new Date().toISOString(),
      tools: { components: [{ type: "application", name: "emvb scripts/quality/sbom.ts" }] },
      component: { type: "application", name: "emvb", version },
    },
    components,
  };
  return { sbom, problems, unchecked, counts: { runtime: runtime.size, bundled: bundled.size } };
}

async function sh(command: string[], cwd: string): Promise<string> {
  const proc = Bun.spawn(command, { cwd, stdout: "pipe", stderr: "pipe" });
  const [out, err] = await Promise.all([
    new Response(proc.stdout).text(),
    new Response(proc.stderr).text(),
  ]);
  if ((await proc.exited) !== 0) throw new Error(`${command.join(" ")} failed in ${cwd}: ${err}`);
  return out;
}

/** The checkout's files (tracked and untracked, nothing ignored) in a new folder, with its installs. */
async function cleanCopy(root: string, into: string) {
  const files = (
    await sh(["git", "ls-files", "-z", "--cached", "--others", "--exclude-standard"], root)
  )
    .split("\0")
    .filter((f) => f && existsSync(join(root, f)));
  await Promise.all(
    files.map(async (f) => {
      await mkdir(dirname(join(into, f)), { recursive: true });
      await cp(join(root, f), join(into, f), { verbatimSymlinks: true });
    }),
  );
  // Installs are not part of the pack's input; link them so prepack builds resolve.
  await symlink(join(root, "node_modules"), join(into, "node_modules"));
  for (const p of PACKAGES) {
    const nm = join(root, p.dir, "node_modules");
    if (existsSync(nm))
      await cp(nm, join(into, p.dir, "node_modules"), { recursive: true, verbatimSymlinks: true });
  }
}

async function packAll(dir: string, out: string): Promise<Tarball[]> {
  await mkdir(out, { recursive: true });
  const tarballs: Tarball[] = [];
  for (const p of PACKAGES) {
    // oxlint-disable-next-line no-await-in-loop -- prepack builds share dist folders
    await sh(["bun", "pm", "pack", "--destination", out, "--quiet"], join(dir, p.dir));
    const version = // oxlint-disable-next-line no-await-in-loop -- same
      ((await Bun.file(join(dir, p.dir, "package.json")).json()) as { version: string }).version;
    const file = `${p.name.replace("@", "").replace("/", "-")}-${version}.tgz`;
    const hasher = new Bun.CryptoHasher("sha512");
    // oxlint-disable-next-line no-await-in-loop -- same
    hasher.update(await Bun.file(join(out, file)).arrayBuffer());
    tarballs.push({ name: p.name, version, file, sha512: hasher.digest("hex") });
  }
  return tarballs;
}

/** Packs twice from two clean copies made at different times; differing tarballs are problems. */
export async function reproducible(root: string, out: string) {
  const work = await mkdtemp(join(tmpdir(), "emvb-pack-"));
  try {
    const runs: Tarball[][] = [];
    for (const name of ["a", "b"]) {
      if (name === "b") await Bun.sleep(1100); // a second apart: a time stamp would differ
      const dir = join(work, name);
      // oxlint-disable-next-line no-await-in-loop -- one copy at a time
      await cleanCopy(root, dir);
      // oxlint-disable-next-line no-await-in-loop -- same
      runs.push(await packAll(dir, join(out, `pack-${name}`)));
    }
    const [a = [], b = []] = runs;
    const problems = a
      .filter((t, i) => t.sha512 !== b[i]?.sha512)
      .map((t) => `${t.file}: not reproducible (two clean packs differ in sha512)`);
    return { tarballs: a, problems };
  } finally {
    await rm(work, { recursive: true, force: true });
  }
}

const print = (line: string) => process.stdout.write(`${line}\n`);

if (import.meta.main) {
  const i = process.argv.indexOf("--out");
  const out = resolve(i === -1 ? join(ROOT, ".verify", "sbom") : (process.argv[i + 1] ?? "."));
  await mkdir(out, { recursive: true });
  const packed = process.argv.includes("--no-pack")
    ? { tarballs: [], problems: [] }
    : await reproducible(ROOT, out);
  for (const t of packed.tarballs) print(`packed ${t.file} sha512 ${t.sha512.slice(0, 16)}…`);
  const { sbom, problems, unchecked, counts } = buildSbom(readLock(), ROOT, packed.tarballs);
  await writeFile(join(out, "sbom.cdx.json"), `${JSON.stringify(sbom, null, 2)}\n`);
  const all = [...packed.problems, ...problems];
  for (const p of all) print(`problem: ${p}`);
  if (unchecked.length > 0)
    print(`not installed here (licence unchecked): ${unchecked.join(", ")}`);
  print(
    `sbom: ${sbom.components.length} components (${counts.runtime} runtime, ${counts.bundled} bundled, ${packed.tarballs.length} tarballs) in ${join(out, "sbom.cdx.json")}; ${all.length} problems`,
  );
  process.exit(all.length === 0 ? 0 : 1);
}
