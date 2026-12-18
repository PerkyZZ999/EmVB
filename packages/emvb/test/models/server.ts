import { expect } from "bun:test";
import * as fc from "fast-check";
import type { UserInfo } from "emdash/internal/plugin-test-runtime";
import { PAGES_COLLECTION } from "../../src/constants.ts";
import { MAX_PROPOSALS } from "../../src/core/limits.ts";
import { resolveEmVBPageWith } from "../../src/astro/resolve.ts";
import type { ContentPort } from "../../src/astro/content-port.ts";
import { stableJson } from "../../src/core/stable-json.ts";
import type { Layout } from "../../src/core/index.ts";
import {
  callers,
  changedTables,
  dataOf,
  MCP_BOOKKEEPING,
  next,
  type Json,
} from "../server/callers.ts";
import { EMDASH_DELETE_HOOK_HAS_ACTOR, EMDASH_HAS_EDITED_BY } from "../server/emdash-version.ts";
import { createTestRuntime } from "../server/runtime.ts";
import { heading, s1Page } from "../fixtures/layouts.ts";

/**
 * W-1165: the server reference model. One EmDash runtime with EmVB (`createTestRuntime`), driven by
 * `fc.commands` as several people and an agent would, beside a model of what each step must leave:
 * every page's draft and published layout, the style draft and the published design, the agent
 * settings, and how many agent log entries there are. After every step the site must match it.
 *
 * Invariants checked after every step (`check`):
 * - Published layouts and the published design change only on a publish (manual, by an agent, or
 *   by the scheduler): the public page HTML (EmVB's own `resolveEmVBPageWith` over what EmDash
 *   serves the public) equals the HTML of the model's published state, and `design` returns the
 *   model's published design. Drafts never reach either.
 * - Every accepted write is in storage (the draft read back is the model's), a refused or 409
 *   write changed nothing (the database is as before, bookkeeping aside).
 * - The agent log holds exactly one entry per agent write, naming the tool, page and new rev.
 * - The newest saved version of a page is its draft; the newest Site styles history entry is the
 *   last style write.
 */

// ======== SWITCH: EmDash MCP writes follow EmVB's agent settings ========
// Charles decided (2026-12-04): PM-2, EmDash's own MCP `content_create`/`content_update` of an EmVB
// layout is refused while EmVB agent access is off; and an agent's unpublish or delete through
// EmDash's MCP needs agent access and "publish pages" on. Built in W-1175 (`EmDashMcpWrite`,
// `EmDashMcpRemove`).
const EMDASH_MCP_FOLLOWS_AGENT_SETTINGS = true;
// What EmDash tells EmVB's hooks: `content_create`/`content_update` reach `content:beforeSave` with
// the actor as `{ id, role }` (no source, like an admin save), so EmVB can't tell those agents from
// people and they go through. `content:beforeDelete` gets the actor from EmDash 1.8 on (none on
// 1.4–1.7). See test/server/agent-gates.test.ts. Flip the save one when EmDash passes the source.
const EMDASH_SAVE_HOOK_KNOWS_AGENT = false;
const EMDASH_DELETE_HOOK_KNOWS_AGENT = EMDASH_DELETE_HOOK_HAS_ACTOR;

type Runtime = Awaited<ReturnType<typeof createTestRuntime>>;
type Settings = { mcpEnabled: boolean; publishPages: boolean; publishStyles: boolean };

const person = (tag: string, role: number): UserInfo => ({
  id: `sm-${tag}`,
  email: `${tag}@example.test`,
  name: tag,
  role,
  createdAt: "2026-12-04T00:00:00.000Z",
});

/** Two editors, an admin and a contributor. Agents act for a person (their token's user). */
export const PEOPLE = {
  editorA: person("editor-a", 40),
  editorB: person("editor-b", 40),
  admin: person("admin", 50),
  contributor: person("contributor", 20),
} as const;
type Who = keyof typeof PEOPLE;
const EDITORS: Who[] = ["editorA", "editorB", "admin"];

// ------------------------------------------------------------------ the site under test

/**
 * Sequences per run: EMVB_FC_RUNS up to 100 (PR), a tenth of it above (nightly's 10,000 cases per
 * property make 1,000 model sequences, as PLAN_1.7 sizes them).
 */
export function modelRuns(): number {
  const runs = Number(process.env["EMVB_FC_RUNS"] ?? "");
  if (!Number.isInteger(runs) || runs <= 0) return 100;
  return runs <= 100 ? runs : Math.max(100, Math.round(runs / 10));
}

export type Site = {
  t: Runtime;
  call: ReturnType<typeof callers>;
  clock: { now: number };
};

export async function createSite(): Promise<Site> {
  const clock = { now: Date.parse("2026-12-04T12:00:00.000Z") };
  const t = await createTestRuntime({ now: () => new Date(clock.now) });
  const call = callers(() => t.runtime);
  // Co-editors EmVB looks up by id (S-04).
  const db = t.runtime.db as unknown as {
    insertInto(t: string): { values(v: Json[]): { execute(): Promise<unknown> } };
  };
  await db
    .insertInto("users")
    .values(
      Object.values(PEOPLE).map((p) => ({
        id: p.id,
        email: p.email,
        name: p.name,
        role: p.role,
        email_verified: 1,
        disabled: 0,
      })),
    )
    .execute();
  // Agents start allowed everything, so sequences reach the agent paths; Settings steps toggle.
  await t.agentSettings({ mcpEnabled: true, publishPages: true, publishStyles: true });
  return { t, call, clock };
}

// ------------------------------------------------------------------ the model

type PageModel = {
  id: string;
  slug: string;
  draft: Layout;
  /** Null while the page isn't public. */
  published: Layout | null;
  rev: string;
  /** Revs this page had before; a write naming one must be refused. */
  oldRevs: string[];
  scheduledAt: number | null;
  open: Set<Who>;
};

export type Model = {
  pages: PageModel[];
  design: {
    draft: Json | null;
    revision: string | null;
    published: Json;
    publishedRevision: string | null;
    oldRevisions: string[];
    oldPublished: string[];
    /** The last style write the history must show first (kind, by), once there was one here. */
    last: { kind: "draft" | "publish"; by: "editor" | "agent"; design: Json } | null;
  };
  settings: Settings;
  settingsRevision: string | null;
  agentLog: number;
  sections: Set<string>;
  proposals: Map<string, { page: number; by: Who }>;
  /** Pending proposals on the whole site, earlier sequences' included (at most MAX_PROPOSALS). */
  proposalsStored: number;
  versionNames: Map<string, string>;
};

