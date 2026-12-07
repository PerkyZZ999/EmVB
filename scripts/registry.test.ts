import { afterAll, describe, expect, test } from "bun:test";
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { packageProblems } from "./registry-check.ts";
import {
  entryProblems,
  readRegistry,
  REGISTRY_DIR,
  registryEntry,
  registrySchemaText,
  SCHEMA_FILE,
} from "./registry.ts";

// W-1106 (D-075): one JSON file per extension in registry/, checked against the entry schema.

const ROOT = join(import.meta.dir, "..");
const files = readdirSync(REGISTRY_DIR).filter((f) => f.endsWith(".json") && f !== SCHEMA_FILE);
const read = (file: string) => readFileSync(join(REGISTRY_DIR, file), "utf8");

describe("W-1106: registry entries", () => {
  test("every registry file is a valid entry named after its package", () => {
    expect(files.length).toBeGreaterThanOrEqual(7);
    expect(files.flatMap((f) => entryProblems(f, read(f)))).toEqual([]);
    // No two entries share an extension id (readRegistry throws).
    expect(readRegistry().map((e) => e.slug)).toContain("emvb-kit-bulma");
  });

  test("registry/schema.json is what the entry schema writes", () => {
    expect(read(SCHEMA_FILE) === registrySchemaText()).toBe(true);
  });

  test("the official kits match their packages: name, id, license, EmVB range, elements", async () => {
    for (const kit of ["bulma", "carbon", "uikit", "pure", "spectrum"]) {
      const dir = join(ROOT, "examples", `emvb-ext-${kit}`);
      const pkg = (await Bun.file(join(dir, "package.json")).json()) as {
        name: string;
        license: string;
        peerDependencies: Record<string, string>;
      };
      // oxlint-disable-next-line no-await-in-loop -- five small modules
      const ext = (
        (await import(join(dir, "src/index.ts"))) as {
          default: { id: string; elements: unknown[] };
        }
      ).default;
      const entry = registryEntry.parse(JSON.parse(read(`emvb-kit-${kit}.json`)));
      expect([
        entry.kind,
        entry.package,
        entry.extensionId,
        entry.license,
        entry.emvb,
        entry.elements,
      ]).toEqual([
        "official",
        pkg.name,
        ext.id,
        pkg.license,
        pkg.peerDependencies["@perkyzz/emvb"],
        ext.elements.length,
      ]);
    }
  });

  test("daisyUI is the first community entry, reviewed at 0.2.2", () => {
    const daisy = registryEntry.parse(JSON.parse(read("emvb-daisyui.json")));
    expect(daisy).toMatchObject({
      kind: "community",
      package: "@theweekendprojects/emvb-daisyui",
      extensionId: "emvb-daisyui",
      reviewedAt: "0.2.2",
      author: { github: "minemeraj" },
    });
  });

  const base = JSON.parse(read("emvb-daisyui.json")) as Record<string, unknown>;
  const problems = (entry: Record<string, unknown>, file = "emvb-daisyui.json") =>
    entryProblems(file, JSON.stringify(entry)).join("\n");

  test("a community entry must say which version was reviewed; an official one must not", () => {
    const { reviewedAt: _reviewed, ...unsaid } = base;
    expect(problems(unsaid)).toContain("reviewedAt");
    expect(problems({ ...base, reviewedAt: "latest" })).toContain("reviewedAt");
    expect(problems({ ...base, reviewedAt: "1.2.0" })).toBe("");
    expect(problems({ ...base, kind: "official" })).toContain("reviewedAt");
  });

  test("a wrong file name, a built-in id, an unknown key or a non-https repo is refused", () => {
    expect(problems(base, "daisy.json")).toContain("name the file emvb-daisyui.json");
    expect(problems({ ...base, extensionId: "heading" })).toContain("built-in element type");
    expect(problems({ ...base, homepage: "https://x.example" })).toContain("homepage");
    expect(problems({ ...base, repository: "http://github.com/x/y" })).toContain("repository");
    expect(entryProblems("x.json", "{")).toHaveLength(1);
  });
});

describe("W-1106: the registry check loads the package like a site build", () => {
  const dir = mkdtempSync(join(tmpdir(), "emvb-registry-test-"));
  afterAll(() => rmSync(dir, { recursive: true, force: true }));
  const pack = async (kit: string) => {
    const out = join(dir, kit);
    await Bun.$`bun pm pack --destination ${out} --quiet`
      .cwd(join(ROOT, "examples", `emvb-ext-${kit}`))
      .quiet();
    return join(out, readdirSync(out).find((f) => f.endsWith(".tgz")) ?? "");
  };
  const entry = (kit: string) => registryEntry.parse(JSON.parse(read(`emvb-kit-${kit}.json`)));

  test("a packed kit passes: assets read, every element accepted", async () => {
    expect(await packageProblems(entry("uikit"), await pack("uikit"))).toEqual([]);
  }, 60_000);

  test("a build warning, a refused element and a wrong count or license fail it", async () => {
    const tarball = await pack("pure");
    // A tarball whose package.json no longer claims the extension id: EmVB ignores its CSS.
    const work = join(dir, "broken");
    await Bun.$`mkdir -p ${work} && tar -xzf ${tarball} -C ${work}`.quiet();
    const manifest = join(work, "package", "package.json");
    const pkg = JSON.parse(readFileSync(manifest, "utf8")) as Record<string, unknown>;
    writeFileSync(manifest, JSON.stringify({ ...pkg, emvb: undefined, license: "MIT" }));
    const index = join(work, "package", "src", "index.ts");
    writeFileSync(index, readFileSync(index, "utf8").replace('name: "table"', 'name: "Bad Name"'));
    const broken = join(dir, "broken.tgz");
    await Bun.$`tar -czf ${broken} -C ${work} package`.quiet();
    const found = (await packageProblems(entry("pure"), broken)).join("\n");
    expect(found).toContain("license is MIT in package.json");
    expect(found).toContain('module must belong to the package named "emvb-ext-pure"');
    expect(found).toContain("1 of 8 elements were refused");
    expect(found).toContain("it has 7 elements, the entry says 8");
  }, 60_000);

  test("the import the page shows must exist: exportName, else a default export", async () => {
    const tarball = await pack("pure");
    expect(await packageProblems({ ...entry("pure"), exportName: "nope" }, tarball)).toContain(
      "@perkyzz/emvb-kit-pure has no export named nope",
    );
  }, 60_000);
});

test("W-1106: an entry with exportName gets a named import on its page", () => {
  const page = readFileSync(join(ROOT, "site/src/pages/extensions/[slug].astro"), "utf8");
  expect(page).toContain("import { ${entry.exportName} }");
  expect(registryEntry.parse(JSON.parse(read("emvb-daisyui.json"))).exportName).toBe(
    "daisyUIExtension",
  );
});

test("W-1106: CI checks the changed entries of a pull request, with no secrets", () => {
  const ci = readFileSync(join(ROOT, ".github/workflows/ci.yml"), "utf8");
  const job = ci.slice(ci.indexOf("\n  registry:"), ci.indexOf("\n  compat-look:"));
  expect(job).toContain("if: ${{ github.event_name == 'pull_request' }}");
  expect(job).toContain(
    "git diff --name-only --diff-filter=AMR \"$BASE\" HEAD -- 'registry/*.json'",
  );
  expect(job).toContain("grep -E '^registry/[a-z0-9._-]+\\.json$'");
  expect(job).toContain("run: bun scripts/registry-check.ts $FILES");
  expect(job.includes("secrets.")).toBe(false);
});
