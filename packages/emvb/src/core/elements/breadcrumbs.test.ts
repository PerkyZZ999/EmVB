import { expect, test } from "bun:test";
import { renderPage } from "../render/index.ts";
import { emptyDesign } from "../schema/design.ts";
import type { Layout } from "../schema/layout.ts";
import { breadcrumbsForPage } from "../theme/breadcrumbs.ts";

const layout: Layout = {
  schemaVersion: 18,
  root: {
    id: "root0001",
    type: "container",
    props: {},
    children: [{ id: "trail001", type: "breadcrumbs", props: {} }],
  },
};

test("W-1110: stock posts link to Home and Posts before the current page", () => {
  const breadcrumbs = breadcrumbsForPage("/posts/first", "First <post>", "posts");
  const result = renderPage(layout, emptyDesign(), { mode: "public", dynamic: { breadcrumbs } });
  expect(result.html).toContain('itemprop="item"');
  expect(result.html).toContain('href="/posts"');
  expect(result.html).toContain('aria-current="page">First &lt;post&gt;');
  expect(result.html).toContain('itemprop="position" hidden="" value="3"');
  expect(result.runtimes).toEqual([]);
  expect(breadcrumbsForPage("/", "Home", undefined)).toBeUndefined();
});

test("W-1110: custom ancestry keeps only valid, distinct local paths", () => {
  const breadcrumbs = breadcrumbsForPage("/work/team/alice", "Alice", "team", [
    { label: "Work", href: "/work" },
    { label: "Team", href: "/work/team" },
    { label: "Duplicate", href: "/work" },
    { label: "External", href: "//elsewhere.example" },
  ]);
  const result = renderPage(layout, emptyDesign(), { mode: "public", dynamic: { breadcrumbs } });
  expect(result.html).toContain('href="/work/team"');
  expect(result.html).not.toContain("Duplicate");
  expect(result.html).not.toContain("elsewhere.example");
  expect(result.html).toContain('itemprop="position" hidden="" value="3"');
});
