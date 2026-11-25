import { expect, test } from "bun:test";
import { emptyDesign } from "../schema/design.ts";
import { renderPage } from "../render/index.ts";
import type { CodeBlockNode, Layout } from "../schema/layout.ts";

function show(props: CodeBlockNode["props"]) {
  const layout: Layout = {
    schemaVersion: 18,
    root: {
      id: "root0001",
      type: "container",
      props: {},
      children: [{ id: "code0001", type: "code-block", props }],
    },
  };
  return renderPage(layout, emptyDesign(), { mode: "public" });
}

test("W-1114: highlighted HTML remains code and preserves whitespace", () => {
  const out = show({ language: "html", code: "\n\t<script> </script>" });
  expect(out.html).toContain("<pre");
  expect(out.html).toContain('aria-label="HTML code block"');
  expect(out.html).toContain('tabindex="0"');
  expect(out.html).toContain('<code>\n\t<span class="emvb-code-keyword">&lt;script</span>&gt; ');
  expect(out.html).not.toContain("<script>");
  expect(out.runtimes).toEqual([]);
});
