import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { z } from "zod";
import { TOOLS } from "../../src/mcp/tools.ts";
import { createPlugin } from "../../src/server/plugin.ts";
import { s1Page } from "../fixtures/layouts.ts";
import { createTestRuntime, ROLES, userWithRole } from "./runtime.ts";

// W-925: MCP tools take the 0.x names an older agent or skill still sends, and store 1.0 names.

let t: Awaited<ReturnType<typeof createTestRuntime>>;
beforeEach(async () => {
  t = await createTestRuntime();
  await t.agentSettings();
});
afterEach(async () => {
  await t.dispose();
});

type Node = Record<string, unknown> & { id: string; children?: Node[] };
const call = async <T = Record<string, unknown>>(tool: string, input: unknown) => {
  const result = (await t.mcp(tool, input, userWithRole(ROLES.editor))) as {
    success: boolean;
    data?: unknown;
    error?: unknown;
  };
  if (!result.success) throw new Error(JSON.stringify(result.error));
  return result.data as T;
};
const newPage = async () => {
  const created = (await t.savePage({ title: "Home", layout: s1Page() })) as {
    data: { item: { id: string } };
  };
  return created.data.item.id;
};
const nodeOf = async (pageId: string, id: string) => {
  const { layout } = await call<{ layout: { schemaVersion: number; root: Node } }>("get_layout", {
    pageId,
  });
  expect(layout.schemaVersion).toBe(18);
  const find = (node: Node): Node | undefined =>
    node.id === id ? node : (node.children ?? []).map(find).find(Boolean);
  return find(layout.root);
};
const fade = { type: "fade", duration: 400 };

describe("MCP accepts 0.x names (W-925)", () => {
  test("add_element upgrades section, label and flat motion", async () => {
    const pageId = await newPage();
    const out = await call<{ changed: string[] }>("add_element", {
      pageId,
      parentId: "root0001",
      element: {
        type: "section",
        props: {},
        label: "Band",
        style: { entrance: fade },
        children: [],
      },
    });
    const node = await nodeOf(pageId, out.changed[0] as string);
    expect(node).toMatchObject({
      type: "part-ref",
      editorLabel: "Band",
      style: { motion: { entrance: fade } },
    });
    expect(node && "label" in node).toBe(false);
  });

  test("update_element sets and unsets by old names", async () => {
    const pageId = await newPage();
    await call("update_element", {
      pageId,
      nodeId: "head0001",
      set: { label: "Hero", style: { entrance: fade } },
    });
    let node = await nodeOf(pageId, "head0001");
    expect(node).toMatchObject({ editorLabel: "Hero", style: { motion: { entrance: fade } } });
    expect((node?.style as Record<string, unknown> | undefined)?.["color"]).toEqual({
      var: "brand",
    });
    await call("update_element", {
      pageId,
      nodeId: "head0001",
      unset: ["label", "style.entrance"],
    });
    node = await nodeOf(pageId, "head0001");
    expect(node && "editorLabel" in node).toBe(false);
    expect(node?.style).toEqual({ color: { var: "brand" } });
  });
});

/**
 * W-1187: the MCP tool contract (names, flags, route, permission, input and output JSON Schemas;
 * not the prose) is committed in mcp-contract/next.json, so no schema changes unnoticed: update it
 * with `EMVB_UPDATE_CONTRACT=1 bun test packages/emvb/test/server/mcp-contract.test.ts` and review
 * the diff. Against every released contract (mcp-contract/<version>.json, written from its tag),
 * the current one must stay compatible: an agent or skill written for that release keeps working.
 */
type Schema = {
  type?: unknown;
  properties?: Record<string, Schema>;
  required?: string[];
  additionalProperties?: unknown;
};
type Contract = {
  name: string;
  title: string;
  readOnly: boolean;
  destructive: boolean;
  publish: string | null;
  permission: unknown;
  input: Schema;
  output: Schema;
}[];

const CONTRACT_DIR = join(import.meta.dir, "mcp-contract");

