import { afterEach, describe, expect, test } from "bun:test";
import { act } from "react";
import type { FieldDescriptor, LayoutNode } from "../../../../core/index.ts";
import type { Fetcher } from "../../../api.ts";
import { FieldControl } from "./FieldControl.tsx";
import {
  addFilterPair,
  knownValues,
  permalinkOptions,
  referenceTarget,
} from "./LoopFieldPickers.tsx";
import { cleanup, mount, settle, untilPopupClosed } from "../../../../../test/dom/mount.ts";
import { pickOption } from "../../../../../test/dom/select.ts";

afterEach(cleanup);

const flush = async () => {
  await settle();
  await settle();
};

const field = (key: string, label: string): FieldDescriptor =>
  ({ key, kind: "text", label, optional: true }) as FieldDescriptor;

const loop = (props: Record<string, unknown>) =>
  ({ id: "loop0001", type: "loop", props, children: [] }) as unknown as LayoutNode;

const filterOf = (n: LayoutNode | undefined) =>
  (n?.props as Record<string, unknown> | undefined)?.["filter"];

const json = (data: unknown) => new Response(JSON.stringify({ data }), { status: 200 });

const calls: string[] = [];
const site: Fetcher = async (path) => {
  calls.push(path);
  if (path.startsWith("/_emdash/api/schema/collections/team")) {
    return json({
      item: {
        urlPattern: "/people/{slug}",
        fields: [
          { slug: "title", type: "string", label: "Name" },
          { slug: "bio", type: "text", label: "Bio" },
          { slug: "photo", type: "image", label: "Photo" },
          {
            slug: "dept",
            type: "select",
            label: "Department",
            validation: { options: ["design", "sales"] },
          },
          { slug: "lead", type: "boolean", label: "Lead" },
          {
            slug: "office",
            type: "reference",
            label: "Office",
            validation: { targetCollection: "offices" },
          },
          { slug: "body", type: "portableText", label: "Body" },
        ],
      },
    });
  }
  if (path.startsWith("/_emdash/api/content/offices")) {
    return json({ items: [{ id: "01OFF", slug: "paris", data: { title: "Paris" } }] });
  }
  return new Response("{}", { status: 404 });
};

const optionValues = () =>
  [...document.querySelectorAll("[role='option'] [data-emvb-option]")].map((o) =>
    o.getAttribute("data-emvb-option"),
  );
const openList = async (selector: string) => {
  await act(async () => {
    document
      .querySelector(`${selector} button[role="combobox"]`)
      ?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
  });
};

/** Picks from the list `openList` opened (pickOption would toggle it shut again). */
const clickOption = async (value: string) => {
  const option = [...document.querySelectorAll<HTMLElement>("[data-emvb-option]")]
    .find((o) => o.dataset["emvbOption"] === value)
    ?.closest<HTMLElement>('[role="option"]');
  if (!option) throw new Error(`No option with the value ${value}`);
  await act(async () => option.click());
  await untilPopupClosed();
};

