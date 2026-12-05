import * as fc from "fast-check";
import { DESIGN_SCHEMA_VERSION, type DesignSystem } from "../../src/core/schema/design.ts";
import { LAYOUT_SCHEMA_VERSION, type Layout } from "../../src/core/schema/layout.ts";
import { designArb } from "./design.ts";
import { layoutArb } from "./layout.ts";

/**
 * Documents as older EmVB versions stored them (W-1163), written from the shapes in the compat
 * corpus (`test/compat/cases`), not from the migrations: a current layout or design taken back to
 * schema `v`. Before layout 18 / design 17 (0.x): `section` for `part-ref`, a node's `label`,
 * a Loop's `itemPartId`, motion as flat style keys (`entrance`, `scrollMotion`, `transition`,
 * `iconAnimation`, `loopMotion`, `stickyMotion`), and "hidden on Desktop" covering laptops too.
 * Before 12: a two-stop linear gradient as `{ angle, from, to }`.
 *
 * `expected` is what the upgrade must give back: the document itself, except that an element
 * hidden on Desktop in a 0.x document is hidden on Laptop too (W-956).
 */

type Rec = Record<string, unknown>;
const isRec = (v: unknown): v is Rec => typeof v === "object" && v !== null && !Array.isArray(v);

const FLAT = {
  entrance: "entrance",
  scroll: "scrollMotion",
  transition: "transition",
  icon: "iconAnimation",
  loop: "loopMotion",
  sticky: "stickyMotion",
} as const;

/** `motion: { entrance, scroll… }` written back as the 0.x flat keys, where `motion` was. */
function flatStyle(style: unknown): unknown {
  if (!isRec(style) || !isRec(style["motion"])) return style;
  const out: Rec = {};
  for (const [key, value] of Object.entries(style)) {
    if (key !== "motion") out[key] = value;
    else {
      for (const [part, v] of Object.entries(value as Rec)) {
        out[FLAT[part as keyof typeof FLAT] ?? part] = v;
      }
    }
  }
  return out;
}

const flatDevices = (devices: unknown): unknown =>
  isRec(devices)
    ? Object.fromEntries(Object.entries(devices).map(([d, s]) => [d, flatStyle(s)]))
    : devices;

/** In 0.x "desktop" covered laptops: a stored list never names laptop beside desktop. */
const oldHidden = (hidden: unknown): unknown =>
  Array.isArray(hidden) && hidden.includes("desktop")
    ? hidden.filter((d) => d !== "laptop")
    : hidden;
/** What the upgrade makes of it: laptop right after desktop, when it wasn't there. */
const newHidden = (hidden: unknown): unknown => {
  if (!Array.isArray(hidden) || !hidden.includes("desktop") || hidden.includes("laptop"))
    return hidden;
  const at = hidden.indexOf("desktop");
  return [...hidden.slice(0, at + 1), "laptop", ...hidden.slice(at + 1)];
};

function oldNode(node: unknown): unknown {
  if (!isRec(node)) return node;
  const out: Rec = {};
  for (const [key, value] of Object.entries(node)) {
    if (key === "type" && value === "part-ref") out[key] = "section";
    else if (key === "editorLabel") out["label"] = value;
    else if (key === "style") out[key] = flatStyle(value);
    else if (key === "devices") out[key] = flatDevices(value);
    else if (key === "query" && isRec(value) && "style" in value)
      out[key] = { ...value, style: flatStyle(value["style"]) };
    else if (key === "hiddenOn") out[key] = oldHidden(value);
    else if (key === "children" && Array.isArray(value)) out[key] = value.map(oldNode);
    else out[key] = value;
  }
  if (out["type"] === "loop" && isRec(out["props"]) && "partId" in out["props"]) {
    const { partId, ...rest } = out["props"];
    out["props"] = { ...rest, itemPartId: partId };
  }
  return out;
}

const newNode = (node: unknown): unknown => {
  if (!isRec(node)) return node;
  const out: Rec = { ...node };
  if ("hiddenOn" in node) out["hiddenOn"] = newHidden(oldHidden(node["hiddenOn"]));
  if (Array.isArray(node["children"])) out["children"] = node["children"].map(newNode);
  return out;
};