const currentContract = (): Contract => {
  const routes = (createPlugin() as unknown as { routes: Record<string, { permission?: unknown }> })
    .routes;
  return TOOLS.map((tool) => ({
    name: tool.name,
    title: tool.title,
    readOnly: tool.readOnly,
    destructive: tool.destructive,
    publish: tool.publish ?? null,
    permission: routes[`mcp/${tool.name}`]?.permission ?? null,
    input: z.toJSONSchema(tool.input, { target: "draft-7" }) as Schema,
    output: z.toJSONSchema(tool.output, { target: "draft-7" }) as Schema,
  }));
};

/** What breaks a client of `old`: each finding names the tool and the field. */
function contractBreaks(old: Contract, now: Contract): string[] {
  const out: string[] = [];
  const byName = new Map(now.map((tool) => [tool.name, tool]));
  for (const was of old) {
    const is = byName.get(was.name);
    if (!is) {
      out.push(`${was.name}: tool removed`);
      continue;
    }
    for (const key of ["readOnly", "destructive", "publish", "permission"] as const)
      if (JSON.stringify(was[key]) !== JSON.stringify(is[key]))
        out.push(`${was.name}: ${key} ${JSON.stringify(was[key])} → ${JSON.stringify(is[key])}`);
    const inOld = was.input.properties ?? {};
    const inNow = is.input.properties ?? {};
    for (const [prop, schema] of Object.entries(inOld)) {
      if (!(prop in inNow)) {
        if (is.input.additionalProperties === false) out.push(`${was.name}: input ${prop} refused`);
      } else if (schema.type && JSON.stringify(schema.type) !== JSON.stringify(inNow[prop]?.type))
        out.push(
          `${was.name}: input ${prop} type ${JSON.stringify(schema.type)} → ${JSON.stringify(inNow[prop]?.type)}`,
        );
    }
    for (const prop of is.input.required ?? [])
      if (!(was.input.required ?? []).includes(prop))
        out.push(`${was.name}: input ${prop} now required`);
    for (const prop of was.output.required ?? []) {
      if (!(is.output.required ?? []).includes(prop))
        out.push(`${was.name}: output ${prop} no longer always there`);
      else if (
        JSON.stringify(was.output.properties?.[prop]?.type) !==
        JSON.stringify(is.output.properties?.[prop]?.type)
      )
        out.push(`${was.name}: output ${prop} type changed`);
    }
  }
  return out;
}

describe("MCP contract across versions (W-1187)", () => {
  test("the tool contract matches mcp-contract/next.json", async () => {
    const now = currentContract();
    const file = join(CONTRACT_DIR, "next.json");
    if (process.env["EMVB_UPDATE_CONTRACT"] === "1")
      await Bun.write(file, `${JSON.stringify(now, null, 2)}\n`);
    const committed = (await Bun.file(file).json()) as Contract;
    // Tool by tool, so a failure names the tool whose contract moved.
    expect(now.map((tool) => tool.name)).toEqual(committed.map((tool) => tool.name));
    for (const [i, tool] of now.entries()) expect(tool).toEqual(committed[i] as Contract[number]);
  });

  test("every released contract still holds", async () => {
    const releases = readdirSync(CONTRACT_DIR).filter((f) => /^\d+\.\d+\.\d+\.json$/.test(f));
    expect(releases.length).toBeGreaterThan(0);
    const now = currentContract();
    for (const release of releases) {
      const old = JSON.parse(readFileSync(join(CONTRACT_DIR, release), "utf8")) as Contract;
      expect({ release, breaks: contractBreaks(old, now) }).toEqual({ release, breaks: [] });
    }
  });

  test("the compatibility check sees a removed tool, a new required input and a lost output", () => {
    const now = currentContract();
    const [first, ...rest] = now as [Contract[number], ...Contract];
    expect(contractBreaks(now, rest)).toEqual([`${first.name}: tool removed`]);
    const stricter = structuredClone(now);
    (stricter[0] as Contract[number]).input.required = [
      ...((stricter[0] as Contract[number]).input.required ?? []),
      "extra",
    ];
    (stricter[1] as Contract[number]).output.required = [];
    expect(contractBreaks(now, stricter)).toEqual([
      `${first.name}: input extra now required`,
      ...((now[1] as Contract[number]).output.required ?? []).map(
        (p) => `${(now[1] as Contract[number]).name}: output ${p} no longer always there`,
      ),
    ]);
  });
});
