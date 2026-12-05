import { describe } from "bun:test";
import { fuzz } from "../../../test/fuzz/fuzz.ts";
import { TARGETS } from "../../../test/fuzz/targets.ts";

describe("binding fuzzing (W-1166)", () => {
  fuzz(TARGETS.bindings, import.meta.path);
});
