/**
 * W-1186: the editor's accessibility check (`core/a11y`) against axe on the rendered page. Every
 * element type with its defaults (the kit) and generated layouts (W-1160 arbitraries) are rendered
 * as a published page would be, in light and dark, and axe (wcag2a/aa, 2.1, 2.2) runs on them in
 * Chromium. Two findings:
 *
 * - "missed": axe reports a rule the check models (alt text, link and control names, contrast,
 *   hidden focusable, empty heading) on an element the check said nothing about for that rule. The
 *   editor told the author the page was fine and it isn't: a hole in `core/a11y`.
 * - "render": a serious or critical axe violation the check doesn't model at all, in the markup the
 *   renderer writes for an element's defaults: the renderer itself makes inaccessible output.
 *
 *   bun scripts/quality/a11y-axe.ts [--layouts 40] [--seed n] [--out dir] [--only-kit]
 *
 * Exits non-zero on any finding. Writes <out>/a11y-axe.json.
 */
import { AxeBuilder } from "@axe-core/playwright";
import { chromium, type Page } from "@playwright/test";
import * as fc from "fast-check";
import { mkdir } from "node:fs/promises";
import { join, resolve } from "node:path";
import { parentChildRefusal } from "../../packages/emvb/src/core/arrange.ts";
import { auditPage, type A11yIssue } from "../../packages/emvb/src/core/a11y/audit.ts";
import { ELEMENTS, type ElementType } from "../../packages/emvb/src/core/elements/index.ts";
import { renderPage } from "../../packages/emvb/src/core/render/index.ts";
import { emptyDesign } from "../../packages/emvb/src/core/schema/design.ts";
import type { Layout, LayoutNode } from "../../packages/emvb/src/core/schema/layout.ts";
import { forEachNode } from "../../packages/emvb/src/core/tree-ops.ts";
import { layoutArb } from "../../packages/emvb/test/arbitraries/layout.ts";

const option = (name: string) => {
  const i = process.argv.indexOf(`--${name}`);
  return i === -1 ? undefined : process.argv[i + 1];
};
const layouts = Number(option("layouts") ?? 40);
const seed = Number(option("seed") ?? process.env["EMVB_FC_SEED"] ?? Date.now() % 2 ** 31) | 0;
const out = resolve(option("out") ?? join(import.meta.dir, "../../.verify/a11y-axe"));
const onlyKit = process.argv.includes("--only-kit");
const parallel = Math.max(1, Number(option("parallel") ?? 6) || 1);

/** axe rule → the `core/a11y` rule that should have warned the author first. */
export const MODELLED: Record<string, A11yIssue["rule"][]> = {
  "image-alt": ["image-alt"],
  "svg-img-alt": ["image-alt"],
  "role-img-alt": ["image-alt"],
  "input-image-alt": ["image-alt", "control-name"],
  "link-name": ["link-name"],
  "button-name": ["control-name", "link-name"],
  label: ["control-name"],
  "select-name": ["control-name"],
  "aria-input-field-name": ["control-name"],
  "color-contrast": ["contrast"],
  "aria-hidden-focus": ["hidden-focusable"],
  "empty-heading": ["empty-heading"],
};

type Finding = {
  kind: "missed" | "render" | "known";
  /** Why a finding is known, not failed: a ticket, or a limit the check states. */
  why?: string;
  source: string;
  scheme: "light" | "dark";
  rule: string;
  impact: string;
  node: string;
  html: string;
};

const px = (value: number) => ({ value, unit: "px" as const });
const TYPES = Object.keys(ELEMENTS) as ElementType[];
const stub = (type: string) =>
  ({
    id: "stub",
    type,
    props: {},
  }) as LayoutNode;
const make = (type: ElementType, id: string) =>
  ({
    id,
    ...ELEMENTS[type].defaults(),
  }) as LayoutNode;

/**
 * A page holding one element of `type` with its defaults, after an H1 (so heading order holds).
 * An element that lives only in a parent (a list item, a menu item) goes in the first parent
 * type that takes it, with the parent's defaults around it.
 */
