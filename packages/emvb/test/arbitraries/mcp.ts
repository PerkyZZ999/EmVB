import * as fc from "fast-check";
import type { z } from "zod";
import { TOOLS, type ToolDef } from "../../src/mcp/tools.ts";
import { zodArb } from "./zod.ts";

/**
 * MCP tool requests (W-1160), from each tool's own input schema in `TOOLS`: valid requests pass
 * `tool.input`; invalid ones break one top-level key (wrong type, or a required key left out).
 */

export type McpRequest = { tool: string; input: Record<string, unknown> };

const toolArb = (def: ToolDef): fc.Arbitrary<McpRequest> =>
  (zodArb(def.input) as fc.Arbitrary<Record<string, unknown>>).map((input) => ({
    tool: def.name,
    input,
  }));

/** A valid request for any tool, or for the named ones. */
export function mcpRequestArb(names?: readonly string[]): fc.Arbitrary<McpRequest> {
  const defs = names ? TOOLS.filter((t) => names.includes(t.name)) : TOOLS;
  if (defs.length === 0) throw new Error(`mcpRequestArb: no tool named ${String(names)}`);
  return fc.oneof(...defs.map(toolArb));
}

const WRONG: readonly unknown[] = [null, 42, "x", true, [], {}, { __proto__: { admin: true } }];

/** An invalid request: one key of a valid one replaced by a value of the wrong type, or removed. */
export function invalidMcpRequestArb(names?: readonly string[]): fc.Arbitrary<McpRequest> {
  return fc
    .tuple(mcpRequestArb(names), fc.nat(), fc.constantFrom(...WRONG), fc.boolean())
    .map(([req, pick, wrong, remove]) => {
      const def = TOOLS.find((t) => t.name === req.tool) as ToolDef;
      const shape = (def.input as unknown as { shape: Record<string, z.ZodType> }).shape;
      const keys = Object.keys(shape);
      const input = { ...req.input };
      const required = keys.filter((k) => !shape[k]?.safeParse(undefined).success);
      if (remove && required.length > 0) delete input[required[pick % required.length] as string];
      else if (keys.length > 0) input[keys[pick % keys.length] as string] = wrong;
      else input["unexpected"] = wrong;
      return { tool: req.tool, input };
    })
    .filter(
      (req) =>
        !(TOOLS.find((t) => t.name === req.tool) as ToolDef).input.safeParse(req.input).success,
    );
}