/** Two-stop linear gradients anywhere back to `{ angle, from, to }` (before schema 12). */
function oldGradients(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(oldGradients);
  if (!isRec(value)) return value;
  const out: Rec = {};
  for (const [key, child] of Object.entries(value)) {
    const g = child as {
      type?: unknown;
      angle?: unknown;
      stops?: { color: unknown; at: unknown }[];
    };
    const two =
      key === "gradient" &&
      isRec(child) &&
      Object.keys(child).toSorted().join() === "angle,stops,type" &&
      g.type === "linear" &&
      typeof g.angle === "number" &&
      g.stops?.length === 2 &&
      g.stops[0]?.at === 0 &&
      g.stops[1]?.at === 100 &&
      g.stops.every((s) => Object.keys(s).toSorted().join() === "at,color");
    out[key] = two
      ? { angle: g.angle, from: g.stops?.[0]?.color, to: g.stops?.[1]?.color }
      : oldGradients(child);
  }
  return out;
}

/** An empty `motion: {}` has no 0.x form (no flat key); it means the same as none. */
function withoutEmptyMotion<T>(value: T): T {
  if (Array.isArray(value)) return value.map(withoutEmptyMotion) as T;
  if (!isRec(value)) return value;
  const out: Rec = {};
  for (const [key, child] of Object.entries(value)) {
    if (key === "motion" && isRec(child) && Object.keys(child).length === 0) continue;
    out[key] = withoutEmptyMotion(child);
  }
  return out as T;
}

export type Legacy<T> = { doc: Rec; version: number; expected: T };

/** `layout` as schema `version` stored it, and what upgrading it must give. */
function legacyLayout(current: Layout, version: number): Legacy<Layout> {
  const layout = version < 18 ? withoutEmptyMotion(current) : current;
  let doc: unknown = structuredClone(layout);
  let expected: Layout = structuredClone(layout);
  if (version < 18) {
    doc = { ...(doc as Rec), root: oldNode((doc as Rec)["root"]) };
    expected = { ...expected, root: newNode(expected.root) as Layout["root"] };
  }
  if (version < 12) doc = oldGradients(doc);
  return { doc: { ...(doc as Rec), schemaVersion: version }, version, expected };
}

/** `design` as schema `version` stored it, and what upgrading it must give. */
function legacyDesign(current: DesignSystem, version: number): Legacy<DesignSystem> {
  const design = version < 17 ? withoutEmptyMotion(current) : current;
  let doc: Rec = structuredClone(design) as unknown as Rec;
  const expected: Rec = structuredClone(design) as unknown as Rec;
  if (version < 17) {
    if (Array.isArray(doc["classes"])) {
      // oxlint-disable-next-line no-map-spread -- a copy made above
      doc["classes"] = (doc["classes"] as Rec[]).map((cls) => {
        const next: Rec = { ...cls };
        if ("style" in cls) next["style"] = flatStyle(cls["style"]);
        if ("devices" in cls) next["devices"] = flatDevices(cls["devices"]);
        if ("hiddenOn" in cls) next["hiddenOn"] = oldHidden(cls["hiddenOn"]);
        return next;
      });
      // oxlint-disable-next-line no-map-spread -- a copy made above
      expected["classes"] = (expected["classes"] as Rec[]).map((cls) =>
        "hiddenOn" in cls ? { ...cls, hiddenOn: newHidden(oldHidden(cls["hiddenOn"])) } : cls,
      );
    }
    if (isRec(doc["defaults"])) {
      doc["defaults"] = Object.fromEntries(
        Object.entries(doc["defaults"]).map(([tag, s]) => [tag, flatStyle(s)]),
      );
    }
  }
  if (version < 12) doc = oldGradients(doc) as Rec;
  return { doc: { ...doc, schemaVersion: version }, version, expected: expected as DesignSystem };
}

/** A generated layout stored by schema 1 to the current one. */
export const legacyLayoutArb = (version?: number): fc.Arbitrary<Legacy<Layout>> =>
  fc
    .tuple(
      layoutArb(),
      version ? fc.constant(version) : fc.integer({ min: 1, max: LAYOUT_SCHEMA_VERSION }),
    )
    .map(([layout, v]) => legacyLayout(layout, v));

/** A generated design stored by schema 1 to the current one. */
export const legacyDesignArb = (version?: number): fc.Arbitrary<Legacy<DesignSystem>> =>
  fc
    .tuple(
      designArb(),
      version ? fc.constant(version) : fc.integer({ min: 1, max: DESIGN_SCHEMA_VERSION }),
    )
    .map(([design, v]) => legacyDesign(design, v));
