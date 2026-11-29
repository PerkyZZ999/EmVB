import { describe, expect, test } from "bun:test";
import { emptyDesign } from "../schema/design.ts";
import type { Layout } from "../schema/layout.ts";
import type { ThemePartType } from "../theme/part-types.ts";
import { auditPage } from "./audit.ts";

const layout = (collection?: string) =>
  ({
    schemaVersion: 18,
    root: {
      id: "root0001",
      type: "container",
      props: {},
      children: [
        { id: "head0001", type: "heading", props: { text: "Blog", level: 1 } },
        { id: "loop0001", type: "loop", props: collection ? { collection } : {}, children: [] },
        { id: "pagi0001", type: "pagination", props: {} },
      ],
    },
  }) as unknown as Layout;

const audit = (collection: string | undefined, partType?: ThemePartType) =>
  auditPage(layout(collection), emptyDesign(), {}, partType);

describe("an archive Loop with a collection is in the page audit (W-1132)", () => {
  test("the Loop and the Pagination that pages through nothing are listed, without a lower score", () => {
    const report = audit("products", "archive");
    expect(report.issues.map((i) => `${i.rule}:${i.nodeId}:${i.severity}`)).toEqual([
      "archive-loop:loop0001:warning",
      "archive-loop:pagi0001:warning",
    ]);
    expect(report.issues[0]?.message).toContain("same entries on every page of the archive");
    expect(report.score).toBe(100);
  });

  test("an archive Loop of the archive's posts, or a collection Loop on a page, is fine", () => {
    expect(audit(undefined, "archive").issues).toEqual([]);
    expect(audit("products").issues).toEqual([]);
    expect(audit("products", "section").issues).toEqual([]);
  });
});