function kitLayout(type: ElementType): Layout {
  let node = make(type, "kitnode1");
  if (parentChildRefusal(stub("container"), node, false)) {
    const parent = TYPES.find(
      (p) =>
        !parentChildRefusal(stub(p), node, false) &&
        !parentChildRefusal(stub("container"), stub(p), false),
    );
    if (parent) node = { ...make(parent, "kitpart1"), children: [node] } as LayoutNode;
  }
  return {
    schemaVersion: 18,
    root: {
      id: "root0001",
      type: "container",
      props: {},
      style: { padding: px(16) },
      children: [{ id: "kith0001", type: "heading", props: { text: "Kit", level: 1 } }, node],
    },
  } as Layout;
}

/** The element ids (`emvb-e-<id>`) on the path from an axe target to the root, nearest first. */
const ownersOf = (classes: string[], rootId: string) =>
  classes.flatMap((c) =>
    /(?:^|\s)emvb-root(?:\s|$)/.test(c) ? [rootId] : (/emvb-e-([\w-]+)/.exec(c)?.[1] ?? []),
  );

const browser = await chromium.launch({
  executablePath: process.env["EMVB_CHROMIUM"] ?? "/usr/bin/chromium",
});
const findings: Finding[] = [];
/** Each failing page's layout, so a finding replays without the generator. */
const failing: Record<string, Layout> = {};
let checked = 0;

/** The `core/a11y` contrast check reads these types' text (its TEXT_TYPES). */
const CONTRAST_TYPES = new Set([
  "heading",
  "text",
  "link",
  "label",
  "list",
  "post-title",
  "post-excerpt",
]);
const NAME_KEYS = ["text", "title", "label", "summary", "caption", "alt"];

/**
 * Why a finding isn't a hole in the check, or undefined when it is one. `path` is the element the
 * violation is in and the elements around it, nearest first. The page renders without a post or
 * site, so dynamic content (which the check counts as named, its text unknown) is empty here. The
 * check knows a text's background only when an element around it sets one (the site's own page
 * background is the host's), and reads text elements only (ticket W1186-T1).
 */
function knownWhy(rule: string, path: LayoutNode[]): string | undefined {
  const owner = path[0];
  if (!owner) return undefined;
  let dynamic = false;
  forEachNode(owner, (n) => {
    if (
      n.type.startsWith("post-") ||
      n.type === "loop" ||
      n.type === "part-ref" ||
      NAME_KEYS.some((k) => n.bind?.[k] !== undefined)
    )
      dynamic = true;
  });
  if (dynamic || path.some((n) => n.type === "part-ref" || n.type === "loop"))
    return "dynamic content, empty without a post";
  if (rule !== "color-contrast") return undefined;
  if (!path.some((n) => (n.style as { backgroundColor?: unknown } | undefined)?.backgroundColor))
    return "no background set around the text: the host page's";
  if (!CONTRAST_TYPES.has(owner.type))
    return `W1186-T1: contrast is checked on text elements only, not ${owner.type}`;
  return undefined;
}