/** Everything the model reads at the start of a sequence (the runtime is shared between runs). */
export async function initialModel(site: Site, pageCount = 2): Promise<Model> {
  const { call, t } = site;
  const admin = PEOPLE.admin;
  const agents = dataOf(await call.http("agents", { user: admin }));
  const draft = dataOf(await call.http("design/draft", { user: admin }));
  const pages: PageModel[] = [];
  for (let i = 0; i < pageCount; i++) {
    const layout = s1Page();
    // oxlint-disable-next-line no-await-in-loop -- pages made one after another
    const made = (await t.runtime.handleContentCreate(PAGES_COLLECTION, {
      data: { title: `Model page ${next()}`, layout },
      actor: { id: PEOPLE.editorA.id, role: 40 },
    })) as { success: boolean; data: { item: { id: string; slug: string }; _rev: string } };
    if (!made.success) throw new Error("setup page");
    pages.push({
      id: made.data.item.id,
      slug: made.data.item.slug,
      draft: layout,
      published: null,
      rev: made.data["_rev"],
      oldRevs: [],
      scheduledAt: null,
      open: new Set(),
    });
  }
  const sections = dataOf(await call.http("saved-sections", { user: admin }))["items"] as {
    id: string;
  }[];
  return {
    pages,
    design: {
      draft: draft["unpublished"] || draft["revision"] ? (draft["design"] as Json) : null,
      revision: (draft["revision"] ?? null) as string | null,
      published: draft["published"] as Json,
      publishedRevision: (draft["publishedRevision"] ?? null) as string | null,
      oldRevisions: [],
      oldPublished: [],
      last: null,
    },
    settings: agents["settings"] as Settings,
    settingsRevision: (agents["revision"] ?? null) as string | null,
    agentLog: await storedCount(site, "agentlog"),
    sections: new Set(sections.map((s) => s.id)),
    proposals: new Map(),
    proposalsStored: await storedCount(site, "emvb_proposals"),
    versionNames: new Map(),
  };
}

// ------------------------------------------------------------------ reading the site

type Row = { id: string; status: string; layout: string | null; deleted_at: string | null };

async function liveRow(site: Site, id: string): Promise<Row | undefined> {
  const db = site.t.runtime.db as unknown as {
    selectFrom(t: string): {
      selectAll(): { where(c: string, o: string, v: string): { executeTakeFirst(): Promise<Row> } };
    };
  };
  return db
    .selectFrom(`ec_${PAGES_COLLECTION}`)
    .selectAll()
    .where("id", "=", id)
    .executeTakeFirst();
}

/** Rows in one of EmVB's plugin storage collections. */
async function storedCount(site: Site, collection: string): Promise<number> {
  const db = site.t.runtime.db as unknown as {
    selectFrom(t: string): {
      selectAll(): {
        where(
          c: string,
          o: string,
          v: string,
        ): {
          where(c: string, o: string, v: string): { execute(): Promise<Json[]> };
        };
      };
    };
  };
  const rows = await db
    .selectFrom("_plugin_storage")
    .selectAll()
    .where("plugin_id", "=", "emvb")
    .where("collection", "=", collection)
    .execute();
  return rows.length;
}

async function newestAgentEntry(site: Site): Promise<Json | undefined> {
  const activity = dataOf(await site.call.http("agents", { user: PEOPLE.admin }))["activity"] as
    | Json[]
    | undefined;
  return activity?.[0];
}

async function draftOf(site: Site, id: string): Promise<unknown> {
  const got = (await site.t.runtime.handleContentGet(PAGES_COLLECTION, id)) as {
    data?: { item: { data: Json } };
  };
  return got.data?.item.data["layout"];
}

type Revision = { id: string; data: { layout: unknown } };
/** The page's saved versions, newest first, as the timeline lists them. */
async function versionsOf(site: Site, id: string): Promise<Revision[]> {
  const list = (await (
    site.t.runtime as unknown as {
      handleRevisionList(c: string, id: string, o: Json): Promise<{ data: { items: Revision[] } }>;
    }
  ).handleRevisionList(PAGES_COLLECTION, id, {})) as { data: { items: Revision[] } };
  return list.data.items;
}

const parse = (raw: unknown): unknown => (typeof raw === "string" ? JSON.parse(raw) : raw);

/** EmDash's public read (W-1165): published, not deleted, the live columns. */
function publicPort(
  entry: (slug: string) => Promise<{ id: string; data: Json } | null>,
  design: () => Promise<Json>,
): ContentPort {
  return {
    decodeSlug: (s: string | undefined) => s ?? null,
    getEntry: async (_c: string, slug: string) => ({ entry: await entry(slug), isPreview: false }),
    getCollection: async () => ({ entries: [] }),
    getTerm: async () => null,
    getSiteSettings: async () => ({}),
    pluginHandler: () => async () => ({ data: { design: await design() } }),
  } as unknown as ContentPort;
}

const astroFor = (slug: string) => ({
  params: { slug },
  url: new URL(`http://site.test/${slug}`),
  locals: {},
});

async function publicHtml(port: ContentPort, slug: string): Promise<string | null> {
  const page = await resolveEmVBPageWith(port, astroFor(slug) as never, { slug });
  return page ? `${page.css}\n${page.html}` : null;
}

/** The whole site against the model. */
export async function check(site: Site, m: Model): Promise<void> {
  const { call } = site;
  const publicDesign = dataOf(await call.http("design", {}))["design"] as Json;
  expect(stableJson(publicDesign)).toBe(stableJson(m.design.published));
  const real = publicPort(
    async (slug) => {
      const page = m.pages.find((p) => p.slug === slug);
      const row = page && (await liveRow(site, page.id));
      if (!row || row.status !== "published" || row.deleted_at) return null;
      return { id: row.id, data: { id: row.id, layout: parse(row.layout) } };
    },
    async () => publicDesign,
  );
  const modelled = publicPort(
    async (slug) => {
      const page = m.pages.find((p) => p.slug === slug);
      return page?.published
        ? { id: page.id, data: { id: page.id, layout: page.published } }
        : null;
    },
    async () => m.design.published,
  );
  for (const page of m.pages) {
    // oxlint-disable-next-line no-await-in-loop -- one page at a time
    const [got, want, draft] = await Promise.all([
      publicHtml(real, page.slug),
      publicHtml(modelled, page.slug),
      draftOf(site, page.id),
    ]);
    expect({ page: page.slug, public: got }).toEqual({ page: page.slug, public: want });
    expect({ page: page.slug, draft: stableJson(parse(draft)) }).toEqual({
      page: page.slug,
      draft: stableJson(page.draft),
    });
    // oxlint-disable-next-line no-await-in-loop -- one page at a time
    const [newest] = await versionsOf(site, page.id);
    // A new page has no saved version until its first save or publish.
    if (newest)
      expect({ page: page.slug, newest: stableJson(parse(newest?.data.layout)) }).toEqual({
        page: page.slug,
        newest: stableJson(page.draft),
      });
  }
  const styles = dataOf(await call.http("design/draft", { user: PEOPLE.admin }));
  expect(stableJson(styles["design"])).toBe(stableJson(m.design.draft ?? m.design.published));
  expect(styles["revision"] ?? null).toBe(m.design.revision);
  expect(styles["publishedRevision"] ?? null).toBe(m.design.publishedRevision);
  expect(await storedCount(site, "agentlog")).toBe(m.agentLog);
  expect(await storedCount(site, "emvb_proposals")).toBe(m.proposalsStored);
}

