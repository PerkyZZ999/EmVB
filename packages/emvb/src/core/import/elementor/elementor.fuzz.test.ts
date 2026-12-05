import { describe } from "bun:test";
import { fuzz } from "../../../../test/fuzz/fuzz.ts";
import { TARGETS } from "../../../../test/fuzz/targets.ts";

describe("Elementor import fuzzing (W-1166)", () => {
  fuzz(TARGETS["elementor-import"], import.meta.path);
});
