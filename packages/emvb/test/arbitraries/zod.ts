import * as fc from "fast-check";
import type { z } from "zod";
import { hostileText } from "./strings.ts";

/**
 * fast-check arbitraries derived from EmVB's own zod schemas (W-1160), so generated documents
 * follow the schemas as they change instead of a hand list that drifts. Walks zod 4's `_zod.def`.
 *
 * Every value it produces passes `schema.safeParse` (refinements are met by filtering, and string
 * checks by filtering a pool of plausible values: URLs for URL keys, font stacks for fonts).
 * Optional keys are present with a probability that keeps about 3 of them per object, so a style
 * record with 80 optional keys stays small; arrays hold at most `maxItems` (default 3) items.
 */
export type ZodArbOptions = {
  /** Free-form text (strings without a pattern). Default: short text, sometimes hostile. */
  text?: fc.Arbitrary<string>;
  /** Most items generated per array (the schema's own minimum still applies). Default 3. */
  maxItems?: number;
  /** Optional keys kept per object, on average. Default 3. */
  keysPerObject?: number;
  /** Replaces the arbitrary for an object key, e.g. `children` (which this module never builds). */
  key?: (key: string, schema: z.ZodType) => fc.Arbitrary<unknown> | undefined;
};

type Def = {
  type: string;
  checks?: unknown[];
  [key: string]: unknown;
};
type CheckDef = {
  check: string;
  minimum?: number;
  maximum?: number;
  length?: number;
  value?: number;
  inclusive?: boolean;
  format?: string;
  pattern?: RegExp;
};

type Internals = { def: Def; optin?: string };
/** zod 4 keeps a schema's definition, and a check's, under `_zod`. */
// oxlint-disable-next-line no-underscore-dangle
const internals = (schema: unknown): Internals => (schema as { _zod: Internals })._zod;
const defOf = (schema: z.ZodType): Def => internals(schema).def;

const checksOf = (schema: z.ZodType): CheckDef[] =>
  (defOf(schema).checks ?? []).map((c) => internals(c).def as unknown as CheckDef);

/** Values worth trying for a string key whose checks a random string rarely meets. */
const URLS = [
  "https://example.com/",
  "https://example.com/a.png",
  "https://cdn.example.org/media/photo.jpg",
  "/media/x.webp",
  "/about",
  "#top",
  "mailto:a@example.com",
  "tel:+15550100",
  "/team/{slug}",
  "/p/{id}",
];
const FONT_STACKS = ["Inter, sans-serif", "Georgia, serif", "system-ui", '"Open Sans", Arial'];
const PLAIN = [
  "a",
  "Hello",
  "post",
  "photo",
  "plan:pro",
  "brand",
  "x-1",
  "Title",
  "2026-12-04",
  "category=news",
  "tag=a; category=b",
];

const keyPool = (key: string): string[] => {
  if (/href|url|src|link|image|video|poster|icon|target|permalink/i.test(key)) return URLS;
  if (/font/i.test(key)) return FONT_STACKS;
  return PLAIN;
};

/** Short ordinary text, with an occasional hostile string (XSS, CSS, bidi, very long). */
const defaultText: fc.Arbitrary<string> = fc.oneof(
  { arbitrary: fc.constantFrom(...PLAIN), weight: 3 },
  { arbitrary: fc.string({ maxLength: 24 }), weight: 4 },
  { arbitrary: fc.string({ maxLength: 12, unit: "grapheme" }), weight: 2 },
  { arbitrary: hostileText, weight: 1 },
);

const passes = (schema: z.ZodType) => (value: unknown) => schema.safeParse(value).success;

const hasCustom = (schema: z.ZodType) => checksOf(schema).some((c) => c.check === "custom");