async function check(
  page: Page,
  source: string,
  layout: Layout,
  kit: boolean,
): Promise<{ checked: number; found: Finding[] }> {
  const design = emptyDesign();
  const byId = new Map<string, LayoutNode>();
  forEachNode(layout.root, (n) => byId.set(n.id, n));
  const issues = auditPage(layout, design).issues;
  const { html, css } = renderPage(layout, design, { scope: "emvb-a11y" });
  const localFindings: Finding[] = [];
  let localChecked = 0;
  for (const scheme of ["light", "dark"] as const) {
    // oxlint-disable-next-line no-await-in-loop -- one page at a time per tab
    await page.emulateMedia({ colorScheme: scheme, reducedMotion: "reduce" });
    // oxlint-disable-next-line no-await-in-loop -- same
    await page.setContent(
      `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${source}</title><style>${css}</style></head><body><main>${html}</main></body></html>`,
      { waitUntil: "load" },
    );
    // oxlint-disable-next-line no-await-in-loop -- same
    const result = await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
      .analyze();
    localChecked++;
    for (const v of result.violations) {
      const modelled = MODELLED[v.id];
      for (const n of v.nodes) {
        const target = n.target.map(String);
        // The element the violation is in: the nearest EmVB element around (or at) the target.
        // oxlint-disable-next-line no-await-in-loop -- same
        const classes = await page
          .locator(target.join(" "))
          .first()
          .evaluate((el) => {
            const path: string[] = [];
            for (let at: Element | null = el; at; at = at.parentElement)
              path.push(String(at.getAttribute("class") ?? ""));
            return path;
          })
          .catch(() => [] as string[]);
        const owners = ownersOf(classes, layout.root.id);
        const owner = owners[0];
        const base = {
          source,
          scheme,
          rule: v.id,
          impact: v.impact ?? "",
          node: owner ?? target.join(" "),
          html: n.html.slice(0, 200),
        };
        if (modelled) {
          // Warned on that element or any around it (a link's name is checked on the link).
          // An element with no styles of its own has no emvb-e class, so the violation may be in
          // any element inside the nearest one that has: those count too.
          const inside = new Set<string>();
          const nearest = owner ? byId.get(owner) : undefined;
          if (nearest) forEachNode(nearest, (node) => inside.add(node.id));
          const warned = issues.some(
            (i) => modelled.includes(i.rule) && (owners.includes(i.nodeId) || inside.has(i.nodeId)),
          );
          const why = warned
            ? undefined
            : knownWhy(
                v.id,
                owners.flatMap((id) => byId.get(id) ?? []),
              );
          if (!warned)
            localFindings.push(why ? { kind: "known", why, ...base } : { kind: "missed", ...base });
        } else if (kit && (v.impact === "serious" || v.impact === "critical"))
          localFindings.push({ kind: "render", ...base });
      }
    }
  }
  return { checked: localChecked, found: localFindings };
}

type Task = { source: string; layout: Layout; kit: boolean };
const tasks: Task[] = TYPES.map((type) => ({
  source: `kit ${type}`,
  layout: kitLayout(type),
  kit: true,
}));
if (!onlyKit) {
  const samples = await fc.sample(layoutArb({ maxDepth: 4, maxChildren: 4 }), {
    numRuns: layouts,
    seed,
  });
  for (const [i, layout] of samples.entries())
    tasks.push({ source: `layout ${i} (seed ${seed})`, layout, kit: false });
}

try {
  const results = Array.from<{ checked: number; found: Finding[]; task: Task }>({
    length: tasks.length,
  });
  let next = 0;
  const slots = Math.min(parallel, tasks.length);
  await Promise.all(
    Array.from({ length: slots }, async () => {
      const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
      const page = await context.newPage();
      try {
        while (next < tasks.length) {
          const index = next++;
          const task = tasks[index] as Task;
          // oxlint-disable-next-line no-await-in-loop -- one task at a time per tab
          const res = await check(page, task.source, task.layout, task.kit);
          results[index] = { ...res, task };
        }
      } finally {
        await context.close();
      }
    }),
  );
  for (const r of results) {
    checked += r.checked;
    findings.push(...r.found);
    if (r.found.some((f) => f.kind !== "known")) failing[r.task.source] = r.task.layout;
  }
} finally {
  await browser.close();
}

await mkdir(out, { recursive: true });
await Bun.write(
  join(out, "a11y-axe.json"),
  JSON.stringify({ seed, checked, findings, failing }, null, 2),
);
for (const found of findings.filter((f) => f.kind !== "known"))
  process.stdout.write(
    `${found.kind.padEnd(6)} ${found.source} ${found.scheme}: axe ${found.rule} (${found.impact}) on ${found.node} :: ${found.html}\n`,
  );
process.stdout.write(
  `a11y-axe: ${checked} pages, ${findings.filter((f) => f.kind === "missed").length} missed by core/a11y, ${findings.filter((f) => f.kind === "render").length} renderer violations, ${findings.filter((f) => f.kind === "known").length} known; seed ${seed}; ${out}\n`,
);
process.exit(findings.some((f) => f.kind !== "known") ? 1 : 0);
