import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import * as fc from "fast-check";
import type { ContentPort } from "../../src/astro/content-port.ts";
import { bindingDataFor } from "../../src/astro/request-data.ts";
import { applyProposal } from "../../src/core/proposals.ts";
import { emptyDesign } from "../../src/core/schema/design.ts";
import type { Layout } from "../../src/core/schema/layout.ts";
import { designArb } from "../arbitraries/design.ts";
import { fcParams } from "../arbitraries/fc.ts";
import { layoutArb } from "../arbitraries/layout.ts";
import { hostileText } from "../arbitraries/strings.ts";
import { mutatedArb } from "../arbitraries/untrusted.ts";
import { s1Page } from "../fixtures/layouts.ts";
import { checkPrototypes } from "../fuzz/targets.ts";
import { createTestRuntime, ROLES, userWithRole } from "./runtime.ts";

/**
 * W-1177: hostile and prototype-keyed documents through EmVB's write paths on a real runtime.
 * Every answer is a result or a typed refusal (never a 5xx), nothing stored or read back has a
 * foreign prototype, `Object.prototype` stays clean, a style draft never reaches the public
 * `design` route, and a proposal applies once: replayed after the page moved on, it is stale.
 */

let t: Awaited<ReturnType<typeof createTestRuntime>>;
const editor = userWithRole(ROLES.editor);
let revision: string | null = null;
let published: unknown;

beforeAll(async () => {
  t = await createTestRuntime();
  await t.agentSettings({ mcpEnabled: true });
  const saved = await t.route("design/save", {
    user: editor,
    body: { design: emptyDesign(), revision: null },
  });
  revision = (saved.body["data"] as { revision: string }).revision;
  await t.route("design/publish", { user: editor, body: { publishedRevision: null } });
  published = (await t.route("design")).body;
});
afterAll(async () => {
  await t.dispose();
});

describe("hostile input on the server (W-1177)", () => {
  test("style drafts: typed answers, no pollution, never on the public route", async () => {
    await fc.assert(
      fc.asyncProperty(mutatedArb(designArb({ text: hostileText }), 3), async (design) => {
        const saved = await t.route("design/save", { user: editor, body: { design, revision } });
        expect(saved.status).toBeLessThan(500);
        if (saved.status === 200) revision = (saved.body["data"] as { revision: string }).revision;
        const draft = await t.route("design/draft", { user: editor });
        checkPrototypes(draft.body, "design/draft");
        expect((await t.route("design")).body).toEqual(published as Record<string, unknown>);
      }),
      fcParams({ numRuns: Math.min(fcParams().numRuns ?? 100, 200) }),
    );
  });

  test("layouts through content saves: typed answers, nothing foreign stored", async () => {
    await fc.assert(
      fc.asyncProperty(
        mutatedArb(layoutArb({ maxDepth: 3, text: hostileText }), 3),
        async (layout) => {
          const result = (await t.savePage({ title: "Adversarial", layout })) as {
            success: boolean;
            data?: { item: { data: unknown } };
            error?: { code: string };
          };
          expect(result.error?.code ?? "").not.toBe("INTERNAL_ERROR");
          checkPrototypes(result.data?.item.data, "stored page");
        },
      ),
      fcParams({ numRuns: Math.min(fcParams().numRuns ?? 100, 200) }),
    );
  });

  test("a proposal applies once: replayed after the page moved on, it is refused as stale", async () => {
    const created = (await t.savePage({ title: "Replay", layout: s1Page() })) as unknown as {
      data: { item: { id: string } };
    };
    const pageId = created.data.item.id;
    const outline = async () =>
      (
        (await t.mcp("list_page_outline", { pageId })) as {
          data: { baseRevision: string; baseDesignRevision: string | null };
        }
      ).data;
    const base = await outline();
    const made = (await t.mcp("propose_changes", {
      pageId,
      baseRevision: base.baseRevision,
      baseDesignRevision: base.baseDesignRevision,
      ops: [{ kind: "update", id: "head0001", set: { props: { text: "Proposed" } } }],
    })) as { success: boolean; data: { proposalId: string } };
    expect(made.success).toBe(true);
    const stored = await t.route("proposals/get", {
      user: editor,
      body: { id: made.data.proposalId },
    });
    const proposal = (stored.body["data"] as { record: { proposal: unknown } }).record.proposal;
    const layoutOf = async () =>
      ((await t.mcp("get_layout", { pageId })) as { data: { layout: unknown; rev: string } }).data;
    const designRevision = (proposal as { baseDesignRevision: string | null }).baseDesignRevision;
    const before = await layoutOf();
    const first = applyProposal(
      {
        layout: before.layout as never,
        design: emptyDesign(),
        revision: before.rev,
        designRevision,
      },
      proposal,
    );
    expect(first.ok).toBe(true);
    // The person accepts it: the page is saved, so its revision moves on.
    const accepted = (await t.mcp("update_element", {
      pageId,
      nodeId: "head0001",
      set: { props: { text: "Proposed" } },
    })) as { success: boolean };
    expect(accepted.success).toBe(true);
    const after = await layoutOf();
    const replay = applyProposal(
      { layout: after.layout as never, design: emptyDesign(), revision: after.rev, designRevision },
      proposal,
    );
    expect(replay.ok).toBe(false);
  });
});

