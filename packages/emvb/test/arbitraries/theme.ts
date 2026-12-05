import * as fc from "fast-check";
import {
  CONDITIONS_SCHEMA_VERSION,
  type ConditionRule,
  type ConditionsDoc,
} from "../../src/core/theme/conditions.ts";
import { THEME_PART_TYPES, type ThemePartType } from "../../src/core/theme/part-types.ts";
import { POPUP_DEVICES, TRIGGER_LIMITS } from "../../src/core/theme/popup-rules.ts";
import {
  MAX_POPUP_TRIGGERS,
  PANEL_SIZES,
  TRIGGERS_SCHEMA_VERSION,
  type TriggersDoc,
} from "../../src/core/theme/triggers.ts";
import type { Layout } from "../../src/core/schema/layout.ts";
import { layoutArb, type LayoutArbOptions } from "./layout.ts";

/**
 * Theme part arbitraries (W-1160): display conditions, popup triggers and whole parts. The
 * condition and trigger schemas are private to their modules, so these follow their vocabularies
 * by hand; the self-test runs every value through `validateConditions` / `validateTriggers`, so a
 * change there fails it instead of drifting silently.
 */

/** group:name → required args, as `KNOWN_CONDITIONS` in core/theme/conditions.ts. */
const CONDITIONS: Record<string, readonly string[]> = {
  "general:entire_site": [],
  "singular:all": [],
  "singular:front": [],
  "singular:not_found": [],
  "singular:collection": ["collection"],
  "singular:entry": ["collection", "id"],
  "archive:all": [],
  "archive:collection": ["collection"],
  "archive:taxonomy": ["taxonomy"],
  "archive:search": [],
};

const argValue = fc.constantFrom("posts", "pages", "team", "category", "tag", "news", "42");

const ruleArb: fc.Arbitrary<ConditionRule> = fc
  .tuple(
    fc.constantFrom(...Object.keys(CONDITIONS)),
    fc.constantFrom("include", "exclude"),
    fc.stringMatching(/^[a-z0-9-]{1,16}$/),
    fc.dictionary(fc.constantFrom("collection", "id", "taxonomy", "slug"), argValue, {
      maxKeys: 2,
    }),
  )
  .chain(([key, op, id, extra]) => {
    const [group, name] = key.split(":") as [ConditionRule["group"], string];
    const required = CONDITIONS[key] ?? [];
    return fc.tuple(...required.map(() => argValue)).map((values) => ({
      id,
      op,
      group,
      name,
      args: { ...extra, ...Object.fromEntries(required.map((k, i) => [k, values[i] as string])) },
    }));
  });

/** Valid display conditions (`validateConditions`), up to 6 rules. */
export const conditionsArb: fc.Arbitrary<ConditionsDoc> = fc
  .array(ruleArb, { maxLength: 6 })
  .map((rules) => ({ schemaVersion: CONDITIONS_SCHEMA_VERSION, rules }));

/** Near-valid conditions: one rule an unknown condition, or missing a required arg. */
export const invalidConditionsArb: fc.Arbitrary<{ doc: ConditionsDoc; code: string }> = fc
  .tuple(conditionsArb, fc.constantFrom("unknown", "missing-arg"))
  .map(([doc, kind]) => {
    const rule: ConditionRule =
      kind === "unknown"
        ? { id: "bad", op: "include", group: "general", name: "everywhere", args: {} }
        : {
            id: "bad",
            op: "include",
            group: "singular",
            name: "entry",
            args: { collection: "posts" },
          };
    return { doc: { ...doc, rules: [...doc.rules, rule] }, code: "unknown_condition" };
  });

const triggerArb = fc.oneof(
  fc.constant({ type: "page_load" as const }),
  fc
    .integer({ min: 0, max: TRIGGER_LIMITS.maxDelayMs })
    .map((ms) => ({ type: "delay" as const, ms })),
  fc
    .integer({ min: 0, max: TRIGGER_LIMITS.maxScrollPercent })
    .map((percent) => ({ type: "scroll" as const, percent })),
  fc.constantFrom("#cta", ".open-popup", "button[data-x='1']", "a > span").map((selector) => ({
    type: "click" as const,
    selector,
  })),
  fc.constant({ type: "exit_intent" as const }),
  fc
    .integer({ min: TRIGGER_LIMITS.minIdleMs, max: TRIGGER_LIMITS.maxDelayMs })
    .map((ms) => ({ type: "inactivity" as const, ms })),
);

/** Valid popup triggers (`validateTriggers`). */
export const triggersArb: fc.Arbitrary<TriggersDoc> = fc.record(
  {
    schemaVersion: fc.constant(TRIGGERS_SCHEMA_VERSION),
    open: fc.array(triggerArb, { minLength: 1, maxLength: MAX_POPUP_TRIGGERS }),
    advanced: fc.record(
      {
        showTimes: fc.option(fc.integer({ min: 1, max: 100 }), { nil: null }),
        devices: fc.option(fc.subarray([...POPUP_DEVICES]), { nil: null }),
        urlParams: fc.array(
          fc.record(
            {
              name: fc.constantFrom("utm_source", "ref", "a[b]"),
              value: fc.constantFrom("x", "ads"),
              absent: fc.constant(true as const),
            },
            { requiredKeys: ["name"] },
          ),
          { maxLength: 3 },
        ),
        from: fc.constant("2026-01-01T09:00-05:00"),
        until: fc.constant("2027-02-28T09:00+01:00"),
      },
      { requiredKeys: [] },
    ),
    panel: fc.record(
      {
        edge: fc.constantFrom("left" as const, "right" as const),
        size: fc.constantFrom(...PANEL_SIZES),
      },
      { requiredKeys: ["edge"] },
    ),
  },
  { requiredKeys: ["schemaVersion", "open", "advanced"] },
);

/** Near-valid triggers: an unsafe click selector (refused as `unsafe_selector`). */
export const invalidTriggersArb: fc.Arbitrary<{ doc: TriggersDoc; code: string }> = fc
  .tuple(triggersArb, fc.constantFrom("javascript:alert(1)", "<img>", "a`b`", "x{}", " "))
  .map(([doc, selector]) => ({
    doc: {
      ...doc,
      open: [...doc.open.slice(0, MAX_POPUP_TRIGGERS - 1), { type: "click" as const, selector }],
    },
    code: "unsafe_selector",
  }));

export type ThemePart = {
  type: ThemePartType;
  layout: Layout;
  conditions: ConditionsDoc;
  /** Popups only. */
  triggers?: TriggersDoc;
};

/** A site part of any type with its layout, display conditions and (popups) triggers. */
export function themePartArb(options: LayoutArbOptions = {}): fc.Arbitrary<ThemePart> {
  return fc
    .tuple(fc.constantFrom(...THEME_PART_TYPES), layoutArb(options), conditionsArb, triggersArb)
    .map(([type, layout, conditions, triggers]) =>
      type === "popup" ? { type, layout, conditions, triggers } : { type, layout, conditions },
    );
}
