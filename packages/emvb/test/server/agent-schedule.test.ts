import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { s1Page } from "../fixtures/layouts.ts";
import { createTestRuntime, ROLES } from "./runtime.ts";

// W-1175 (S17-02): EmDash's own MCP `content_schedule` checks `content:beforeSchedule`, and the
// scheduler later publishes with origin "scheduler", which `beforePublish` lets through. Without a
// schedule policy an agent could publish an EmVB page a minute later with "publish pages" off.
let t: Awaited<ReturnType<typeof createTestRuntime>>;
beforeEach(async () => {
  t = await createTestRuntime();
});
afterEach(async () => {
  await t.dispose();
});

type Result = { success: boolean; error?: { message: string } };
type Scheduling = {
  handleContentSchedule(
    collection: string,
    id: string,
    scheduledAt: string,
    options: Record<string, unknown>,
  ): Promise<Result>;
};
const newPage = async () => {
  const created = (await t.savePage({ title: "Home", layout: s1Page() })) as {
    data: { item: { id: string } };
  };
  return created.data.item.id;
};
const soon = () => new Date(Date.now() + 60_000).toISOString();
const viaMcp = {
  origin: { source: "mcp" },
  actor: { id: "user-40", role: ROLES.editor, source: "mcp" },
};

describe("scheduling an EmVB page through EmDash's MCP (S17-02)", () => {
  test("is refused while agents may not publish pages", async () => {
    await t.agentSettings({ publishPages: false });
    const pageId = await newPage();
    const runtime = t.runtime as unknown as Scheduling;
    const agent = await runtime.handleContentSchedule("emvb_pages", pageId, soon(), viaMcp);
    expect(agent.success).toBe(false);
    expect(agent.error?.message ?? "").toContain("Agents may not publish");
    const person = await runtime.handleContentSchedule("emvb_pages", pageId, soon(), {
      actor: { id: "user-40", role: ROLES.editor },
    });
    expect(person.success).toBe(true);
  });

  test("is allowed once the admin lets agents publish pages", async () => {
    await t.agentSettings({ publishPages: true });
    const pageId = await newPage();
    const runtime = t.runtime as unknown as Scheduling;
    const agent = await runtime.handleContentSchedule("emvb_pages", pageId, soon(), viaMcp);
    expect(agent.success).toBe(true);
  });
});
