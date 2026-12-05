import * as fc from "fast-check";
import { KNOWN_ELEMENT_TYPES } from "../../src/core/schema/layout.ts";
import {
  EXTENSION_API_VERSION,
  type EmVBExtension,
  type ExtensionElement,
  type ExtensionPropSchema,
} from "../../src/core/extensions/types.ts";

/**
 * Extension arbitraries (W-1160): live `EmVBExtension` objects as a kit passes them to
 * `emvb({ extensions })`, valid or broken in one controlled way. Valid ones keep every element,
 * panel and source through `normalizeExtension` (checked by the self-test).
 */

const KNOWN = new Set<string>(KNOWN_ELEMENT_TYPES);
const name = fc.stringMatching(/^[a-z][a-z0-9-]{0,15}$/).filter((n) => !KNOWN.has(n));

const leafSchema: fc.Arbitrary<ExtensionPropSchema> = fc.oneof(
  fc.record(
    { type: fc.constant("string" as const), maxLength: fc.integer({ min: 1, max: 200 }) },
    { requiredKeys: ["type"] },
  ),
  fc.record(
    {
      type: fc.constant("number" as const),
      min: fc.constant(0),
      max: fc.integer({ min: 1, max: 100 }),
      integer: fc.boolean(),
    },
    { requiredKeys: ["type"] },
  ),
  fc.record(
    { type: fc.constant("boolean" as const), default: fc.boolean() },
    { requiredKeys: ["type"] },
  ),
  fc
    .uniqueArray(fc.stringMatching(/^[a-z]{1,8}$/), { minLength: 1, maxLength: 4 })
    .map((values) => ({
      type: "enum" as const,
      values,
    })),
);

const propSchema: fc.Arbitrary<ExtensionPropSchema> = fc.oneof(
  { arbitrary: leafSchema, weight: 4 },
  leafSchema.map((items) => ({ type: "array" as const, items, maxItems: 4 })),
);

const objectSchema = fc
  .dictionary(fc.stringMatching(/^[a-z][a-zA-Z0-9_]{0,10}$/), propSchema, { maxKeys: 5 })
  .map((properties) => ({ type: "object" as const, properties }));

const FIELD_KINDS = ["text", "textarea", "number", "int", "select", "boolean", "href"] as const;

const elementArb = (elName: string): fc.Arbitrary<ExtensionElement> =>
  fc
    .record({
      schema: objectSchema,
      label: fc.constantFrom("Card", "Badge", "Hero", "<b>x</b>"),
      group: fc.constantFrom("content" as const, "layout" as const),
      fieldKind: fc.constantFrom(...FIELD_KINDS),
      slot: fc.boolean(),
    })
    // oxlint-disable-next-line no-map-spread -- a fast-check map: a generated value must not be mutated
    .map(
      ({ schema, label, group, fieldKind, slot }) =>
        ({
          name: elName,
          label,
          group,
          schema,
          fields: Object.keys(schema.properties).map((key) => ({
            key,
            kind: fieldKind,
            label: key,
          })),
          ...(slot ? { slots: [{ name: "default", label: "Content" }] } : {}),
          render: () => ({ type: "markup", props: { tag: "div", text: elName } }),
        }) as unknown as ExtensionElement,
    );

/** A valid extension: 1–4 elements, maybe a panel and a source, unique names. */
export const extensionArb: fc.Arbitrary<EmVBExtension> = fc
  .tuple(
    name,
    fc.uniqueArray(name, { minLength: 1, maxLength: 4 }),
    fc.option(fc.constantFrom("Kit", "My kit", " Spaced ")),
    fc.boolean(),
  )
  .chain(([id, names, label, extras]) =>
    // oxlint-disable-next-line no-map-spread -- a fast-check map: a generated value must not be mutated
    fc.tuple(...names.map(elementArb)).map(
      (elements) =>
        ({
          extensionApi: EXTENSION_API_VERSION,
          id,
          ...(label ? { label } : {}),
          elements,
          panels: extras ? [{ name: "settings", label: "Settings" }] : [],
          sources: extras
            ? [{ name: "data", label: "Data", capabilities: ["text"], resolve: () => ({}) }]
            : [],
        }) as unknown as EmVBExtension,
    ),
  );

/**
 * How `extensionMutationArb` breaks an extension, and what `normalizeExtension` must do: refuse
 * the whole extension, or drop the one bad element.
 */
export const EXTENSION_MUTATIONS = {
  "api-version": "refused",
  "bad-id": "refused",
  "builtin-id": "refused",
  "bad-element-name": "element-dropped",
  "builtin-element-name": "element-dropped",
  "no-render": "element-dropped",
  "two-slots": "element-dropped",
  "array-schema": "element-dropped",
} as const;
export type ExtensionMutation = keyof typeof EXTENSION_MUTATIONS;

/** A valid extension broken in one way; `bad` is the broken element's name when one is. */
export const extensionMutationArb: fc.Arbitrary<{
  extension: EmVBExtension;
  mutation: ExtensionMutation;
  outcome: (typeof EXTENSION_MUTATIONS)[ExtensionMutation];
}> = fc
  .tuple(
    extensionArb,
    fc.constantFrom(...(Object.keys(EXTENSION_MUTATIONS) as ExtensionMutation[])),
    // Too long for an id (64) and an element name (32) alike.
    fc.constantFrom("Bad", "../x", "a:b", "<x>", "", "a".repeat(70)),
  )
  .map(([ext, mutation, badName]) => {
    const elements = [...(ext.elements ?? [])];
    const e = { ...ext, elements } as {
      -readonly [K in keyof EmVBExtension]: EmVBExtension[K];
    };
    const first = { ...(elements[0] as ExtensionElement) } as Record<string, unknown>;
    if (mutation === "api-version") (e as Record<string, unknown>)["extensionApi"] = 2;
    if (mutation === "bad-id") e.id = badName;
    if (mutation === "builtin-id") e.id = "heading";
    if (mutation === "bad-element-name") first["name"] = badName;
    if (mutation === "builtin-element-name") first["name"] = "container";
    if (mutation === "no-render") first["render"] = "not a function";
    if (mutation === "two-slots") {
      first["slots"] = [
        { name: "a", label: "A" },
        { name: "b", label: "B" },
      ];
    }
    if (mutation === "array-schema") first["schema"] = { type: "array", items: { type: "string" } };
    elements[0] = first as unknown as ExtensionElement;
    return { extension: e as EmVBExtension, mutation, outcome: EXTENSION_MUTATIONS[mutation] };
  });
