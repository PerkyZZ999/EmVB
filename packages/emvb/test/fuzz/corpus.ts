import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

/**
 * The regression corpus (W-1166): every shrunk failure a fuzzer found, one JSON file each in
 * `test/corpus/<target>/`, replayed on every run by `corpus-replay.test.ts`. Node and Bun.
 */

export const CORPUS_DIR = join(import.meta.dirname, "../corpus");

/** Functions (an extension's `render`) can't be JSON: saved as this marker, read back as a stub. */
const FUNCTION = "$function";
const save = (_key: string, value: unknown) => (typeof value === "function" ? FUNCTION : value);
const revive = (_key: string, value: unknown) =>
  value === FUNCTION ? () => ({ type: "heading", props: { text: "x" } }) : value;

export type CorpusEntry = {
  target: string;
  /** What found it and what it broke, for the reader. */
  found: string;
  input: unknown;
};

/** Every entry of one target, or of all targets, with its file name. */
export function corpusEntries(target?: string): (CorpusEntry & { file: string })[] {
  if (!existsSync(CORPUS_DIR)) return [];
  const dirs = target
    ? [target]
    : readdirSync(CORPUS_DIR, { withFileTypes: true })
        .filter((d) => d.isDirectory())
        .map((d) => d.name);
  return dirs.flatMap((dir) => {
    const folder = join(CORPUS_DIR, dir);
    if (!existsSync(folder)) return [];
    return readdirSync(folder)
      .filter((f) => f.endsWith(".json"))
      .toSorted()
      .map((f) =>
        Object.assign(JSON.parse(readFileSync(join(folder, f), "utf8"), revive) as CorpusEntry, {
          file: join(dir, f),
        }),
      );
  });
}

/**
 * Saves a failing input as `test/corpus/<target>/<hash>.json` and returns its path; undefined
 * when saving is off (`EMVB_FUZZ_SAVE=0`, set by the seeded bugs so a mutation run leaves no file).
 */
export function saveCorpusEntry(entry: CorpusEntry): string | undefined {
  if (process.env["EMVB_FUZZ_SAVE"] === "0") return undefined;
  const text = `${JSON.stringify(entry, save, 2)}\n`;
  const hash = createHash("sha256")
    .update(JSON.stringify(entry.input, save) ?? "")
    .digest("hex");
  const folder = join(CORPUS_DIR, entry.target);
  mkdirSync(folder, { recursive: true });
  const file = join(folder, `${hash.slice(0, 12)}.json`);
  writeFileSync(file, text);
  return file;
}