function stringArb(schema: z.ZodType, key: string, opts: ZodArbOptions): fc.Arbitrary<string> {
  const checks = checksOf(schema);
  const def = defOf(schema);
  let min = 0;
  let max = Infinity;
  const patterns: RegExp[] = [];
  if (def["pattern"] instanceof RegExp) patterns.push(def["pattern"]);
  for (const c of checks) {
    if (c.check === "min_length") min = Math.max(min, c.minimum ?? 0);
    if (c.check === "max_length") max = Math.min(max, c.maximum ?? Infinity);
    if (c.check === "length_equals") min = max = c.length ?? 0;
    if (c.check === "string_format" && c.pattern) patterns.push(c.pattern);
  }
  const pool = keyPool(key).filter((s) => s.length >= min && s.length <= max);
  const sources: fc.Arbitrary<string>[] = [];
  let matching = false;
  if (patterns[0]) {
    try {
      // fast-check refuses `i` and `y`; without them it still produces matching strings.
      const flags = patterns[0].flags.replace(/[iy]/g, "");
      sources.push(fc.stringMatching(new RegExp(patterns[0].source, flags), { size: "xsmall" }));
      matching = true;
    } catch {
      // A pattern fast-check can't invert (lookarounds): the pool and random text, filtered.
    }
  }
  // Without a generator for the pattern the filter below could spin forever: fail loudly instead.
  if (patterns.length > 0 && !matching && !pool.some(passes(schema))) {
    throw new Error(`zodArb: no generator for the pattern of "${key}" (${String(patterns[0])})`);
  }
  if (pool.length > 0) sources.push(fc.constantFrom(...pool));
  if (patterns.length === 0) sources.push(opts.text ?? defaultText);
  const capped = Math.min(max, min + 40);
  if (sources.length === 0 || (patterns.length > 0 && sources.length === 1 && pool.length > 0)) {
    sources.push(fc.string({ minLength: min, maxLength: Number.isFinite(capped) ? capped : 40 }));
  }
  return fc.oneof(...sources).filter(passes(schema));
}

function numberArb(schema: z.ZodType): fc.Arbitrary<number> {
  let min = -1e6;
  let max = 1e6;
  let int = false;
  for (const c of checksOf(schema)) {
    if (c.check === "greater_than") min = Math.max(min, (c.value ?? 0) + (c.inclusive ? 0 : 1e-6));
    if (c.check === "less_than") max = Math.min(max, (c.value ?? 0) - (c.inclusive ? 0 : 1e-6));
    if (c.check === "number_format") int = true;
  }
  const ints = fc.integer({ min: Math.ceil(min), max: Math.floor(max) });
  if (int) return ints;
  const doubles = fc.double({ min, max, noNaN: true, noDefaultInfinity: true });
  return fc.oneof(ints, doubles).filter(passes(schema));
}

/** Optional keys of an object: each kept with a probability that keeps `keysPerObject` of them. */
function objectArb(
  schema: z.ZodType,
  opts: ZodArbOptions,
  depth: number,
): fc.Arbitrary<Record<string, unknown>> {
  const shape = (schema as unknown as { shape: Record<string, z.ZodType> }).shape;
  const keys = Object.keys(shape);
  const optional = keys.filter((k) => isOptional(shape[k] as z.ZodType));
  // At most 3 in 4, so even an object with one optional key is sometimes generated without it.
  const kept = Math.min(0.75, (opts.keysPerObject ?? 3) / Math.max(1, optional.length));
  const absent = Math.max(1, Math.round((1 - kept) * 100));
  const present = Math.max(1, Math.round(kept * 100));
  const fields: Record<string, fc.Arbitrary<unknown>> = {};
  for (const key of keys) {
    const field = shape[key] as z.ZodType;
    const custom = opts.key?.(key, field);
    const arb = custom ?? arbOf(field, opts, depth + 1, key);
    if (arb === DROP && optional.includes(key)) continue;
    fields[key] = optional.includes(key)
      ? fc.oneof(
          { arbitrary: fc.constant(undefined), weight: absent },
          { arbitrary: arb, weight: present },
        )
      : arb;
  }
  const record = fc
    .record(fields)
    .map((value) => Object.fromEntries(Object.entries(value).filter(([, v]) => v !== undefined)));
  return hasCustom(schema) ? record.filter(passes(schema)) : record;
}

const isOptional = (schema: z.ZodType): boolean => {
  const type = defOf(schema).type;
  return type === "optional" || internals(schema).optin === "optional";
};

/** Arrays of at most `maxItems` (and the schema's own bounds). */
function arrayArb(schema: z.ZodType, opts: ZodArbOptions, depth: number, key: string) {
  let min = 0;
  let max = opts.maxItems ?? 3;
  for (const c of checksOf(schema)) {
    if (c.check === "min_length") min = Math.max(min, c.minimum ?? 0);
    if (c.check === "max_length") max = Math.min(max, c.maximum ?? max);
    if (c.check === "length_equals") min = max = c.length ?? 0;
  }
  const item = arbOf(defOf(schema)["element"] as z.ZodType, opts, depth + 1, key);
  if (item === DROP) return fc.constant([]);
  const arr = fc.array(item, { minLength: min, maxLength: Math.max(min, max) });
  return hasCustom(schema) ? arr.filter(passes(schema)) : arr;
}