describe("Loops on the public page (W-1177)", () => {
  test("whatever a Loop's props and the visitor's URL say, Loops ask EmDash for published entries only", async () => {
    const asked: unknown[] = [];
    let queried = 0;
    const content = {
      decodeSlug: (value: string | undefined) => value,
      getEntry: async () => ({ entry: null }),
      getCollection: async (_collection: string, filter: unknown) => {
        asked.push(filter);
        return { entries: [] };
      },
      getTaxonomyTerms: async () => ({ data: [{ slug: "news", label: "News" }] }),
      getTerm: async () => null,
      getSiteSettings: async () => ({}),
      pluginHandler: () => async () => ({}),
    } as unknown as ContentPort;
    const value = fc.constantFrom(
      "draft",
      "published",
      "news",
      "a",
      "status=draft",
      "x;status=draft",
    );
    // Mostly filters the pattern accepts (else the Loop has none), some hostile text.
    const filter = fc.oneof(
      {
        weight: 4,
        arbitrary: fc
          .array(
            fc.tuple(
              fc.constantFrom("status", "category", "tag", "deleted_at", "__proto__"),
              value,
            ),
            {
              minLength: 1,
              maxLength: 6,
            },
          )
          .map((pairs) => pairs.map(([k, v]) => `${k}=${v}`).join("; ")),
      },
      { weight: 1, arbitrary: hostileText },
    );
    await fc.assert(
      fc.asyncProperty(
        fc.record({
          collection: fc.constantFrom("posts", "team"),
          filter,
          filterTaxonomy: fc.constantFrom("category", "tag", "status"),
          sortControls: fc.boolean(),
          relatedBy: fc.constantFrom(undefined, "category", "tag"),
          order: fc.oneof(fc.constantFrom("newest", "oldest", "title"), hostileText),
        }),
        fc.dictionary(
          fc.constantFrom("emvb-loop0001-term", "emvb-loop0001-order", "status", "preview"),
          value,
        ),
        async (props, query) => {
          asked.length = 0;
          const layout = {
            schemaVersion: 18,
            root: {
              id: "root0001",
              type: "container",
              props: {},
              children: [{ id: "loop0001", type: "loop", props, children: [] }],
            },
          } as unknown as Layout;
          const url = new URL("https://site.test/blog");
          for (const [k, v] of Object.entries(query)) url.searchParams.set(k, v);
          await bindingDataFor(
            layout,
            url,
            undefined,
            [],
            {
              post: {
                id: "p1",
                title: "P",
                taxonomyTerms: { category: ["news"], tag: ["a"] },
              } as never,
            },
            content,
          );
          for (const f of asked) expect((f as { status?: unknown }).status).toBe("published");
          queried += asked.length;
        },
      ),
      fcParams(),
    );
    // Not vacuous: most runs reach EmDash.
    expect(queried).toBeGreaterThan((fcParams().numRuns ?? 100) / 2);
  });
});
