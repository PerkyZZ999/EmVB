// W-1167: gaps mutation testing found in the extension output boundary (Stryker survivors on
// safe-nodes.ts). Each test names the rule a surviving mutant broke.
import { describe, expect, test } from "bun:test";
import {
  extensionClassesOf,
  extensionVarsOf,
  safeExtensionOutput,
  withExtensionClasses,
} from "./safe-nodes.ts";
import { slotNameOf } from "./slots.ts";

const heading = (id: string, text = "Hi") => ({ id, type: "heading", props: { text, level: 2 } });
const seq = () => {
  let n = 0;
  return () => ((n++ % 36) + 0.5) / 36;
};

describe("extension output: what crosses the boundary (W-1167)", () => {
  test("unknown element types and nested extension elements are dropped, the rest kept", () => {
    const out = safeExtensionOutput([
      { id: "unkn0001", type: "future-widget", props: {} },
      { id: "nest0001", type: "ext:acme/card", props: {} },
      heading("head0001"),
    ]);
    expect(out.map((n) => `${n.id}:${n.type}`)).toEqual(["head0001:heading"]);
  });

  test("a node whose props aren't an object is dropped alone, not the whole output", () => {
    for (const props of ["text", ["a"], null, 7]) {
      const out = safeExtensionOutput([
        { id: "bad00001", type: "heading", props },
        heading("head0001"),
      ]);
      expect(out.map((n) => n.id)).toEqual(["head0001"]);
    }
  });

  test("an id that isn't 4 to 24 id characters is replaced, not passed on", () => {
    const out = safeExtensionOutput(
      [heading("good0001"), heading("x<script>abcd"), heading('abcd"><img'), heading("ab")],
      seq(),
    );
    expect(out).toHaveLength(4);
    expect(out[0]?.id).toBe("good0001");
    for (const node of out.slice(1)) expect(node.id).toMatch(/^[a-z0-9]{8}$/);
  });

  test("a slot is an empty container named by a valid slot name; a bad name drops it", () => {
    const [slot, ...rest] = safeExtensionOutput([
      { type: "ext-slot", name: "body", id: "slot0001" },
      { type: "ext-slot", name: "Body!" },
      { type: "ext-slot", name: 7 },
    ]);
    expect(rest).toEqual([]);
    expect(slot).toEqual({ id: "slot0001", type: "container", props: {}, children: [] });
    expect(slot && slotNameOf(slot)).toBe("body");
    const [renamed] = safeExtensionOutput([{ type: "ext-slot", name: "body", id: "s!" }], seq());
    expect(renamed?.id).toMatch(/^[a-z0-9]{8}$/);
  });

  test("slots count against the 200-node cap like every other node", () => {
    const out = safeExtensionOutput(
      Array.from({ length: 250 }, (_, i) => ({
        type: "ext-slot",
        name: "body",
        id: `slot${1000 + i}`,
      })),
    );
    expect(out).toHaveLength(200);
  });

  test("withExtensionClasses gives the admin back exactly what it can check again", () => {
    const allow = new Set(["acme-card", "acme-big"]);
    const rule = { prefix: "acme", vars: new Set<string>() };
    const first = safeExtensionOutput(
      [
        {
          id: "card0001",
          type: "container",
          props: {},
          extClasses: ["acme-card", "evil"],
          extVars: { "--acme-gap": "4px" },
          children: [
            heading("head0001"),
            { type: "ext-slot", name: "body" },
            { id: "mark0001", type: "markup", props: { tag: "span", attrs: {}, text: "Hi" } },
          ],
        },
        { id: "plain001", type: "container", props: {}, children: [] },
      ],
      seq(),
      allow,
      rule,
    );
    const json = withExtensionClasses(first);
    expect(json).toEqual([
      {
        id: "card0001",
        type: "container",
        props: {},
        extClasses: ["acme-card"],
        extVars: { "--acme-gap": "4px" },
        children: [
          { id: "head0001", type: "heading", props: { text: "Hi", level: 2 } },
          { type: "ext-slot", name: "body" },
          {
            id: "mark0001",
            type: "markup",
            props: { tag: "span", attrs: {}, text: "Hi" },
            children: [],
          },
        ],
      },
      { id: "plain001", type: "container", props: {}, children: [] },
    ]);
    const again = safeExtensionOutput(json, seq(), allow, rule);
    expect(withExtensionClasses(again)).toEqual(json);
    expect(extensionClassesOf(again[0] ?? {})).toEqual(["acme-card"]);
    expect(extensionVarsOf(again[0] ?? {})).toEqual({ "--acme-gap": "4px" });
    expect(extensionClassesOf(again[1] ?? {})).toBeUndefined();
    expect(extensionVarsOf(again[1] ?? {})).toBeUndefined();
  });
});
