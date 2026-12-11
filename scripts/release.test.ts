import { describe, expect, test } from "bun:test";
import { $ } from "bun";
import { join } from "node:path";
import {
  bumpText,
  cutChangelog,
  PACKAGES,
  quotesVersion,
  releaseNotes,
  VERSIONED,
} from "./release.ts";

// W-1016: the release script bumps every place that names the version, cuts the CHANGELOG and
// prints (never runs) the publish and tag commands.

const ROOT = join(import.meta.dirname, "..");
const read = (file: string) => Bun.file(join(ROOT, file)).text();
const current = (
  (await Bun.file(join(ROOT, "packages/emvb/package.json")).json()) as { version: string }
).version;

describe("W-1016: version bump", () => {
  test("every file the script bumps names the current version", async () => {
    const counts = await Promise.all(
      VERSIONED.map(async ({ file, patterns }) => [
        file,
        bumpText(await read(file), patterns, current, "9.9.9").count,
      ]),
    );
    for (const [file, count] of counts)
      expect({ file, count: Number(count) > 0 }).toEqual({ file, count: true });
  });

  test("no other tracked file quotes the current version", async () => {
    const listed = new Set(VERSIONED.map((v) => v.file));
    const files = (await $`git ls-files`.cwd(ROOT).text()).split("\n").filter(
      (f) =>
        f &&
        !listed.has(f) &&
        // use-emdash.ts and the stock sites list EmDash versions, which can equal EmVB's (both had a 1.5.0); the
        // upgrade check (W-1170) lists every past release.
        !/^(docs\/|CHANGELOG\.md$|README\.md$|bun\.lock$|scripts\/use-emdash\.ts$|scripts\/stock-smoke\/sites\.ts$|scripts\/upgrade\/|packages\/emvb-icons\/[^/]+\.json$|packages\/emvb\/test\/compat\/)/.test(
          f,
        ) &&
        /\.(ts|tsx|json|mjs|astro)$/.test(f),
    );
    const texts = await Promise.all(files.map(async (f) => [f, await read(f)] as const));
    expect(texts.filter(([, text]) => quotesVersion(text, current)).map(([f]) => f)).toEqual([]);
  });

  test("W-1084: a quoted version counts, unless the line names EmDash's own release", () => {
    expect(quotesVersion(`export const V = "9.8.7";`, "9.8.7")).toBe(true);
    expect(quotesVersion(`"search": "V = \\"9.8.7\\";"`, "9.8.7")).toBe(true);
    expect(quotesVersion(`"9.8.70"`, "9.8.7")).toBe(false);
    expect(quotesVersion(`const EMDASH_ZOD = { "9.8.7": "4.5.4" };`, "9.8.7")).toBe(false);
    expect(quotesVersion(`emdash: "9.8.7",\nconst v = "9.8.7";`, "9.8.7")).toBe(true);
  });

  test("a bump replaces versions and cross-dependencies, nothing else", () => {
    const pkg = VERSIONED.find((v) => v.file === "packages/emvb-mcp/package.json");
    const before = `"version": "1.2.3",\n"@perkyzz/emvb": "1.2.3",\n"zod": "1.2.3"`;
    // The example versions are never real ones, so a real release never quotes them.
    expect(bumpText(before, pkg?.patterns ?? [], "1.2.3", "9.8.7")).toEqual({
      text: `"version": "9.8.7",\n"@perkyzz/emvb": "9.8.7",\n"zod": "1.2.3"`,
      count: 2,
    });
  });

  test("packages publish icons, then emvb, then the kits (W-1155), then the MCP bridge", () => {
    expect(PACKAGES.map((p) => p.name)).toEqual([
      "@perkyzz/emvb-icons",
      "@perkyzz/emvb",
      "@perkyzz/emvb-kit-bulma",
      "@perkyzz/emvb-kit-carbon",
      "@perkyzz/emvb-kit-uikit",
      "@perkyzz/emvb-kit-pure",
      "@perkyzz/emvb-kit-spectrum",
      "@perkyzz/emvb-mcp",
    ]);
  });

  test("W-1155: a kit's version and its peer range on EmVB's minor move together", async () => {
    const kit = VERSIONED.find((v) => v.file === "examples/emvb-ext-bulma/package.json");
    const before = `"version": "1.2.3",\n"@perkyzz/emvb": "^1.2"`;
    expect(bumpText(before, kit?.patterns ?? [], "1.2.3", "1.3.0")).toEqual({
      text: `"version": "1.3.0",\n"@perkyzz/emvb": "^1.3"`,
      count: 2,
    });
    const minor = current.split(".").slice(0, 2).join(".");
    const peers = await Promise.all(
      VERSIONED.filter((v) => v.file.startsWith("examples/")).map(async ({ file }) => {
        const pkg = JSON.parse(await read(file)) as {
          version: string;
          peerDependencies: Record<string, string>;
        };
        return [file, pkg.version, pkg.peerDependencies["@perkyzz/emvb"]];
      }),
    );
    expect(peers).toHaveLength(5);
    for (const [file, version, peer] of peers)
      expect([file, version, peer]).toEqual([file, current, `^${minor}`]);
  });
});

describe("W-1016: CHANGELOG", () => {
  const log = [
    "# Changelog",
    "",
    "## [Unreleased]",
    "",
    "### Added",
    "",
    "- New thing.",
    "",
    "## [1.0.0] - 2026-01-01",
    "",
    "Old.",
    "",
    "[Unreleased]: https://github.com/PerkyZZ999/EmVB/compare/v1.0.0...HEAD",
    "[1.0.0]: https://github.com/PerkyZZ999/EmVB/compare/v0.9.0...v1.0.0",
    "",
  ].join("\n");

  test("Unreleased moves under a dated heading, with compare links", () => {
    const cut = cutChangelog(log, "1.0.0", "1.1.0", "2026-02-02");
    expect(cut).toContain(
      "## [Unreleased]\n\n## [1.1.0] - 2026-02-02\n\n### Added\n\n- New thing.",
    );
    expect(cut).toContain(
      "[Unreleased]: https://github.com/PerkyZZ999/EmVB/compare/v1.1.0...HEAD\n[1.1.0]: https://github.com/PerkyZZ999/EmVB/compare/v1.0.0...v1.1.0\n",
    );
    expect(() => cutChangelog(cut, "1.0.0", "1.1.0", "2026-02-02")).toThrow();
  });

  test("the release notes are that version's section only", () => {
    const cut = cutChangelog(log, "1.0.0", "1.1.0", "2026-02-02");
    expect(releaseNotes(cut, "1.1.0")).toBe("### Added\n\n- New thing.\n");
    expect(releaseNotes(cut, "1.0.0")).toBe("Old.\n");
  });

  test("the real CHANGELOG has notes for the current version", async () => {
    expect(releaseNotes(await read("CHANGELOG.md"), current).length).toBeGreaterThan(40);
  });
});
