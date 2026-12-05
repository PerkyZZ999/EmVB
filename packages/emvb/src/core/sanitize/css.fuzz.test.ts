import { describe } from "bun:test";
import { fuzz } from "../../../test/fuzz/fuzz.ts";
import { TARGETS } from "../../../test/fuzz/targets.ts";

describe("CSS sanitizer fuzzing (W-1166)", () => {
  fuzz(TARGETS.css, import.meta.path);
});