const DEFAULTS: ZodArbOptions = {};
/** Lazy schemas being built; meeting one again means recursion. */
const building = new Set<z.ZodType>();
/** Stands for a recursive value: arrays of it are empty, optional keys holding it absent. */
const DROP: fc.Arbitrary<unknown> = fc.constant(undefined);
/** Built arbitraries per options object, schema and key: building StyleProps' tree takes ~80 ms. */
const cache = new WeakMap<ZodArbOptions, WeakMap<z.ZodType, Map<string, fc.Arbitrary<unknown>>>>();

/**
 * An arbitrary for values `schema` accepts (see the module comment for the limits). `key` names
 * the field, which picks plausible strings (URLs for `href`); `zodArb(schema, opts, "href")`.
 */
export function zodArb(
  schema: z.ZodType,
  opts: ZodArbOptions = DEFAULTS,
  key = "",
): fc.Arbitrary<unknown> {
  // Recursion cut short (DROP) can leave a required value out; the rare such value is skipped.
  return arbOf(schema, opts, 0, key).filter(passes(schema));
}

function arbOf(
  schema: z.ZodType,
  opts: ZodArbOptions,
  depth: number,
  key: string,
): fc.Arbitrary<unknown> {
  let bySchema = cache.get(opts);
  if (!bySchema) cache.set(opts, (bySchema = new WeakMap()));
  let byKey = bySchema.get(schema);
  if (!byKey) bySchema.set(schema, (byKey = new Map()));
  let arb = byKey.get(key);
  if (!arb) byKey.set(key, (arb = build(schema, opts, depth, key)));
  return arb;
}

function build(
  schema: z.ZodType,
  opts: ZodArbOptions,
  depth: number,
  key: string,
): fc.Arbitrary<unknown> {
  const def = defOf(schema);
  const inner = (s: unknown) => arbOf(s as z.ZodType, opts, depth, key);
  switch (def.type) {
    case "string":
      return stringArb(schema, key, opts);
    case "number":
      return numberArb(schema);
    case "boolean":
      return fc.boolean();
    case "literal":
      return fc.constantFrom(...(def["values"] as unknown[]));
    case "enum":
      return fc.constantFrom(...Object.values(def["entries"] as Record<string, unknown>));
    case "object":
      return objectArb(schema, opts, depth);
    case "array":
      return arrayArb(schema, opts, depth, key);
    case "optional":
      return inner(def["innerType"]);
    case "nullable":
      return fc.option(inner(def["innerType"]), { nil: null });
    case "default":
    case "readonly":
    case "prefault":
    case "nonoptional":
    case "catch":
      return inner(def["innerType"]);
    case "union":
      return fc
        .oneof(...(def["options"] as z.ZodType[]).map(inner))
        .filter(hasCustom(schema) ? passes(schema) : () => true);
    case "pipe": {
      // A transform in front (boundedArray) validates the output side; else generate the input.
      const from = def["in"] as z.ZodType;
      return defOf(from).type === "transform" ? inner(def["out"]) : inner(from);
    }
    case "lazy": {
      // A recursive schema (an element spec's children) is cut after one level: see DROP.
      if (building.has(schema)) return DROP;
      building.add(schema);
      try {
        return inner((def["getter"] as () => z.ZodType)());
      } finally {
        building.delete(schema);
      }
    }
    case "tuple":
      return fc.tuple(...(def["items"] as z.ZodType[]).map(inner));
    case "record":
      return recordArb(schema, opts, depth, key);
    case "unknown":
    case "any":
      return fc.oneof(fc.constant(null), fc.boolean(), fc.integer(), fc.string({ maxLength: 8 }));
    default:
      throw new Error(`zodArb: no arbitrary for zod type "${def.type}" (key "${key}")`);
  }
}

function recordArb(schema: z.ZodType, opts: ZodArbOptions, depth: number, key: string) {
  const def = defOf(schema);
  const keyDef = defOf(def["keyType"] as z.ZodType);
  const value = arbOf(def["valueType"] as z.ZodType, opts, depth + 1, key);
  const entries = keyDef.type === "enum" ? Object.values(keyDef["entries"] as object) : undefined;
  const keys = entries
    ? fc.subarray(entries as string[], { maxLength: 3 })
    : fc.uniqueArray(arbOf(def["keyType"] as z.ZodType, opts, depth + 1, key), { maxLength: 3 });
  return keys
    .chain((ks) => fc.tuple(...(ks as string[]).map((k) => fc.tuple(fc.constant(k), value))))
    .map((pairs) => Object.fromEntries(pairs))
    .filter(passes(schema));
}
