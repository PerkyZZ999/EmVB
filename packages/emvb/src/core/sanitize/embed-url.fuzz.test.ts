import { describe } from "bun:test";
import { fuzz } from "../../../test/fuzz/fuzz.ts";
import { TARGETS } from "../../../test/fuzz/targets.ts";

describe("embed URL fuzzing (W-1166)", () => {
  fuzz(TARGETS["embed-url"], import.meta.path);
});
