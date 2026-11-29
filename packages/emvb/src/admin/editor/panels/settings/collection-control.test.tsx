import { afterEach, describe, expect, test } from "bun:test";
import { act } from "react";
import type { LayoutNode } from "../../../../core/index.ts";
import type { Fetcher } from "../../../api.ts";
import { FieldControl } from "./FieldControl.tsx";
import { cleanup, mount } from "../../../../../test/dom/mount.ts";
import { pickOption } from "../../../../../test/dom/select.ts";

afterEach(cleanup);

const flush = async () => {
  await act(async () => {
    await Promise.resolve();
    await Promise.resolve();
    await Promise.resolve();
    await Promise.resolve();
    await Promise.resolve();
  });
};

const FIELD = { key: "collection", kind: "text", label: "Collection", optional: true } as const;

const node = (type: string, props: Record<string, unknown>) =>
  ({ id: "node0001", type, props, children: [] }) as unknown as LayoutNode;

const json = (data: unknown) => new Response(JSON.stringify({ data }), { status: 200 });

const site =
  (loopCollections?: string[]): Fetcher =>
  async (path) => {
    if (path === "/_emdash/api/schema/collections") {
      return json({
        items: [
          { slug: "posts", label: "Posts" },
          { slug: "team", label: "Team" },
          { slug: "emvb_pages", label: "EmVB pages", hidden: true },
        ],
      });
    }
    if (path.endsWith("/editor/config")) return json(loopCollections ? { loopCollections } : {});
    return new Response("{}", { status: 404 });
  };

const options = () =>
  [...document.querySelectorAll("[role='option'] [data-emvb-option]")].map((o) =>
    o.getAttribute("data-emvb-option"),
  );
const shown = () =>
  document.querySelector('[data-emvb-collection-picker="list"] button[role="combobox"]')
    ?.textContent ?? null;

describe("W-1138: the Loop and Data table Collection is picked from the site's collections", () => {
  test("lists visible collections, picks one, and keeps a labelled slug box", async () => {
    const changes: LayoutNode[] = [];
    await mount(
      <FieldControl
        field={FIELD}
        node={node("loop", {})}
        fetcher={site()}
        onChange={(n) => changes.push(n)}
      />,
    );
    await flush();
    expect(shown()).toContain("No collection");
    const trigger = document.querySelector('[data-emvb-collection-picker="list"]');
    // Labelled for screen readers: the list as Collection, the box as Collection slug.
    // Kumo 2.6 (EmDash 1.4) names the trigger with aria-label, later Kumo with aria-labelledby.
    const nameOf = (selector: string) => {
      const el = document.querySelector(selector);
      return (
        el?.getAttribute("aria-label") ??
        (el?.getAttribute("aria-labelledby") ?? "")
          .split(" ")
          .map((id) => document.getElementById(id)?.textContent ?? "")
          .join(" ")
          .trim()
      );
    };
    expect(nameOf('button[role="combobox"]')).toBe("Collection");
    expect(nameOf('input[data-emvb-field="collection"]')).toBe("Collection slug");
    await pickOption(trigger, "team");
    expect(changes.at(-1)?.props).toEqual({ collection: "team" });
  });

  test("the loopCollections allowlist narrows the list; a value not in it stays chosen", async () => {
    await mount(
      <FieldControl
        field={FIELD}
        node={node("data-table", { collection: "events" })}
        fetcher={site(["team"])}
        onChange={() => undefined}
      />,
    );
    await flush();
    expect(shown()).toContain("events (not in the list)");
    await act(async () => {
      document
        .querySelector('[data-emvb-collection-picker="list"] button[role="combobox"]')
        ?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    });
    expect(options()).toEqual(["__none__", "__current__", "team"]);
    expect(
      (document.querySelector('input[data-emvb-field="collection"]') as HTMLInputElement | null)
        ?.value,
    ).toBe("events");
  });

  test("when the list can't be read it is the plain text field", async () => {
    await mount(
      <FieldControl
        field={FIELD}
        node={node("loop", { collection: "posts" })}
        fetcher={async () => new Response("{}", { status: 403 })}
        onChange={() => undefined}
      />,
    );
    await flush();
    expect(shown()).toBeNull();
    expect(
      (document.querySelector('input[data-emvb-field="collection"]') as HTMLInputElement | null)
        ?.value,
    ).toBe("posts");
  });
});