describe("W-1148: Loop settings picked from the collection's schema", () => {
  test("the excerpt field lists the collection's text fields and keeps the typed box", async () => {
    const changes: LayoutNode[] = [];
    await mount(
      <FieldControl
        field={field("excerptField", "Excerpt field")}
        node={loop({ collection: "team" })}
        fetcher={site}
        onChange={(n) => changes.push(n)}
      />,
    );
    await flush();
    const picker = document.querySelector('[data-emvb-excerpt-picker="list"]');
    expect(picker?.textContent).toContain("Excerpt (default)");
    await openList('[data-emvb-excerpt-picker="list"]');
    expect(optionValues()).toEqual(["__none__", "title", "bio"]);
    await clickOption("bio");
    expect(changes.at(-1)?.props).toEqual({ collection: "team", excerptField: "bio" });
    expect(
      document
        .querySelector('input[data-emvb-field="excerptField"]')
        ?.getAttribute("aria-labelledby") !== null,
    ).toBe(true);
    expect(picker?.textContent).toContain("Excerpt field name");
  });

  test("the link pattern offers the collection's URL pattern; a typed one stays chosen", async () => {
    const changes: LayoutNode[] = [];
    await mount(
      <FieldControl
        field={field("permalink", "Link pattern")}
        node={loop({ collection: "team", permalink: "/crew/{id}" })}
        fetcher={site}
        onChange={(n) => changes.push(n)}
      />,
    );
    await flush();
    const picker = document.querySelector('[data-emvb-permalink-picker="list"]');
    expect(picker?.querySelector('button[role="combobox"]')?.textContent).toContain("/crew/{id}");
    await openList('[data-emvb-permalink-picker="list"]');
    expect(optionValues()).toEqual(["__none__", "__current__", "/people/{slug}"]);
    await clickOption("/people/{slug}");
    expect(changes.at(-1)?.props).toEqual({ collection: "team", permalink: "/people/{slug}" });
  });

  test("a URL pattern with placeholders a Loop can't fill isn't offered", () => {
    expect(permalinkOptions("/blog/{year}/{slug}")).toEqual([]);
    expect(permalinkOptions(null)).toEqual([]);
    expect(permalinkOptions("/t/{id}").map((o) => o.value)).toEqual(["/t/{id}"]);
  });

  test("the filter adds field=value from the schema: known values for select, yes/no and references", async () => {
    const changes: LayoutNode[] = [];
    await mount(
      <FieldControl
        field={field("filter", "Only entries where")}
        node={loop({ collection: "team", filter: "dept=sales" })}
        fetcher={site}
        onChange={(n) => changes.push(n)}
      />,
    );
    await flush();
    const add = () => document.querySelector<HTMLButtonElement>("[data-emvb-filter-add-button]");
    const fieldList = () =>
      document.querySelectorAll('[data-emvb-filter-add] [role="combobox"]')[0];
    const valueList = () =>
      document.querySelectorAll('[data-emvb-filter-add] [role="combobox"]')[1];
    await openList("[data-emvb-filter-add]");
    expect(optionValues()).toEqual(["title", "bio", "dept", "lead", "office"]);
    await clickOption("dept");
    expect(add()?.disabled).toBe(true);
    await pickOption(valueList(), "design");
    await act(async () => add()?.click());
    expect(filterOf(changes.at(-1))).toBe("dept=sales; dept=design");

    await pickOption(fieldList(), "office");
    await flush();
    expect(calls.some((path) => path.startsWith("/_emdash/api/content/offices"))).toBe(true);
    await pickOption(valueList(), "01OFF");
    await act(async () => add()?.click());
    expect(filterOf(changes.at(-1))).toBe("dept=sales; office=01OFF");

    // A plain text field takes a typed value; the typed filter box is still there.
    await pickOption(fieldList(), "title");
    const value = document.querySelector<HTMLInputElement>("input[data-emvb-filter-value]");
    const type = (text: string) =>
      act(async () => {
        if (!value) return;
        const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set;
        set?.call(value, text);
        value.dispatchEvent(new Event("input", { bubbles: true }));
      });
    // The layout schema refuses `;` in a value, so it is never added.
    await type("a;b");
    expect(add()?.disabled).toBe(true);
    expect(document.querySelector("[data-emvb-filter-add-hint]") !== null).toBe(true);
    await type("Ada");
    await act(async () => add()?.click());
    expect(filterOf(changes.at(-1))).toBe("dept=sales; title=Ada");
    expect(document.querySelector('input[data-emvb-field="filter"]') !== null).toBe(true);
  });

  test("without a collection the filter is the typed box alone", async () => {
    await mount(
      <FieldControl
        field={field("filter", "Only entries where")}
        node={loop({})}
        fetcher={site}
        onChange={() => undefined}
      />,
    );
    await flush();
    expect(document.querySelector('[data-emvb-filter-picker="manual"]') !== null).toBe(true);
    expect(document.querySelector("[data-emvb-filter-add]")).toBeNull();
  });

  test("known values, reference targets and appended pairs", () => {
    expect(knownValues({ slug: "lead", type: "boolean" })?.map((v) => v.value)).toEqual(["1", "0"]);
    expect(knownValues({ slug: "dept", type: "select", validation: { options: [] } })).toBeNull();
    expect(knownValues({ slug: "title", type: "string" })).toBeNull();
    expect(
      referenceTarget({ slug: "o", type: "reference", options: { collection: "offices" } }),
    ).toBe("offices");
    expect(referenceTarget({ slug: "o", type: "string" })).toBeNull();
    expect(addFilterPair("", "dept", "design")).toBe("dept=design");
    expect(addFilterPair(" a=b ", "dept", "design")).toBe("a=b; dept=design");
  });
});