// ------------------------------------------------------------------ commands

type Cmd = fc.AsyncCommand<Model, Site>;

/** A command whose expected outcome the model decides before it runs. */
abstract class Step implements Cmd {
  abstract toString(): string;
  check(_m: Readonly<Model>) {
    return true;
  }
  abstract act(m: Model, s: Site): Promise<void>;
  async run(m: Model, s: Site) {
    await this.act(m, s);
    await check(s, m);
  }
}

/** Runs `write`, which the model says must be refused: same database afterwards. */
async function unchanged(s: Site, write: () => Promise<void>, bookkeeping = false) {
  // EmDash registers a plugin storage's indexes on its first use, whatever the call.
  const ignore = (table: string, row: Json) =>
    table === "_plugin_indexes" || (bookkeeping && MCP_BOOKKEEPING(table, row));
  const before = await s.call.snapshot(ignore);
  await write();
  const after = await s.call.snapshot(ignore);
  expect(changedTables(before, after)).toEqual([]);
}

const pageOf = (m: Model, i: number) => m.pages[i % m.pages.length] as PageModel;
const revFor = (p: PageModel, stale: boolean) =>
  stale && p.oldRevs.length > 0 ? (p.oldRevs.at(-1) as string) : p.rev;
const isStale = (p: PageModel, stale: boolean) => stale && p.oldRevs.length > 0;
const moved = (p: PageModel, rev: string) => {
  if (rev !== p.rev) p.oldRevs.push(p.rev);
  p.rev = rev;
};
const textOf = (layout: Layout, id: string) =>
  (layout.root.children?.find((c) => c.id === id)?.props as { text?: string } | undefined)?.text;
const withText = (layout: Layout, text: string, id = "head0001"): Layout => {
  const copy = structuredClone(layout);
  const first = copy.root.children?.find((c) => c.id === id);
  if (first) first.props = { ...first.props, text };
  else copy.root.children = [...(copy.root.children ?? []), heading("head0001", text)];
  return copy;
};

type Result = { success: boolean; data?: { _rev?: string }; error?: { code: string } };

/** Who else was in the co-editing room (EmDash 1.5 `editedBy`, S-04): none, or one more. */
type Room = "alone" | "editorB" | "contributor" | "unknown";
const ROOM_ID: Record<Exclude<Room, "alone">, string> = {
  editorB: PEOPLE.editorB.id,
  contributor: PEOPLE.contributor.id,
  unknown: "sm-nobody",
};

class SaveDraft extends Step {
  constructor(
    readonly who: Who,
    readonly page: number,
    readonly stale: boolean,
    readonly room: Room = "alone",
  ) {
    super();
  }
  toString() {
    return `SaveDraft(${this.who}, page ${this.page}${this.stale ? ", stale rev" : ""}${this.room === "alone" ? "" : `, with ${this.room}`})`;
  }
  async act(m: Model, s: Site) {
    const p = pageOf(m, this.page);
    const layout = withText(p.draft, `Draft ${next()}`);
    const save = () =>
      s.t.runtime.handleContentUpdate(PAGES_COLLECTION, p.id, {
        data: { layout },
        _rev: revFor(p, this.stale),
        actor: { id: PEOPLE[this.who].id, role: PEOPLE[this.who].role },
        ...(this.room === "alone" ? {} : { editedBy: [PEOPLE[this.who].id, ROOM_ID[this.room]] }),
      } as never) as Promise<Result>;
    // A save holding a lower role's (or an unknown user's) edits is refused (S-04, fail closed).
    // EmDash 1.4 has no co-editing room (no `editedBy`), so there only the actor counts.
    const lower =
      PEOPLE[this.who].role < 40 ||
      (EMDASH_HAS_EDITED_BY && (this.room === "contributor" || this.room === "unknown"));
    if (lower || isStale(p, this.stale)) {
      let result: Result | undefined;
      await unchanged(s, async () => {
        result = await save();
      });
      // EmDash checks the `_rev` before the save hooks run.
      expect(result?.error?.code).toBe(isStale(p, this.stale) ? "CONFLICT" : "SAVE_REJECTED");
      return;
    }
    const result = await save();
    expect(result).toMatchObject({ success: true });
    p.draft = layout;
    moved(p, result.data?.["_rev"] as string);
  }
}

class Publish extends Step {
  constructor(
    readonly page: number,
    readonly via: "person" | "emdash-mcp",
  ) {
    super();
  }
  toString() {
    return `Publish(page ${this.page}, ${this.via})`;
  }
  async act(m: Model, s: Site) {
    const p = pageOf(m, this.page);
    const mcp = this.via === "emdash-mcp";
    const run = () =>
      (
        s.t.runtime as unknown as {
          handleContentPublish(c: string, id: string, o: Json): Promise<Result>;
        }
      ).handleContentPublish(PAGES_COLLECTION, p.id, {
        actor: { id: PEOPLE.editorA.id, role: 40, ...(mcp ? { source: "mcp" } : {}) },
        ...(mcp ? { origin: { source: "mcp" } } : {}),
      });
    if (mcp && !(m.settings.mcpEnabled && m.settings.publishPages)) {
      await unchanged(s, async () => expect((await run()).success).toBe(false));
      return;
    }
    const result = await run();
    expect(result).toMatchObject({ success: true });
    p.published = p.draft;
    p.scheduledAt = null;
    moved(p, result.data?.["_rev"] as string);
  }
}

class Unpublish extends Step {
  constructor(readonly page: number) {
    super();
  }
  toString() {
    return `Unpublish(page ${this.page})`;
  }
  async act(m: Model, s: Site) {
    const p = pageOf(m, this.page);
    const result = await (
      s.t.runtime as unknown as {
        handleContentUnpublish(c: string, id: string, o: Json): Promise<Result>;
      }
    ).handleContentUnpublish(PAGES_COLLECTION, p.id, {
      actor: { id: PEOPLE.editorA.id, role: 40 },
    });
    // Unpublishing a page that isn't public is a no-op success; either way a pending schedule
    // is dropped (it stays offline).
    expect(result).toMatchObject({ success: true });
    p.published = null;
    p.scheduledAt = null;
    moved(p, result.data?.["_rev"] as string);
  }
}

