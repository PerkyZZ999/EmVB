import { describe } from "bun:test";
import { fuzz } from "../../../../test/fuzz/fuzz.ts";
import { TARGETS } from "../../../../test/fuzz/targets.ts";

describe("HTML and Gutenberg import fuzzing (W-1166)", () => {
  fuzz(TARGETS["html-import"], import.meta.path);
});
