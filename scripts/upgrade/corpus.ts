/**
 * W-1170: fills a running EmDash site that has EmVB set up with the content a real site of that
 * release holds, through the product's own routes (EmDash's content and media APIs, EmVB's plugin
 * routes). The layouts are built with the release's own core (its element defaults, its
 * validator, its saved-section and synced-section helpers), so each fixture holds what that
 * release itself would store. What a release can't take (an element type or a setting it doesn't
 * know) is left out and listed in the manifest.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";

/** The part of a release's `@perkyzz/emvb/core` the seeder uses (present since 1.0.0). */
export type ReleaseCore = {
  ELEMENTS: Record<string, unknown>;
  defaultElement: (type: string, id: string) => Node;
  validateLayout: (doc: unknown) => { ok: true; layout: Layout } | { ok: false; issues: Issue[] };
  validateDesign: (doc: unknown) => { ok: boolean; issues?: Issue[] };
  nestingIssues: (layout: Layout, max?: number) => Issue[];
  snapshotSection?: (
    layout: Layout,
    nodeId: string,
    design: unknown,
    name: string,
    now: string,
  ) => { ok: true; record: unknown } | { ok: false };
  syncedPartLayout?: (layout: Layout, nodeId: string) => Layout | null;
};
type Issue = { path: string; code: string; message: string };
export type Node = {
  id: string;
  type: string;
  props?: Record<string, unknown>;
  children?: Node[];
  [key: string]: unknown;
};
export type Layout = { schemaVersion: number; root: Node };
type Json = Record<string, unknown>;

export type Manifest = {
  release: string;
  pages: { id: string; slug: string; published: boolean }[];
  parts: { id: string; partType: string }[];
  /** Element types the release refused in the kitchen-sink page, with its reason. */
  dropped: { page: string; path: string; message: string }[];
  /** Features this release has no route for (skipped). */
  skipped: string[];
  /** Steps that failed (a fixture with any is not stored). */
  failures: string[];
};

const ROOT = join(import.meta.dir, "../..");
const CASES = join(ROOT, "packages/emvb/test/compat/cases");
const SVG =
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path d="M2 2h20v20H2z"/></svg>';
const at = (value: unknown, ...path: string[]): unknown =>
  path.reduce<unknown>(
    (v, k) => (v !== null && typeof v === "object" ? (v as Json)[k] : undefined),
    value,
  );
const str = (value: unknown) => (typeof value === "string" ? value : "");

/** The compat corpus's case for `name`, as the newest release up to `release` saved it. */
function compatCase(name: string, release: string): Json {
  const versions = ["1.6.0", "1.5.0", "1.4.0", "1.3.0", "1.2.0", "1.1.0", "1.0.0"];
  const pick = versions.find((v) => compareVersions(v, release) <= 0) ?? "1.0.0";
  return JSON.parse(
    readFileSync(join(CASES, `v18-${pick}-playground-${name}.json`), "utf8"),
  ) as Json;
}
function legacyCase(file: string): Json {
  return JSON.parse(readFileSync(join(CASES, file), "utf8")) as Json;
}

export function compareVersions(a: string, b: string): number {
  const pa = a.split(".").map(Number);
  const pb = b.split(".").map(Number);
  for (let i = 0; i < 3; i++) if ((pa[i] ?? 0) !== (pb[i] ?? 0)) return (pa[i] ?? 0) - (pb[i] ?? 0);
  return 0;
}

/** Removes the node a validation or nesting issue points at (`root.children[2]…`). */
export function withoutNodeAt(layout: Layout, path: string): Layout | null {
  const steps = [...path.matchAll(/children\[(\d+)\]/g)].map((m) => Number(m[1]));
  if (steps.length === 0) return null;
  const copy = structuredClone(layout);
  let parent: Node = copy.root;
  for (const index of steps.slice(0, -1)) {
    const next = parent.children?.[index];
    if (!next) return null;
    parent = next;
  }
  const last = steps.at(-1) as number;
  if (!parent.children?.[last]) return null;
  parent.children.splice(last, 1);
  return copy;
}