class Schedule extends Step {
  constructor(
    readonly page: number,
    readonly inMinutes: number,
  ) {
    super();
  }
  toString() {
    return `Schedule(page ${this.page}, +${this.inMinutes} min)`;
  }
  async act(m: Model, s: Site) {
    const p = pageOf(m, this.page);
    const at = s.clock.now + this.inMinutes * 60_000;
    const result = await (
      s.t.runtime as unknown as {
        handleContentSchedule(c: string, id: string, at: string, o: Json): Promise<Result>;
      }
    ).handleContentSchedule(PAGES_COLLECTION, p.id, new Date(at).toISOString(), {
      actor: { id: PEOPLE.editorA.id, role: 40 },
    });
    expect(result).toMatchObject({ success: true });
    p.scheduledAt = at;
    moved(p, result.data?.["_rev"] as string);
  }
}

/** The clock moves on and EmDash's scheduler runs: due pages go live with their draft then. */
class Tick extends Step {
  constructor(readonly minutes: number) {
    super();
  }
  toString() {
    return `Tick(+${this.minutes} min)`;
  }
  async act(m: Model, s: Site) {
    s.clock.now += this.minutes * 60_000;
    await s.t.runtime.runScheduledTasks();
    for (const p of m.pages) {
      if (p.scheduledAt === null || p.scheduledAt > s.clock.now) continue;
      p.published = p.draft;
      p.scheduledAt = null;
      // oxlint-disable-next-line no-await-in-loop -- the new rev of each published page
      const got = (await s.t.runtime.handleContentGet(PAGES_COLLECTION, p.id)) as {
        data: { _rev: string };
      };
      moved(p, got.data["_rev"]);
    }
  }
}

/** An agent's page write through an EmVB MCP tool, as `who`'s token. */
class AgentEdit extends Step {
  constructor(
    readonly who: Who,
    readonly tool: "update_element" | "add_element" | "remove_element" | "move_element",
    readonly page: number,
    readonly rev: "fresh" | "stale" | "none",
    /** editorB opens the page in the editor just before (W-929); random Presence steps rarely line up. */
    readonly whileOpen = false,
  ) {
    super();
  }
  toString() {
    return `AgentEdit(${this.who}, ${this.tool}, page ${this.page}, ${this.rev} rev${this.whileOpen ? ", page open" : ""})`;
  }
  input(p: PageModel): Json {
    const expectedRev = this.rev === "none" ? {} : { expectedRev: revFor(p, this.rev === "stale") };
    const children = p.draft.root.children ?? [];
    const last = children.at(-1)?.id ?? "head0001";
    switch (this.tool) {
      case "update_element":
        return {
          pageId: p.id,
          nodeId: "head0001",
          set: { props: { text: `Agent ${next()}` } },
          ...expectedRev,
        };
      case "add_element":
        return {
          pageId: p.id,
          parentId: "root0001",
          element: { type: "heading", props: { text: `Added ${next()}`, level: 2 } },
          ...expectedRev,
        };
      case "remove_element":
        return { pageId: p.id, nodeId: last, ...expectedRev };
      case "move_element":
        return { pageId: p.id, nodeId: last, parentId: "root0001", index: 0, ...expectedRev };
    }
  }
  refusal(m: Model, p: PageModel): string | null {
    if (!m.settings.mcpEnabled) return "FORBIDDEN";
    if (p.open.size > 0) return "PAGE_OPEN";
    if (this.rev === "stale" && p.oldRevs.length > 0) return "CONFLICT";
    const ids = (p.draft.root.children ?? []).map((c) => c.id);
    if (this.tool === "update_element" && !ids.includes("head0001")) return "REFUSED";
    if ((this.tool === "remove_element" || this.tool === "move_element") && ids.length === 0)
      return "REFUSED";
    return null;
  }
  async act(m: Model, s: Site) {
    const p = pageOf(m, this.page);
    if (this.whileOpen) await new Presence("editorB", this.page, true).act(m, s);
    const input = this.input(p);
    const refusal = this.refusal(m, p);
    const call = () => s.call.tool(this.tool, input, PEOPLE[this.who]);
    if (refusal) {
      await unchanged(s, async () => expect((await call()).error?.code).toBe(refusal), true);
      return;
    }
    const result = await call();
    expect(result).toMatchObject({ success: true });
    const out = result.data as { rev: string; changed: string[] };
    const draft = parse(await draftOf(s, p.id)) as Layout;
    const ids = (draft.root.children ?? []).map((c) => c.id);
    const before = (p.draft.root.children ?? []).map((c) => c.id);
    // The write is in storage as the tool describes it.
    if (this.tool === "update_element")
      expect(textOf(draft, "head0001")).toBe(
        (input["set"] as { props: { text: string } }).props.text,
      );
    if (this.tool === "add_element") expect(ids.length).toBe(before.length + 1);
    if (this.tool === "remove_element") expect(ids).not.toContain(input["nodeId"]);
    if (this.tool === "move_element") expect(ids[0]).toBe(input["nodeId"] as string);
    if (out.changed.length === 0) {
      expect(out.rev).toBe(p.rev);
      return;
    }
    p.draft = draft;
    moved(p, out.rev);
    m.agentLog += 1;
    const entry = await newestAgentEntry(s);
    expect(entry).toMatchObject({ tool: this.tool, pageId: p.id, rev: out.rev });
  }
}

class AgentPublish extends Step {
  constructor(
    readonly page: number,
    readonly stale: boolean,
  ) {
    super();
  }
  toString() {
    return `AgentPublish(page ${this.page}${this.stale ? ", stale rev" : ""})`;
  }
  async act(m: Model, s: Site) {
    const p = pageOf(m, this.page);
    const call = () =>
      s.call.tool(
        "publish_page",
        { pageId: p.id, expectedRev: revFor(p, this.stale), confirm: true },
        PEOPLE.editorA,
      );
    const refusal = !m.settings.mcpEnabled
      ? "FORBIDDEN"
      : !m.settings.publishPages
        ? "PUBLISH_DISABLED"
        : isStale(p, this.stale)
          ? "CONFLICT"
          : null;
    if (refusal) {
      await unchanged(s, async () => expect((await call()).error?.code).toBe(refusal), true);
      return;
    }
    const result = await call();
    expect(result).toMatchObject({ success: true });
    p.published = p.draft;
    p.scheduledAt = null;
    moved(p, (result.data as { rev: string }).rev);
    m.agentLog += 1;
    expect(await newestAgentEntry(s)).toMatchObject({ tool: "publish_page", pageId: p.id });
  }
}

