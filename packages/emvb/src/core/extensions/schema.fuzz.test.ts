import { describe } from "bun:test";
import { fuzz } from "../../../test/fuzz/fuzz.ts";
import { TARGETS } from "../../../test/fuzz/targets.ts";

describe("extension manifest and props fuzzing (W-1166)", () => {
  fuzz(TARGETS["extension-manifest"], import.meta.path);
});