/**
 * The layout as the release accepts it: nodes it refuses (unknown type, a prop it doesn't
 * know, a wrong parent) are taken out one by one, each listed.
 */
export function pruneFor(
  core: ReleaseCore,
  layout: Layout,
  page: string,
  dropped: Manifest["dropped"],
) {
  let current = layout;
  for (let i = 0; i < 200; i++) {
    const checked = core.validateLayout(current);
    const issue = checked.ok ? core.nestingIssues(checked.layout, 1)[0] : checked.issues[0];
    if (!issue) return checked.ok ? checked.layout : current;
    const next = withoutNodeAt(current, issue.path);
    if (!next) throw new Error(`${page}: ${issue.path} ${issue.message}`);
    dropped.push({ page, path: issue.path, message: issue.message });
    current = next;
  }
  throw new Error(`${page}: too many issues`);
}

const sinkLayout = (children: Node[]): Layout => ({
  schemaVersion: 18,
  root: { id: "kroot000", type: "container", props: {}, children },
});

/**
 * One node of every element type the release knows, with its defaults, as the palette adds it.
 * A type that only goes inside another (a form field, a tab panel, a slide…) goes into the first
 * element the release's own nesting rules accept it in.
 */
export function kitchenSink(core: ReleaseCore): Layout {
  const types = Object.keys(core.ELEMENTS).filter((type) => type !== "container");
  const nodes = types.map((type, i) => core.defaultElement(type, `k${String(i).padStart(7, "0")}`));
  const fits = (children: Node[]) => {
    const checked = core.validateLayout(sinkLayout(children));
    return checked.ok && core.nestingIssues(checked.layout, 1).length === 0;
  };
  const top = nodes.filter((node) => fits([node]));
  for (const node of nodes.filter((n) => !top.includes(n))) {
    const parent = top.find((p) => fits([{ ...p, children: [...(p.children ?? []), node] }]));
    if (parent) parent.children = [...(parent.children ?? []), node];
    else top.push(node);
  }
  return sinkLayout(top);
}

const ids = (node: Node): string[] => [node.id, ...(node.children ?? []).flatMap(ids)];

const heading = (id: string, text: string, level = 2): Node => ({
  id,
  type: "heading",
  props: { text, level },
});

export class Site {
  constructor(
    readonly base: string,
    readonly cookie: string,
  ) {}
  async call(method: string, path: string, body?: unknown, extra: RequestInit = {}) {
    const res = await fetch(`${this.base}${path}`, {
      method,
      headers: {
        cookie: this.cookie,
        "X-EmDash-Request": "1",
        ...(body === undefined || body instanceof FormData
          ? {}
          : { "content-type": "application/json" }),
      },
      body: body === undefined ? undefined : body instanceof FormData ? body : JSON.stringify(body),
      ...extra,
    });
    const text = await res.text();
    let json: unknown = text;
    try {
      json = JSON.parse(text);
    } catch {
      // A plain-text answer stays text.
    }
    return { status: res.status, json };
  }
  plugin(route: string, body?: unknown) {
    return this.call(
      body === undefined ? "GET" : "POST",
      `/_emdash/api/plugins/emvb/${route}`,
      body,
    );
  }
}

/** Signs in with EmDash's dev bypass (dev servers only) and returns the session cookie. */
export async function devSession(base: string): Promise<string> {
  const res = await fetch(`${base}/_emdash/api/setup/dev-bypass?redirect=/_emdash/admin`, {
    redirect: "manual",
  });
  const cookie = res.headers
    .getSetCookie()
    .map((c) => c.split(";")[0])
    .join("; ");
  if (!cookie) throw new Error("no session cookie from the dev bypass");
  return cookie;
}