/**
 * Restores the page's oldest saved version as its draft: an agent with restore_version, or a
 * person from EmDash's revision history. Either way the draft becomes that version and the
 * published page stays as it was.
 */
class Restore extends Step {
  constructor(
    readonly page: number,
    readonly by: "agent" | "person",
  ) {
    super();
  }
  toString() {
    return `Restore(page ${this.page}, by ${this.by})`;
  }
  async act(m: Model, s: Site) {
    const p = pageOf(m, this.page);
    const oldest = (await versionsOf(s, p.id)).at(-1);
    if (!oldest) return;
    const layout = parse(oldest.data.layout) as Layout;
    if (this.by === "person") {
      const result = (await (
        s.t.runtime as unknown as {
          handleRevisionRestore(id: string, user: string, role: number): Promise<Result>;
        }
      ).handleRevisionRestore(oldest.id, PEOPLE.editorB.id, 40)) as Result;
      expect(result).toMatchObject({ success: true });
      p.draft = layout;
      const got = (await s.t.runtime.handleContentGet(PAGES_COLLECTION, p.id)) as {
        data: { _rev: string };
      };
      moved(p, got.data["_rev"]);
      return;
    }
    const call = () =>
      s.call.tool("restore_version", { pageId: p.id, revisionId: oldest.id }, PEOPLE.editorA);
    const refusal = !m.settings.mcpEnabled ? "FORBIDDEN" : p.open.size > 0 ? "PAGE_OPEN" : null;
    if (refusal) {
      await unchanged(s, async () => expect((await call()).error?.code).toBe(refusal), true);
      return;
    }
    const result = await call();
    expect(result).toMatchObject({ success: true });
    const out = result.data as { rev: string; changed: string[] };
    if (stableJson(layout) === stableJson(p.draft)) {
      expect(out.rev).toBe(p.rev);
      return;
    }
    p.draft = layout;
    moved(p, out.rev);
    m.agentLog += 1;
    expect(await newestAgentEntry(s)).toMatchObject({ tool: "restore_version", rev: out.rev });
  }
}

const MCP_ACTOR = { id: PEOPLE.editorA.id, role: 40, source: "mcp" } as const;
/** The actor EmDash's MCP `content_create`/`content_update` pass (1.4–1.8: no source). */
const SAVE_ACTOR = EMDASH_SAVE_HOOK_KNOWS_AGENT
  ? MCP_ACTOR
  : { id: MCP_ACTOR.id, role: MCP_ACTOR.role };

/** PM-2: EmDash's own MCP `content_update` (or `content_create`) of an EmVB page. */
class EmDashMcpWrite extends Step {
  constructor(
    readonly page: number,
    readonly kind: "update" | "create",
  ) {
    super();
  }
  toString() {
    return `EmDashMcpWrite(${this.kind}${this.kind === "update" ? `, page ${this.page}` : ""})`;
  }
  async act(m: Model, s: Site) {
    const p = pageOf(m, this.page);
    const layout = this.kind === "create" ? s1Page() : withText(p.draft, `EmDash MCP ${next()}`);
    const run = () =>
      (this.kind === "create"
        ? s.t.runtime.handleContentCreate(PAGES_COLLECTION, {
            data: { title: `MCP page ${next()}`, layout },
            actor: SAVE_ACTOR,
          } as never)
        : s.t.runtime.handleContentUpdate(PAGES_COLLECTION, p.id, {
            data: { layout },
            _rev: p.rev,
            actor: SAVE_ACTOR,
          } as never)) as Promise<Result & { data?: { item?: { id: string; slug: string } } }>;
    if (
      EMDASH_MCP_FOLLOWS_AGENT_SETTINGS &&
      EMDASH_SAVE_HOOK_KNOWS_AGENT &&
      !m.settings.mcpEnabled
    ) {
      await unchanged(s, async () => expect((await run()).success).toBe(false));
      return;
    }
    const result = await run();
    expect(result).toMatchObject({ success: true });
    const rev = result.data?.["_rev"] as string;
    if (this.kind === "update") {
      p.draft = layout;
      moved(p, rev);
      return;
    }
    // A few pages at most: later steps pick pages modulo the count.
    if (m.pages.length >= 4) return;
    const item = result.data?.item as { id: string; slug: string };
    m.pages.push({
      id: item.id,
      slug: item.slug,
      draft: layout,
      published: null,
      rev,
      oldRevs: [],
      scheduledAt: null,
      open: new Set(),
    });
  }
}

/**
 * An agent unpublishes or deletes an EmVB page through EmDash's own MCP. A deleted page is in the
 * trash, off the public site; a person then restores it, which brings it back as a draft.
 */
class EmDashMcpRemove extends Step {
  constructor(
    readonly page: number,
    readonly kind: "unpublish" | "delete",
  ) {
    super();
  }
  toString() {
    return `EmDashMcpRemove(${this.kind}, page ${this.page})`;
  }
  async act(m: Model, s: Site) {
    const p = pageOf(m, this.page);
    const runtime = s.t.runtime as unknown as {
      handleContentUnpublish(c: string, id: string, o: Json): Promise<Result>;
      handleContentDelete(c: string, id: string, o: Json): Promise<Result>;
      handleContentRestore(c: string, id: string, o: Json): Promise<Result>;
    };
    const run = () =>
      this.kind === "unpublish"
        ? runtime.handleContentUnpublish(PAGES_COLLECTION, p.id, {
            actor: MCP_ACTOR,
            origin: { source: "mcp" },
          })
        : runtime.handleContentDelete(PAGES_COLLECTION, p.id, { actor: MCP_ACTOR });
    const gated =
      EMDASH_MCP_FOLLOWS_AGENT_SETTINGS &&
      (this.kind === "unpublish" || EMDASH_DELETE_HOOK_KNOWS_AGENT);
    if (gated && !(m.settings.mcpEnabled && m.settings.publishPages)) {
      await unchanged(s, async () => expect((await run()).success).toBe(false));
      return;
    }
    const result = await run();
    expect(result).toMatchObject({ success: true });
    p.published = null;
    p.scheduledAt = null;
    if (this.kind === "unpublish") {
      moved(p, result.data?.["_rev"] as string);
      return;
    }
    const gone = await liveRow(s, p.id);
    expect(gone?.deleted_at).toBeTruthy();
    const restored = await runtime.handleContentRestore(PAGES_COLLECTION, p.id, {});
    expect(restored).toMatchObject({ success: true });
    moved(p, restored.data?.["_rev"] as string);
  }
}

