import { describe } from "bun:test";
import { fuzz } from "../../../test/fuzz/fuzz.ts";
import { TARGETS } from "../../../test/fuzz/targets.ts";

describe("share link fuzzing (W-1166)", () => {
  fuzz(TARGETS["share-link"], import.meta.path);
});
