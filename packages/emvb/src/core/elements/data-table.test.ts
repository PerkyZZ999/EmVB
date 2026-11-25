import { expect, test } from "bun:test";
import { emptyDesign } from "../schema/design.ts";
import { renderPage } from "../render/index.ts";
import type { Layout } from "../schema/layout.ts";

test("W-1113: rows have scoped headers and safe cell text, including blank cells", () => {
  const layout: Layout = {
    schemaVersion: 18,
    root: {
      id: "root0001",
      type: "container",
      props: {},
      children: [
        {
          id: "table001",
          type: "data-table",
          props: {
            caption: "Availability",
            columns: ["Plan", "Rate", "Notes"],
            rows: ["Starter | < 10", "Growth\t10\tAvailable"],
          },
        },
      ],
    },
  };
  const rendered = renderPage(layout, emptyDesign());
  expect(rendered.warnings).toEqual([]);
  expect(rendered.html).toContain(
    '<caption>Availability</caption><thead><tr><th scope="col">Plan</th>',
  );
  expect(rendered.html).toContain("<td>Starter</td><td>&lt; 10</td><td></td>");
  expect(rendered.html).toContain("<td>Growth</td><td>10</td><td>Available</td>");
});