class Settings_ extends Step {
  constructor(
    readonly settings: Settings,
    readonly stale: boolean,
  ) {
    super();
  }
  toString() {
    return `Settings(${JSON.stringify(this.settings)}${this.stale ? ", stale" : ""})`;
  }
  async act(m: Model, s: Site) {
    const revision = this.stale ? "stale-revision" : m.settingsRevision;
    const save = () =>
      s.call.http("agents/save", {
        user: PEOPLE.admin,
        body: { settings: this.settings, revision },
      });
    if (this.stale) {
      await unchanged(s, async () => expect((await save()).status).toBe(409));
      return;
    }
    const saved = await save();
    expect(saved.status).toBe(200);
    m.settings = this.settings;
    m.settingsRevision = dataOf(saved)["revision"] as string;
    m.agentLog += 1;
  }
}

/** The editor opens or closes a page (presence lease, D-064). */
class Presence extends Step {
  constructor(
    readonly who: Who,
    readonly page: number,
    readonly open: boolean,
  ) {
    super();
  }
  toString() {
    return `Presence(${this.who}, page ${this.page}, ${this.open ? "open" : "close"})`;
  }
  async act(m: Model, s: Site) {
    const p = pageOf(m, this.page);
    const res = await s.call.http("presence", {
      user: PEOPLE[this.who],
      body: { target: { collection: PAGES_COLLECTION, id: p.id }, open: this.open },
    });
    expect(res.status).toBe(200);
    if (this.open) p.open.add(this.who);
    else p.open.delete(this.who);
  }
}

// ------------------------------------------------------------------ site styles

const designWith = (base: Json, id: string): Json => {
  const design = structuredClone(base) as { variables: { colors: Json[] } };
  design.variables.colors = [
    ...design.variables.colors.filter((c) => !String(c["id"]).startsWith("sm")).slice(-2),
    { id, name: id, value: `#${(next() % 0xffffff).toString(16).padStart(6, "0")}` },
  ];
  return design as unknown as Json;
};

const recordStyle = (m: Model, revision: string) => {
  if (m.design.revision) m.design.oldRevisions.push(m.design.revision);
  m.design.revision = revision;
};

class DesignSave extends Step {
  constructor(
    readonly who: Who,
    readonly stale: boolean,
    readonly restore: boolean,
  ) {
    super();
  }
  toString() {
    return `DesignSave(${this.who}${this.stale ? ", stale" : ""}${this.restore ? ", from history" : ""})`;
  }
  async act(m: Model, s: Site) {
    let design = designWith(m.design.draft ?? m.design.published, `sm${next()}`);
    if (this.restore) {
      // W-1147: restoring = reading a recorded design and saving it as the draft.
      const items = dataOf(await s.call.http("design/history", { user: PEOPLE.editorA }))[
        "items"
      ] as { id: string }[];
      const pick = items.at(-1);
      if (!pick) return;
      const got = await s.call.http("design/history/get", {
        user: PEOPLE.editorA,
        body: { id: pick.id },
      });
      expect(got.status).toBe(200);
      design = dataOf(got)["design"] as Json;
    }
    const stale = this.stale && m.design.oldRevisions.length > 0;
    const revision = stale ? (m.design.oldRevisions.at(-1) as string) : m.design.revision;
    const lower = PEOPLE[this.who].role < 40;
    const save = () =>
      s.call.http("design/save", { user: PEOPLE[this.who], body: { design, revision } });
    if (lower || stale) {
      await unchanged(s, async () => expect((await save()).status).toBe(lower ? 403 : 409));
      return;
    }
    const saved = await save();
    expect(saved.status).toBe(200);
    m.design.draft = design;
    recordStyle(m, dataOf(saved)["revision"] as string);
    m.design.last = { kind: "draft", by: "editor", design };
    await historyShowsLast(s, m);
  }
}

class DesignPublish extends Step {
  constructor(
    readonly who: Who,
    readonly stale: boolean,
  ) {
    super();
  }
  toString() {
    return `DesignPublish(${this.who}${this.stale ? ", stale" : ""})`;
  }
  async act(m: Model, s: Site) {
    const stale = this.stale && m.design.oldPublished.length > 0;
    const publishedRevision = stale
      ? (m.design.oldPublished.at(-1) as string)
      : m.design.publishedRevision;
    const publish = () =>
      s.call.http("design/publish", { user: PEOPLE[this.who], body: { publishedRevision } });
    const refused = !m.design.draft || stale;
    if (refused) {
      await unchanged(s, async () => expect((await publish()).status).toBe(409));
      return;
    }
    const done = await publish();
    expect(done.status).toBe(200);
    m.design.published = m.design.draft as Json;
    if (m.design.publishedRevision) m.design.oldPublished.push(m.design.publishedRevision);
    m.design.publishedRevision = dataOf(done)["revision"] as string;
    m.design.last = { kind: "publish", by: "editor", design: m.design.published };
    await historyShowsLast(s, m);
  }
}

class AgentStyles extends Step {
  constructor(readonly publish: boolean) {
    super();
  }
  toString() {
    return this.publish ? "AgentPublishStyles" : "AgentUpdateStyles";
  }
  async act(m: Model, s: Site) {
    if (this.publish) {
      const call = () =>
        s.call.tool(
          "publish_site_styles",
          { expectedPublishedRevision: m.design.publishedRevision, confirm: true },
          PEOPLE.editorB,
        );
      const refusal = !m.settings.mcpEnabled
        ? "FORBIDDEN"
        : !m.settings.publishStyles
          ? "PUBLISH_DISABLED"
          : !m.design.draft
            ? "REFUSED"
            : null;
      if (refusal) {
        await unchanged(s, async () => expect((await call()).error?.code).toBe(refusal), true);
        return;
      }
      const result = await call();
      expect(result).toMatchObject({ success: true });
      m.design.published = m.design.draft as Json;
      if (m.design.publishedRevision) m.design.oldPublished.push(m.design.publishedRevision);
      m.design.publishedRevision = (result.data as { revision: string }).revision;
      m.design.last = { kind: "publish", by: "agent", design: m.design.published };
      m.agentLog += 1;
      await historyShowsLast(s, m);
      return;
    }
    const id = `sm${next()}`;
    const color = { id, name: id, value: "#123456" };
    const call = () =>
      s.call.tool(
        "update_site_styles",
        { variables: { colors: [color] }, expectedRevision: m.design.revision },
        PEOPLE.editorB,
      );
    if (!m.settings.mcpEnabled) {
      await unchanged(s, async () => expect((await call()).error?.code).toBe("FORBIDDEN"), true);
      return;
    }
    const result = await call();
    expect(result).toMatchObject({ success: true });
    const draft = dataOf(await s.call.http("design/draft", { user: PEOPLE.admin }))[
      "design"
    ] as Json;
    expect(JSON.stringify(draft)).toContain(`"${id}"`);
    m.design.draft = draft;
    recordStyle(m, (result.data as { revision: string }).revision);
    m.design.last = { kind: "draft", by: "agent", design: draft };
    m.agentLog += 1;
    await historyShowsLast(s, m);
  }
}

