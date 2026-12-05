// W-1167: the motion fold of schema 18, part by part. Stryker left these rules unguarded (the
// migration tests reach them only through whole documents), and each is a way to lose a value.
import { describe, expect, test } from "bun:test";
import * as v18 from "./v18.ts";
import { patchNestedStyle } from "./v18.ts";

type Style = Record<string, unknown>;
// Typed as plain records: the helpers are generic over their input, and these styles are loose.
const nestMotion = (style: unknown): Style => v18.nestMotion(style as Style);
const flattenMotion = (style: unknown): Style => v18.flattenMotion(style as Style);
const withoutStrayMotionKeys = (style: unknown): Style =>
  v18.withoutStrayMotionKeys(style as Style);

const fade = { type: "fade" };
const lift = { type: "lift" };
const ease = { duration: 200 };

describe("nestMotion: 0.x flat keys into style.motion (W-1167)", () => {
  test("flat keys join an existing motion record, which keeps its own parts first", () => {
    expect(
      nestMotion({ color: "red", motion: { entrance: fade }, entrance: lift, transition: ease }),
    ).toEqual({ color: "red", motion: { entrance: fade, transition: ease } });
  });

  test("motion takes the place of the first motion key, in writing order", () => {
    const out = nestMotion({ color: "red", scrollMotion: lift, gap: 1, iconAnimation: fade });
    expect(Object.keys(out)).toEqual(["color", "motion", "gap"]);
    expect(out).toEqual({ color: "red", motion: { scroll: lift, icon: fade }, gap: 1 });
    expect(
      Object.keys(nestMotion({ entrance: fade, motion: { loop: ease } }).motion as Style),
    ).toEqual(["loop", "entrance"]);
  });

  test("a style without motion keys, or not a record, comes back as it is", () => {
    const plain = { color: "red", motion: { entrance: fade } };
    expect(nestMotion(plain)).toBe(plain);
    expect(v18.nestMotion("red")).toBe("red");
    expect(nestMotion({ stickyMotion: ease, motion: "odd" })).toEqual({ motion: { sticky: ease } });
  });
});

describe("flattenMotion and stray keys (W-1167)", () => {
  test("motion's parts take its place under their 0.x names and win over stray flat keys", () => {
    expect(
      flattenMotion({
        entrance: lift,
        color: "red",
        motion: { entrance: fade, loop: ease, icon: undefined, unknown: 1 },
        gap: 2,
      }),
    ).toEqual({ color: "red", entrance: fade, loopMotion: ease, gap: 2 });
  });

  test("without motion a style comes back as it is; a motion that isn't a record is dropped", () => {
    const flat = { entrance: fade };
    expect(flattenMotion(flat)).toBe(flat);
    expect(flattenMotion({ color: "red", motion: "odd" })).toEqual({ color: "red" });
  });

  test("withoutStrayMotionKeys drops only the 0.x keys", () => {
    const clean = { color: "red", motion: { entrance: fade } };
    expect(withoutStrayMotionKeys(clean)).toBe(clean);
    expect(withoutStrayMotionKeys({ ...clean, transition: ease })).toEqual(clean);
  });
});

describe("patchNestedStyle: an editor patch on a stored style (W-1167)", () => {
  const stored = { color: "red", future: 1, motion: { entrance: fade, scroll: lift } };

  test("a flat motion key sets or clears its part, and the rest of the style stays", () => {
    expect(patchNestedStyle(stored, { transition: ease, scrollMotion: undefined })).toEqual({
      color: "red",
      future: 1,
      motion: { entrance: fade, transition: ease },
    });
    expect(stored.motion).toEqual({ entrance: fade, scroll: lift });
  });

  test("clearing the last part removes motion; a motion record replaces it whole", () => {
    expect(patchNestedStyle(stored, { entrance: undefined, scrollMotion: undefined })).toEqual({
      color: "red",
      future: 1,
    });
    expect(patchNestedStyle(stored, { motion: { loop: ease } })).toEqual({
      color: "red",
      future: 1,
      motion: { loop: ease },
    });
    expect(patchNestedStyle(stored, { motion: undefined, color: undefined })).toEqual({
      future: 1,
    });
    expect(patchNestedStyle(stored, { gap: 3 })).toEqual({ ...stored, gap: 3 });
    expect(patchNestedStyle(undefined, { entrance: fade })).toEqual({ motion: { entrance: fade } });
  });
});
