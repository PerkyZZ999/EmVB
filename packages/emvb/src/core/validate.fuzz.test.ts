import { describe } from "bun:test";
import { fuzz } from "../../test/fuzz/fuzz.ts";
import { TARGETS } from "../../test/fuzz/targets.ts";

describe("validateLayout fuzzing: oversized, deep, wide, prototype keys (W-1166)", () => {
  fuzz(TARGETS.validate, import.meta.path);
});