/** The Site styles history lists the last write first, and keeps its design (W-1147). */
async function historyShowsLast(s: Site, m: Model) {
  const items = dataOf(await s.call.http("design/history", { user: PEOPLE.editorA }))["items"] as {
    id: string;
    kind: string;
    by: string;
  }[];
  const last = m.design.last as NonNullable<Model["design"]["last"]>;
  expect(items[0]).toMatchObject({ kind: last.kind, by: last.by });
  const got = await s.call.http("design/history/get", {
    user: PEOPLE.editorA,
    body: { id: items[0]?.id },
  });
  expect(stableJson(dataOf(got)["design"])).toBe(stableJson(last.design));
}

// ------------------------------------------------------------------ sections, names, proposals, requests

class SaveSection extends Step {
  constructor(readonly page: number) {
    super();
  }
  toString() {
    return `AgentSaveSection(page ${this.page})`;
  }
  async act(m: Model, s: Site) {
    const p = pageOf(m, this.page);
    const elementId = p.draft.root.children?.[0]?.id;
    if (!elementId) return;
    const call = () =>
      s.call.tool(
        "save_section",
        { pageId: p.id, elementId, name: `Section ${next()}` },
        PEOPLE.editorA,
      );
    if (!m.settings.mcpEnabled) {
      await unchanged(s, async () => expect((await call()).error?.code).toBe("FORBIDDEN"), true);
      return;
    }
    const result = await call();
    expect(result).toMatchObject({ success: true });
    m.sections.add(String((result.data as Json)["id"]));
    await sectionsMatch(s, m);
  }
}

class DeleteSection extends Step {
  toString() {
    return "DeleteSection(newest)";
  }
  async act(m: Model, s: Site) {
    const id = [...m.sections].at(-1);
    if (!id) return;
    const res = await s.call.http("saved-sections/delete", { user: PEOPLE.editorB, body: { id } });
    expect(res.status).toBe(200);
    m.sections.delete(id);
    await sectionsMatch(s, m);
  }
}

async function sectionsMatch(s: Site, m: Model) {
  const listed = dataOf(await s.call.http("saved-sections", { user: PEOPLE.editorA }))["items"] as {
    id: string;
  }[];
  expect(listed.map((x) => x.id).toSorted()).toEqual([...m.sections].toSorted());
}

class NameVersion extends Step {
  constructor(readonly page: number) {
    super();
  }
  toString() {
    return `NameVersion(page ${this.page})`;
  }
  async act(m: Model, s: Site) {
    const p = pageOf(m, this.page);
    const revisionId = (await versionsOf(s, p.id))[0]?.id;
    if (!revisionId) return;
    const name = `Version ${next()}`;
    const target = { collection: PAGES_COLLECTION, id: p.id };
    const res = await s.call.http("editor/version-name", {
      user: PEOPLE.editorB,
      body: { target, revisionId, name },
    });
    expect(res.status).toBe(200);
    m.versionNames.set(revisionId, name);
    const ids = [...m.versionNames.keys()];
    const names = await s.call.http("editor/version-names", {
      user: PEOPLE.editorA,
      body: { target, revisionIds: ids },
    });
    const got = new Map(
      (dataOf(names)["names"] as { revisionId: string; name: string }[]).map((n) => [
        n.revisionId,
        n.name,
      ]),
    );
    for (const id of ids) {
      // Names of other pages' versions aren't returned for this page.
      if (got.has(id)) expect(got.get(id)).toBe(m.versionNames.get(id));
    }
    expect(got.get(revisionId)).toBe(name);
  }
}

class Propose extends Step {
  constructor(
    readonly who: Who,
    readonly page: number,
  ) {
    super();
  }
  toString() {
    return `AgentPropose(${this.who}, page ${this.page})`;
  }
  async act(m: Model, s: Site) {
    const p = pageOf(m, this.page);
    const target = p.draft.root.children?.[0]?.id;
    if (!m.settings.mcpEnabled || m.proposals.size >= 4 || !target) return;
    const outline = await s.call.direct("list_page_outline", { pageId: p.id }, PEOPLE[this.who]);
    const call = () =>
      s.call.tool(
        "propose_changes",
        {
          pageId: p.id,
          baseRevision: outline["baseRevision"],
          baseDesignRevision: outline["baseDesignRevision"] ?? null,
          ops: [{ kind: "update", id: target, set: { props: { text: `Proposed ${next()}` } } }],
        },
        PEOPLE[this.who],
      );
    // The site keeps at most MAX_PROPOSALS pending (earlier sequences leave theirs behind).
    if (m.proposalsStored >= MAX_PROPOSALS) {
      await unchanged(s, async () => expect((await call()).error?.code).toBe("REFUSED"), true);
      return;
    }
    const result = await call();
    expect(result).toMatchObject({ success: true });
    m.proposals.set(String((result.data as Json)["proposalId"]), { page: this.page, by: this.who });
    m.proposalsStored += 1;
    m.agentLog += 1;
  }
}

/**
 * The editor accepts a proposal (W-930): applies its ops to the current draft, saves with its
 * `_rev`, labels the version, then closes the proposal with its decision. A second accept of the
 * same proposal finds it gone.
 */
class Accept extends Step {
  constructor(
    readonly who: Who,
    readonly pick: number,
  ) {
    super();
  }
  toString() {
    return `Accept(${this.who}, proposal #${this.pick})`;
  }
  async act(m: Model, s: Site) {
    const ids = [...m.proposals.keys()];
    if (ids.length === 0) return;
    const id = ids[this.pick % ids.length] as string;
    const info = m.proposals.get(id) as { page: number };
    const p = pageOf(m, info.page);
    const got = await s.call.http("proposals/get", { user: PEOPLE[this.who], body: { id } });
    expect(got.status).toBe(200);
    const op = (
      dataOf(got)["record"] as {
        proposal: { ops: { id: string; set: { props: { text: string } } }[] };
      }
    ).proposal.ops[0];
    const layout = withText(p.draft, op?.set.props.text ?? "", op?.id);
    const saved = (await s.t.runtime.handleContentUpdate(PAGES_COLLECTION, p.id, {
      data: { layout },
      _rev: p.rev,
      actor: { id: PEOPLE[this.who].id, role: PEOPLE[this.who].role },
    })) as Result;
    expect(saved).toMatchObject({ success: true });
    p.draft = layout;
    moved(p, saved.data?.["_rev"] as string);
    const target = { collection: PAGES_COLLECTION, id: p.id };
    expect(
      (
        await s.call.http("proposals/accepted", {
          user: PEOPLE[this.who],
          body: { target, accepted: 1 },
        })
      ).status,
    ).toBe(200);
    const closed = await s.call.http("proposals/withdraw", {
      user: PEOPLE[this.who],
      body: { id, decision: { accepted: 1, rejected: 0 } },
    });
    expect(closed.status).toBe(200);
    m.proposals.delete(id);
    m.proposalsStored -= 1;
    m.agentLog += 2;
    // Accepted twice (another tab, a retried request): it is gone, and nothing more is logged.
    await unchanged(s, async () => {
      const again = await s.call.http("proposals/withdraw", {
        user: PEOPLE.editorB,
        body: { id, decision: { accepted: 1, rejected: 0 } },
      });
      expect(again.status).toBe(404);
    });
  }
}

