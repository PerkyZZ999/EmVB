import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import * as fc from "fast-check";
import { s1Page } from "../fixtures/layouts.ts";
import { invalidMcpRequestArb, mcpRequestArb } from "../arbitraries/mcp.ts";
import { cloneValue, mutatedArb } from "../arbitraries/untrusted.ts";
import { corpusEntries } from "../fuzz/corpus.ts";
import { BUDGET_MS, check, checkPrototypes, timed, type FuzzTarget } from "../fuzz/targets.ts";
import { fuzz } from "../fuzz/fuzz.ts";
import { createTestRuntime, ROLES, userWithRole } from "./runtime.ts";

/**
 * W-1166: MCP tool inputs, valid, broken and structurally mutated (prototype keys, deep, wide,
 * wrong types), through the runtime as EmDash's MCP endpoint calls them. Oracle: a typed error
 * or a result, never INTERNAL_ERROR or a 5xx, no prototype pollution, within the time budget.
 */

let t: Awaited<ReturnType<typeof createTestRuntime>>;
let ids: string[] = [];

beforeAll(async () => {
  t = await createTestRuntime();
  await t.agentSettings({ mcpEnabled: true, publishPages: true, publishStyles: true });
  const created = (await t.savePage({ title: "Home", layout: s1Page() })) as unknown as {
    data: {
      item: { id: string; data: { layout: { root: { id: string; children?: { id: string }[] } } } };
    };
  };
  const { item } = created.data;
  ids = [
    item.id,
    item.data.layout.root.id,
    ...(item.data.layout.root.children ?? []).map((c) => c.id),
  ];
});
afterAll(async () => {
  await t.dispose();
});

const ID_KEYS = /^(?:pageId|id|nodeId|parentId|targetId|entryId|sectionId|partId)$/;

type Request = { req: unknown; useIds: boolean };

const mcpInput: FuzzTarget<Request> = {
  name: "mcp-input",
  kind: "json",
  arb: fc.record({
    req: fc.oneof(mcpRequestArb(), invalidMcpRequestArb(), mutatedArb(mcpRequestArb(), 3)),
    useIds: fc.boolean(),
  }) as fc.Arbitrary<Request>,
  async run({ req: raw, useIds }) {
    const req = (cloneValue(raw) ?? {}) as { tool?: unknown; input?: unknown };
    const args = req.input;
    // Half the requests point at the page that exists, so the tools get past "not found".
    if (useIds && typeof args === "object" && args !== null)
      for (const key of Object.keys(args))
        if (ID_KEYS.test(key) && typeof (args as Record<string, unknown>)[key] === "string")
          (args as Record<string, unknown>)[key] = ids[key.length % ids.length];
    const result = await timed(`mcp ${String(req.tool)}`, BUDGET_MS.input, () =>
      t.mcp(String(req.tool), args, userWithRole(ROLES.editor)),
    );
    checkPrototypes({}, `mcp ${String(req.tool)}`);
    check(
      result.success || (result.error?.code !== "INTERNAL_ERROR" && (result.status ?? 400) < 500),
      `mcp ${String(req.tool)}: ${result.error?.code} ${result.status ?? ""} ${result.error?.message?.slice(0, 160)}`,
    );
  },
};

describe("MCP tool input fuzzing (W-1166)", () => {
  test("mcp-input: every saved input still passes", async () => {
    const failed: string[] = [];
    for (const entry of corpusEntries("mcp-input")) {
      try {
        // oxlint-disable-next-line no-await-in-loop -- one request at a time, as an agent sends them
        await mcpInput.run(entry.input as Request);
      } catch (error) {
        failed.push(`${entry.file}: ${(error as Error).message}`);
      }
    }
    expect(failed).toEqual([]);
  });

  fuzz(mcpInput as FuzzTarget, import.meta.path);
});