export async function seedCorpus(site: Site, core: ReleaseCore, release: string, ext: boolean) {
  const manifest: Manifest = {
    release,
    pages: [],
    parts: [],
    dropped: [],
    skipped: [],
    failures: [],
  };
  const fail = (what: string, result: { status: number; json: unknown }) => {
    manifest.failures.push(
      `${what}: ${result.status} ${JSON.stringify(result.json).slice(0, 300)}`,
    );
  };
  const has = (minimum: string) => compareVersions(release, minimum) >= 0;

  // Media through EmDash (R-007): two images pages and posts point at.
  const media: { id: string; url: string; storageKey: string }[] = [];
  for (const [file, type] of [
    ["e2e/fixtures/emvb-pixel.png", "image/png"],
    ["e2e/fixtures/photo-gps.jpg", "image/jpeg"],
  ] as const) {
    const form = new FormData();
    form.append(
      "file",
      new Blob([readFileSync(join(ROOT, file))], { type }),
      file.split("/").at(-1),
    );
    form.append("alt", `Upgrade ${file}`);
    // oxlint-disable-next-line no-await-in-loop -- one upload after another
    const up = await site.call("POST", "/_emdash/api/media", form);
    const id = str(at(up.json, "data", "item", "id"));
    const url = str(at(up.json, "data", "item", "url"));
    if (!id) fail(`media ${file}`, up);
    else media.push({ id, url, storageKey: url.replace(/^.*\/_emdash\/api\/media\/file\//, "") });
  }
  const imageSrc = media[0] ? `/_emdash/api/media/file/${media[0].storageKey}` : "";

  // An uploaded icon (plugin storage).
  const icon = await site.plugin("icons/upload", { name: "upgrade square", svg: SVG });
  if (icon.status !== 200) fail("icon upload", icon);
  const iconId = str(at(icon.json, "data", "icon", "id")) || str(at(icon.json, "data", "id"));

  // A custom font file (1.4+).
  let fontId = "";
  if (has("1.4.0")) {
    const woff2 = readFileSync(join(ROOT, "node_modules/remixicon/fonts/remixicon.woff2"));
    const font = await site.plugin("fonts/upload", {
      name: "upgrade.woff2",
      data: woff2.toString("base64"),
    });
    if (font.status !== 200) fail("font upload", font);
    fontId = str(at(font.json, "data", "font", "id")) || str(at(font.json, "data", "id"));
  } else manifest.skipped.push("fonts/upload");

  // Site styles: the playground's, plus a dark value and a custom font where the release has them.
  const landing = compatCase("landing", release);
  const design = structuredClone(landing["design"]) as Json;
  const colors = at(design, "variables", "colors") as Json[];
  const enriched = structuredClone(design);
  (at(enriched, "variables", "colors") as Json[])[0] = { ...colors[0], dark: "#f5f5f5" };
  if (fontId) {
    (at(enriched, "variables", "fonts") as Json[]).push({
      id: "upgrade-font",
      name: "Upgrade font",
      value: "'Upgrade font', sans-serif",
      faces: [{ fontId, weight: 400, style: "normal" }],
    });
  }
  const designDoc = core.validateDesign(enriched).ok ? enriched : design;
  if (designDoc === design) manifest.skipped.push("design dark value / font faces");
  const saveDesign = async (doc: Json, what: string) => {
    const draft = await site.plugin("design/draft");
    const saved = await site.plugin("design/save", {
      design: doc,
      revision: at(draft.json, "data", "revision") ?? null,
    });
    if (saved.status !== 200) fail(what, saved);
  };
  await saveDesign(designDoc, "design save");
  const draft = await site.plugin("design/draft");
  const pub = await site.plugin("design/publish", {
    publishedRevision: at(draft.json, "data", "publishedRevision") ?? null,
  });
  if (pub.status !== 200) fail("design publish", pub);
  // A later draft that stays unpublished: the editor's working copy must survive too.
  const later = structuredClone(designDoc);
  (at(later, "variables", "colors") as Json[]).push({
    id: "draft-only",
    name: "Draft only",
    value: "#abcdef",
  });
  await saveDesign(later, "design draft save");

  // Content helpers.
  const create = async (collection: string, data: Json, slug: string) => {
    const made = await site.call("POST", `/_emdash/api/content/${collection}`, { data, slug });
    const id = str(at(made.json, "data", "item", "id"));
    if (!id) fail(`create ${collection} ${slug}`, made);
    return id;
  };
  const rev = async (collection: string, id: string) =>
    at((await site.call("GET", `/_emdash/api/content/${collection}/${id}`)).json, "data", "_rev");
  const update = async (collection: string, id: string, data: Json) => {
    const done = await site.call("PUT", `/_emdash/api/content/${collection}/${id}`, {
      data,
      _rev: await rev(collection, id),
    });
    if (done.status !== 200) fail(`update ${collection} ${id}`, done);
  };
  const publish = async (collection: string, id: string) => {
    const done = await site.call("POST", `/_emdash/api/content/${collection}/${id}/publish`, {
      _rev: await rev(collection, id),
    });
    if (done.status !== 200) fail(`publish ${collection} ${id}`, done);
  };

  // Posts for the Loops, with a featured image as the admin stores a picked upload.
  for (const n of [1, 2]) {
    const data: Json = { title: `Upgrade post ${n}`, excerpt: `Excerpt of post ${n}` };
    if (media[0]) {
      data["featured_image"] = {
        id: media[0].id,
        provider: "local",
        filename: "emvb-pixel.png",
        mimeType: "image/png",
        meta: { storageKey: media[0].storageKey },
      };
    }
    // oxlint-disable-next-line no-await-in-loop -- in order, so the Loop's order is stable
    const id = await create("posts", data, `upgrade-post-${n}`);
    // oxlint-disable-next-line no-await-in-loop -- same
    if (id) await publish("posts", id);
  }

  // Theme parts: every location type with conditions, a popup with triggers, a float.
  const part = (children: Node[]): Layout => ({
    schemaVersion: 18,
    root: { id: "proot000", type: "container", props: {}, children },
  });
  const entireSite = {
    schemaVersion: 1,
    rules: [{ id: "all", op: "include", group: "general", name: "entire_site", args: {} }],
  };
  const partSpecs: [string, Json][] = [
    [
      "header",
      {
        layout: part([heading("ph000001", "Upgrade site header")]),
        conditions: entireSite,
      },
    ],
    [
      "footer",
      {
        layout: part([heading("pf000001", "Upgrade site footer", 3)]),
        conditions: entireSite,
      },
    ],
    [
      "popup",
      {
        layout: part([heading("pp000001", "Upgrade popup")]),
        conditions: entireSite,
        triggers: {
          schemaVersion: 1,
          open: [{ type: "delay", ms: 5000 }, { type: "exit_intent" }],
          advanced: { showTimes: 2, devices: ["desktop"] },
        },
      },
    ],
    [
      "float",
      {
        layout: part([heading("pl000001", "Upgrade float bar", 4)]),
        conditions: entireSite,
        float: { schemaVersion: 1, edge: "bottom", dismiss: true },
      },
    ],
    [
      "error_404",
      {
        layout: part([heading("pe000001", "Upgrade not found", 1)]),
        conditions: {
          schemaVersion: 1,
          rules: [
            { id: "default-404", op: "include", group: "singular", name: "not_found", args: {} },
          ],
        },
      },
    ],
    [
      "single_post",
      {
        layout: part([
          { id: "pt000001", type: "post-title", props: {} },
          { id: "pt000002", type: "post-content", props: {} },
        ]),
        conditions: {
          schemaVersion: 1,
          rules: [
            {
              id: "default-posts",
              op: "include",
              group: "singular",
              name: "collection",
              args: { collection: "posts" },
            },
          ],
        },
      },
    ],
    [
      "loop_item",
      {
        layout: part([
          { id: "li000001", type: "post-title", props: {} },
          { id: "li000002", type: "post-excerpt", props: {} },
          { id: "li000003", type: "post-image", props: {} },
        ]),
        conditions: entireSite,
      },
    ],
  ];
  const partIds: Record<string, string> = {};
  for (const [partType, fields] of partSpecs) {
    const layout = pruneFor(core, fields["layout"] as Layout, `part ${partType}`, manifest.dropped);
    // oxlint-disable-next-line no-await-in-loop -- one part after another
    const id = await create(
      "emvb_theme_parts",
      { title: `Upgrade ${partType}`, part_type: partType, ...fields, layout },
      `upgrade-${partType.replace("_", "-")}`,
    );
    if (!id) continue;
    partIds[partType] = id;
    manifest.parts.push({ id, partType });
    // oxlint-disable-next-line no-await-in-loop -- same
    await publish("emvb_theme_parts", id);
  }
  // The header gets a page-specific exclusion after the pages exist (below).

  // Pages.
  const pages: [string, Layout, boolean][] = [];
  const landingLayout = landing["layout"] as Layout;
  pages.push(["landing", landingLayout, true]);
  pages.push(["journal", compatCase("journal", release)["layout"] as Layout, true]);
  pages.push(["kitchen-sink", kitchenSink(core), true]);
  // Layouts 0.x saved (schema 16 and 17): the release's own beforeSave upgrades them.
  pages.push(["legacy-r13", legacyCase("v16-qa-node-r13-full.json")["layout"] as Layout, true]);
  pages.push([
    "legacy-coverage",
    legacyCase("v17-synthetic-coverage.json")["layout"] as Layout,
    true,
  ]);
  // Media, an uploaded icon, a Loop over the posts with the Loop Item part and inline children.
  const refs: Node[] = [
    heading("r0000001", "References page", 1),
    { id: "r0000002", type: "image", props: { src: imageSrc, alt: "Uploaded pixel" } },
    {
      id: "r0000003",
      type: "icon",
      props: { iconId: iconId || "star", iconSvg: SVG, title: "Uploaded icon", size: 32 },
    },
    {
      id: "r0000004",
      type: "loop",
      props: {
        collection: "posts",
        ...(partIds["loop_item"] ? { partId: partIds["loop_item"] } : {}),
      },
      children: [],
    },
    {
      id: "r0000005",
      type: "loop",
      props: { collection: "posts" },
      children: [
        { id: "r0000006", type: "post-title", props: {} },
        { id: "r0000007", type: "post-date", props: {} },
        { id: "r0000008", type: "post-image", props: {} },
      ],
    },
  ];
  // A synced section: a theme part of type section, placed with a part-ref (D-TB synced sections).
  const sectionNode = landingLayout.root.children?.[1];
  if (core.syncedPartLayout && sectionNode) {
    const synced = core.syncedPartLayout(landingLayout, sectionNode.id);
    if (synced) {
      const id = await create(
        "emvb_theme_parts",
        {
          title: "Upgrade synced section",
          part_type: "section",
          layout: synced,
          conditions: entireSite,
        },
        "upgrade-synced-section",
      );
      if (id) {
        manifest.parts.push({ id, partType: "section" });
        await publish("emvb_theme_parts", id);
        refs.push({ id: "r0000009", type: "part-ref", props: { partId: id }, children: [] });
      }
    }
  } else manifest.skipped.push("synced section");
  if (ext)
    refs.push({
      id: "r000000a",
      type: "ext:emvb-ext-hello/greeting",
      props: { text: "Upgrade greeting" },
    });
  pages.push([
    "references",
    { schemaVersion: 18, root: { id: "rroot000", type: "container", props: {}, children: refs } },
    true,
  ]);
  pages.push([
    "draft-only",
    {
      schemaVersion: 18,
      root: {
        id: "droot000",
        type: "container",
        props: {},
        children: [heading("d0000001", "Never published draft", 1)],
      },
    },
    false,
  ]);

  for (const [slug, layout, published] of pages) {
    const pruned = pruneFor(core, layout, slug, manifest.dropped);
    // oxlint-disable-next-line no-await-in-loop -- in order, so ids and revisions are stable
    const id = await create(
      "emvb_pages",
      { title: `Upgrade ${slug}`, layout: pruned },
      `upgrade-${slug}`,
    );
    if (!id) continue;
    manifest.pages.push({ id, slug: `upgrade-${slug}`, published });
    // oxlint-disable-next-line no-await-in-loop -- same
    if (published) await publish("emvb_pages", id);
  }

  // Revision history: the landing page edited and published twice more, the last edit left as a
  // draft over the published page.
  const landingPage = manifest.pages.find((p) => p.slug === "upgrade-landing");
  if (landingPage) {
    const stored = (await site.call("GET", `/_emdash/api/content/emvb_pages/${landingPage.id}`))
      .json;
    let layout = structuredClone(at(stored, "data", "item", "data", "layout") as Layout);
    if (typeof layout === "string") layout = JSON.parse(layout) as Layout;
    for (const n of [1, 2, 3]) {
      layout.root.children = [
        heading(`rev0000${n}`, `Revision ${n}`, 2),
        ...(layout.root.children ?? []),
      ];
      // oxlint-disable-next-line no-await-in-loop -- one revision after another
      await update("emvb_pages", landingPage.id, { layout });
      // oxlint-disable-next-line no-await-in-loop -- same
      if (n < 3) await publish("emvb_pages", landingPage.id);
    }
    // Version names (1.5+) on the page's revisions.
    if (has("1.5.0")) {
      const revisions = await site.call(
        "GET",
        `/_emdash/api/content/emvb_pages/${landingPage.id}/revisions?limit=10`,
      );
      const list = (at(revisions.json, "data", "items") as Json[] | undefined) ?? [];
      for (const [i, revision] of list.slice(0, 2).entries()) {
        // oxlint-disable-next-line no-await-in-loop -- one name after another
        const named = await site.plugin("editor/version-name", {
          target: { collection: "emvb_pages", id: landingPage.id },
          revisionId: revision["id"],
          name: `Upgrade version ${i + 1}`,
        });
        if (named.status !== 200) fail("version name", named);
      }
      if (list.length === 0) fail("revisions list", revisions);
    } else manifest.skipped.push("version names");
  }

  // The header leaves out the draft-only page (a page-specific condition).
  const draftPage = manifest.pages.find((p) => p.slug === "upgrade-draft-only");
  if (partIds["header"] && draftPage) {
    await update("emvb_theme_parts", partIds["header"], {
      conditions: {
        schemaVersion: 1,
        rules: [
          ...entireSite.rules,
          {
            id: "skip-draft",
            op: "exclude",
            group: "singular",
            name: "entry",
            args: { collection: "emvb_pages", id: draftPage.id },
          },
        ],
      },
    });
    await publish("emvb_theme_parts", partIds["header"]);
  }

  // Saved sections (plugin storage), from the landing page, as the editor's Save section does.
  if (core.snapshotSection && sectionNode) {
    for (const [n, node] of [sectionNode, landingLayout.root.children?.[2]].entries()) {
      if (!node) continue;
      const snap = core.snapshotSection(
        landingLayout,
        node.id,
        designDoc,
        `Upgrade saved ${n + 1}`,
        new Date().toISOString(),
      );
      if (!snap.ok) {
        manifest.failures.push(`snapshot section ${node.id}`);
        continue;
      }
      // oxlint-disable-next-line no-await-in-loop -- one section after another
      const saved = await site.plugin("saved-sections/save", { record: snap.record });
      if (saved.status !== 200) fail("saved section", saved);
    }
  } else manifest.skipped.push("saved sections");

  // Agent settings and an open request (plugin storage).
  const agents = await site.plugin("agents");
  const settings = at(agents.json, "data", "settings") as Json | undefined;
  const savedAgents = await site.plugin("agents/save", {
    settings: { ...settings, mcpEnabled: true, publishPages: true },
    revision: at(agents.json, "data", "revision") ?? null,
  });
  if (savedAgents.status !== 200) fail("agent settings", savedAgents);
  if (landingPage) {
    const request = await site.plugin("requests/create", {
      target: { collection: "emvb_pages", id: landingPage.id },
      prompt: "Keep this request across the upgrade",
    });
    if (request.status !== 200) fail("request", request);
  }
  return { manifest, ids: pages.length, nodes: ids(landingLayout.root).length };
}
