import { afterAll, afterEach, beforeAll, describe, expect, test } from "bun:test";
import { act } from "react";
import { ELEMENTS, emptyDesign, type Layout, type LayoutNode } from "../../../../core/index.ts";
import { englishLeaks } from "../../../../../test/dom/english.ts";
import { cleanup, mount, settle } from "../../../../../test/dom/mount.ts";
import type { Fetcher } from "../../../api.ts";
import { newElement } from "../../dnd/new-element.ts";
import { ElementPanel } from "../ElementPanel.tsx";
import { iconNameLabel } from "./IconPicker.tsx";

// W-1125: the Content tab of every element, in the French admin, shows no English.
const fetcher: Fetcher = async () => new Response("{}", { status: 200 });

const html = globalThis.document.documentElement;
let lang = "";
beforeAll(() => {
  lang = html.lang;
  html.lang = "fr";
});
afterAll(() => {
  html.lang = lang;
});
afterEach(cleanup);

function seeded() {
  let n = 0;
  return () => ((n = (n * 7 + 3) % 97), n / 97);
}

/**
 * Stored data the panel shows on purpose: icon names come from the icon sets, in English.
 * "Centre" is French too.
 */
function allowed(node: LayoutNode): string[] {
  const iconId = (node.props as { iconId?: unknown }).iconId;
  return ["Centre", ...(typeof iconId === "string" && iconId ? [iconNameLabel(iconId)] : [])];
}

async function contentTab(node: LayoutNode, partType?: "archive") {
  const layout: Layout = {
    schemaVersion: 18,
    root: { id: "root0001", type: "container", props: {}, children: [node] },
  };
  const host = await mount(
    <ElementPanel
      node={node}
      layout={layout}
      design={emptyDesign()}
      rejection={null}
      fetcher={fetcher}
      formsAvailable
      partType={partType}
      onChange={() => undefined}
      onDesignChange={async () => undefined}
      onSelect={() => undefined}
      onArrange={() => undefined}
    />,
  );
  await settle();
  // Style sources list raw CSS values ("row"), which stay as typed.
  for (const value of host.querySelectorAll(".emvb-sources-value")) value.remove();
  return host;
}

/**
 * Public defaults the help quotes (« Next page »), {slots} and paths or field=value examples stay
 * as typed, since that is what reaches the page: a string leaks only for English outside them.
 */
function leaksOf(host: Element, node: LayoutNode): string[] {
  return englishLeaks(host, allowed(node)).filter((text) => {
    const probe = document.createElement("p");
    probe.textContent = text
      .replace(/«[^»]*»/g, " ")
      .replace(/\{\w+\}/g, " ")
      .replace(/\S*[/=?]\S*/g, " ");
    return englishLeaks(probe, allowed(node)).length > 0;
  });
}

describe("W-1125: French content settings", () => {
  for (const type of Object.keys(ELEMENTS)) {
    test(`${type}`, async () => {
      const node = newElement(type, seeded()) as LayoutNode;
      const host = await contentTab(node);
      expect([type, leaksOf(host, node)]).toEqual([type, []]);
    });
  }

  test("visitor rules, an A/B variant and dynamic data", async () => {
    const node = {
      ...(newElement("heading", seeded()) as LayoutNode),
      audience: { countries: ["CA"], hours: { from: 9, to: 17 }, days: [1] },
      variant: { test: "hero", arm: "b", split: 30 },
      bind: { text: { source: "param", key: "ref" } },
    } as LayoutNode;
    const host = await contentTab(node);
    expect(leaksOf(host, node)).toEqual([]);
  });

  test("a Loop and Pagination outside an archive, and a link with a refused URL", async () => {
    for (const node of [
      newElement("loop", seeded()),
      newElement("pagination", seeded()),
      { ...(newElement("link", seeded()) as LayoutNode), props: { text: "x", href: "ftp://a" } },
      { ...(newElement("image", seeded()) as LayoutNode), props: { src: "/a.jpg", alt: "" } },
    ] as LayoutNode[]) {
      // oxlint-disable-next-line no-await-in-loop -- one panel at a time
      const host = await contentTab(node);
      expect([node.type, leaksOf(host, node)]).toEqual([node.type, []]);
    }
  });

  test("the media library and the icon library, opened", async () => {
    const image = { ...(newElement("image", seeded()) as LayoutNode), props: { src: "" } };
    let host = await contentTab(image);
    const library = host.querySelector<HTMLElement>("[data-emvb-media-library]");
    await act(async () => library?.click());
    await settle();
    expect(document.querySelector("[data-emvb-media-dialog]") !== null).toBe(true);
    expect(leaksOf(document.body, image)).toEqual([]);

    const icon = newElement("icon", seeded()) as LayoutNode;
    host = await contentTab(icon);
    const open = host.querySelector<HTMLElement>("[data-emvb-icon-open]");
    await act(async () => open?.click());
    await settle();
    // The icons' own names come from the icon sets, in English, like their licences.
    for (const el of document.querySelectorAll("[data-emvb-icon-id], .emvb-icon-library-licenses"))
      el.remove();
    expect(leaksOf(document.body, icon)).toEqual([]);
  });
});
