/**
 * W-1106 (D-075): the Extension Registry, one JSON file per extension in registry/. This module is
 * the entry schema (registry/schema.json is written from it), used by the unit test, the site build
 * and scripts/registry-check.ts.
 *
 *   bun scripts/registry.ts          writes registry/schema.json
 *   bun scripts/registry.ts --check  fails when registry/schema.json or an entry is out of date
 */
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { z } from "zod";
import { extensionIdIssue } from "../packages/emvb/src/core/extensions/index.ts";

// `import.meta.dir` is Bun-only; the site dev server loads this through Vite, which lacks it.
export const REGISTRY_DIR = fileURLToPath(new URL("../registry", import.meta.url));
export const SCHEMA_FILE = "schema.json";

const SEMVER = /^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/;
const NPM_NAME = /^(?:@[a-z0-9][a-z0-9._-]*\/)?[a-z0-9][a-z0-9._-]*$/;

const common = {
  $schema: z.string().optional(),
  name: z.string().min(1).max(60).describe("The name shown on emvb.dev, e.g. Bulma."),
  package: z
    .string()
    .max(214)
    .regex(NPM_NAME)
    .nullable()
    .describe("The npm package; null for an example you copy from its repository."),
  extensionId: z
    .string()
    .regex(/^[a-z][a-z0-9-]{0,63}$/)
    .refine((id) => !extensionIdIssue(id), "collides with a built-in element type")
    .describe("The id in defineExtension({ id }); stored in pages as ext:<id>/<element>."),
  author: z
    .object({
      name: z.string().min(1).max(100),
      github: z
        .string()
        .regex(/^[A-Za-z0-9](?:[A-Za-z0-9-]{0,38})$/)
        .optional()
        .describe("GitHub user name, without the @."),
    })
    .strict(),
  repository: z.url({ protocol: /^https$/ }).describe("The source repository (https)."),
  license: z.string().min(1).max(100).describe("SPDX license expression, as in package.json."),
  description: z.string().min(1).max(300),
  emvb: z
    .string()
    .regex(/^[\d^~<>=|.\sx*-]*\d[\d^~<>=|.\sx*-]*$/)
    .describe("The EmVB versions it works with, as a semver range, e.g. ^1.6."),
  elements: z.int().min(1).max(1000).optional().describe("How many elements it adds."),
  exportName: z
    .string()
    .regex(/^[A-Za-z_$][\w$]{0,63}$/)
    .optional()
    .describe("The named export to import, when the package has no default export."),
};

export const registryEntry = z.discriminatedUnion("kind", [
  z
    .object({
      ...common,
      kind: z.literal("official").describe("Built and checked in EmVB's repo."),
    })
    .strict(),
  z
    .object({
      ...common,
      kind: z.literal("community"),
      reviewedAt: z
        .string()
        .regex(SEMVER)
        .nullable()
        .describe("The version EmVB's maintainers reviewed; null until the review is done."),
    })
    .strict(),
]);

export type RegistryEntry = z.infer<typeof registryEntry>;

/** The URL slug and file name of an entry: its unscoped npm name, else its extension id. */
export const entrySlug = (entry: RegistryEntry): string =>
  entry.package?.replace(/^@[^/]+\//, "") ?? entry.extensionId;

export const registrySchemaText = (): string =>
  `${JSON.stringify(
    {
      ...z.toJSONSchema(registryEntry, { io: "input", unrepresentable: "any" }),
      title: "EmVB Extension Registry entry",
    },
    null,
    2,
  )}\n`;

/** The variable a site imports the extension as: `bulma`, `daisyui`, `hello`. */
export const importName = (slug: string): string =>
  slug
    .replace(/^emvb-(?:kit-|ext-)?/, "")
    .replace(/-([a-z0-9])/g, (_, c: string) => c.toUpperCase())
    .replace(/^[^a-z]+/, "") || "extension";

/** What a community page says about review (D-075). */
export function reviewNote(entry: RegistryEntry): string | undefined {
  if (entry.kind !== "community") return undefined;
  return entry.reviewedAt
    ? `Reviewed by EmVB's maintainers at version ${entry.reviewedAt}. Later versions are listed without another review.`
    : "Review pending: EmVB's maintainers have not reviewed any version of this package yet.";
}

/** What is wrong with one registry file (its name and text); empty when it is a valid entry. */
export function entryProblems(file: string, text: string): string[] {
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch (error) {
    return [`${file}: not JSON (${error instanceof Error ? error.message : String(error)})`];
  }
  const parsed = registryEntry.safeParse(json);
  if (!parsed.success) {
    return parsed.error.issues.map((i) => `${file}: ${i.path.join(".") || "entry"} ${i.message}`);
  }
  const slug = entrySlug(parsed.data);
  return file === `${slug}.json` ? [] : [`${file}: name the file ${slug}.json`];
}

/** Every entry in registry/ with its slug; throws on an invalid entry or a repeated extension id. */
export function readRegistry(dir = REGISTRY_DIR): (RegistryEntry & { slug: string })[] {
  const files = readdirSync(dir).filter((f) => f.endsWith(".json") && f !== SCHEMA_FILE);
  const problems = files.flatMap((f) => entryProblems(f, readFileSync(join(dir, f), "utf8")));
  if (problems.length > 0) throw new Error(`Invalid registry entries:\n${problems.join("\n")}`);
  const entries = files.map((f) => {
    const entry = registryEntry.parse(JSON.parse(readFileSync(join(dir, f), "utf8")));
    return Object.assign(entry, { slug: entrySlug(entry) });
  });
  const ids = entries.map((e) => e.extensionId);
  const dup = ids.find((id, i) => ids.indexOf(id) !== i);
  if (dup) throw new Error(`Two registry entries use the extension id ${dup}`);
  return entries;
}

if (import.meta.main) {
  const path = join(REGISTRY_DIR, SCHEMA_FILE);
  if (process.argv.includes("--check")) {
    readRegistry();
    if (readFileSync(path, "utf8") !== registrySchemaText()) {
      process.stderr.write("registry/schema.json is out of date: run bun scripts/registry.ts\n");
      process.exit(1);
    }
    process.stdout.write("registry entries and schema are valid\n");
  } else {
    writeFileSync(path, registrySchemaText());
    process.stdout.write("wrote registry/schema.json\n");
  }
}
