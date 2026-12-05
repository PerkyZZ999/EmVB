import { describe, expect, test } from "bun:test";
import { readdirSync } from "node:fs";
import { CORPUS_DIR, corpusEntries } from "./corpus.ts";
import { type FuzzTarget, TARGETS } from "./targets.ts";

/** Targets that replay their own corpus because they need a test runtime (`test/server`). */
const RUNTIME_TARGETS = new Set(["mcp-input"]);

describe("fuzz regression corpus (W-1166)", () => {
  test("every corpus folder belongs to a target", () => {
    const folders = readdirSync(CORPUS_DIR, { withFileTypes: true })
      .filter((d) => d.isDirectory())
      .map((d) => d.name);
    expect(folders.filter((f) => !(f in TARGETS) && !RUNTIME_TARGETS.has(f))).toEqual([]);
  });

  for (const name of Object.keys(TARGETS)) {
    test(`${name}: every saved input still passes`, async () => {
      const failed: string[] = [];
      for (const entry of corpusEntries(name)) {
        try {
          // oxlint-disable-next-line no-await-in-loop -- one input at a time, as the fuzzer ran them
          await (TARGETS as Record<string, FuzzTarget>)[name]?.run(entry.input);
        } catch (error) {
          failed.push(`${entry.file} (${entry.found}): ${(error as Error).message}`);
        }
      }
      expect(failed).toEqual([]);
    });
  }
});