class Withdraw extends Step {
  constructor(
    readonly who: Who,
    readonly pick: number,
  ) {
    super();
  }
  toString() {
    return `AgentWithdraw(${this.who}, proposal #${this.pick})`;
  }
  async act(m: Model, s: Site) {
    const ids = [...m.proposals.keys()];
    if (ids.length === 0 || !m.settings.mcpEnabled) return;
    const id = ids[this.pick % ids.length] as string;
    const info = m.proposals.get(id) as { by: Who };
    const call = () => s.call.tool("withdraw_proposal", { proposalId: id }, PEOPLE[this.who]);
    // S-09: only the proposer's agent, or an admin's, withdraws it.
    if (info.by !== this.who && PEOPLE[this.who].role < 50) {
      await unchanged(s, async () => expect((await call()).error?.code).toBe("FORBIDDEN"), true);
      return;
    }
    expect(await call()).toMatchObject({ success: true });
    m.proposals.delete(id);
    m.proposalsStored -= 1;
    m.agentLog += 1;
  }
}

/** A person's request reaches only their own agent (W-931, S-01). */
class Request_ extends Step {
  constructor(
    readonly who: Who,
    readonly reader: Who,
    readonly page: number,
  ) {
    super();
  }
  toString() {
    return `Request(${this.who} asks, ${this.reader}'s agent reads, page ${this.page})`;
  }
  async act(m: Model, s: Site) {
    const p = pageOf(m, this.page);
    const prompt = `Ask ${next()}`;
    const made = await s.call.http("requests/create", {
      user: PEOPLE[this.who],
      body: { target: { collection: PAGES_COLLECTION, id: p.id }, prompt },
    });
    expect(made.status).toBe(200);
    const requestId = (dataOf(made)["request"] as { id: string }).id;
    if (m.settings.mcpEnabled) {
      const read = await s.call.direct("get_requests", { pageId: p.id }, PEOPLE[this.reader]);
      const seen = (read["requests"] as { requestId: string }[]).some(
        (r) => r.requestId === requestId,
      );
      expect({ reader: this.reader, seen }).toEqual({
        reader: this.reader,
        seen: this.who === this.reader,
      });
    }
    const cancel = () =>
      s.call.http("requests/cancel", { user: PEOPLE[this.who], body: { id: requestId } });
    expect((await cancel()).status).toBe(200);
    // A retried cancel finds nothing and changes nothing.
    await unchanged(s, async () => expect((await cancel()).status).toBe(404));
  }
}

// ------------------------------------------------------------------ the generator

const who = fc.constantFrom<Who>("editorA", "editorB", "admin", "contributor");
const editor = fc.constantFrom<Who>(...EDITORS);
const page = fc.nat(3);
const settingsArb = fc.record({
  mcpEnabled: fc.boolean(),
  publishPages: fc.boolean(),
  publishStyles: fc.boolean(),
});

export const commandArbs: fc.Arbitrary<Cmd>[] = [
  fc
    .tuple(
      who,
      page,
      fc.boolean(),
      fc.constantFrom<Room>("alone", "alone", "editorB", "contributor", "unknown"),
    )
    .map(([w, p, s, r]) => new SaveDraft(w, p, s, r)),
  fc
    .tuple(page, fc.constantFrom("person", "emdash-mcp") as fc.Arbitrary<"person" | "emdash-mcp">)
    .map(([p, v]) => new Publish(p, v)),
  page.map((p) => new Unpublish(p)),
  fc.tuple(page, fc.integer({ min: 1, max: 30 })).map(([p, n]) => new Schedule(p, n)),
  fc.integer({ min: 1, max: 40 }).map((n) => new Tick(n)),
  fc
    .tuple(
      editor,
      fc.constantFrom(
        "update_element",
        "add_element",
        "remove_element",
        "move_element",
      ) as fc.Arbitrary<AgentEdit["tool"]>,
      page,
      fc.constantFrom("fresh", "stale", "none") as fc.Arbitrary<AgentEdit["rev"]>,
      fc.nat(4).map((n) => n === 0),
    )
    .map(([w, tool, p, r, o]) => new AgentEdit(w, tool, p, r, o)),
  fc.tuple(page, fc.boolean()).map(([p, s]) => new AgentPublish(p, s)),
  fc
    .tuple(page, fc.constantFrom<"agent" | "person">("agent", "person"))
    .map(([p, b]) => new Restore(p, b)),
  fc
    .tuple(page, fc.constantFrom<"update" | "create">("update", "update", "create"))
    .map(([p, k]) => new EmDashMcpWrite(p, k)),
  fc
    .tuple(page, fc.constantFrom<"unpublish" | "delete">("unpublish", "delete"))
    .map(([p, k]) => new EmDashMcpRemove(p, k)),
  fc.tuple(settingsArb, fc.boolean()).map(([v, s]) => new Settings_(v, s)),
  fc.tuple(editor, page, fc.boolean()).map(([w, p, o]) => new Presence(w, p, o)),
  fc.tuple(who, fc.boolean(), fc.boolean()).map(([w, s, r]) => new DesignSave(w, s, r)),
  fc.tuple(editor, fc.boolean()).map(([w, s]) => new DesignPublish(w, s)),
  fc.boolean().map((p) => new AgentStyles(p)),
  page.map((p) => new SaveSection(p)),
  fc.constant(new DeleteSection()),
  page.map((p) => new NameVersion(p)),
  fc.tuple(editor, page).map(([w, p]) => new Propose(w, p)),
  fc.tuple(editor, fc.nat(5)).map(([w, i]) => new Accept(w, i)),
  fc.tuple(editor, fc.nat(5)).map(([w, i]) => new Withdraw(w, i)),
  fc.tuple(editor, editor, page).map(([a, b, p]) => new Request_(a, b, p)),
];
