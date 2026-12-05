import { describe } from "bun:test";
import { fuzz } from "../../../test/fuzz/fuzz.ts";
import { TARGETS } from "../../../test/fuzz/targets.ts";

describe("SVG sanitizer and upload cleanup fuzzing (W-1166)", () => {
  fuzz(TARGETS["svg-sanitize"], import.meta.path);
  fuzz(TARGETS["svg-upload"], import.meta.path);
});
