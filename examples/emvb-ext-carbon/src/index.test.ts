import { afterEach, describe, expect, test } from "bun:test";
import {
  clearExtensions,
  emptyDesign,
  LAYOUT_SCHEMA_VERSION,
  rememberExtensions,
  renderPage,
} from "@perkyzz/emvb/core";
import carbon from "./index.ts";

type Child = { id: string; type: string; props: Record<string, unknown>; children?: Child[] };

const render = (...children: Child[]) => {
  rememberExtensions([carbon]);
  const layout = {
    schemaVersion: LAYOUT_SCHEMA_VERSION,
    root: { id: "root0001", type: "container", props: {}, children },
  };
  return renderPage(layout as never, emptyDesign(), { mode: "public" }).html;
};
const el = (name: string, props: Record<string, unknown>, children?: Child[]): Child => ({
  id: `carb${name.length}${Object.keys(props).length}00`,
  type: `ext:emvb-ext-carbon/${name}`,
  props,
  ...(children ? { children } : {}),
});

afterEach(() => clearExtensions());

describe("W-1102: Carbon starter elements", () => {
  test("the link button keeps a real link with its variant class", () => {
    const html = render(el("link-button", { text: "Delete", href: "/x", variant: "danger" }));
    expect(html).toMatch(
      /<a [^>]*class="[^"]*cds--emvb-theme cds--btn cds--emvb-link cds--btn--danger"[^>]*href="\/x"|<a [^>]*href="\/x"[^>]*class="[^"]*cds--emvb-theme cds--btn cds--emvb-link cds--btn--danger"/,
    );
    expect(html).toContain(">Delete</a>");
  });

  test("an unknown button variant falls back to primary", () => {
    const html = render(el("link-button", { text: "Go", href: "/", variant: "bogus" }));
    expect(html).toContain("cds--btn--primary");
  });

  test("the tag renders a label span with its colour class", () => {
    const html = render(el("tag", { label: "Beta", type: "cool-gray" }));
    expect(html).toContain(
      '<span class="cds--emvb-theme cds--tag cds--tag--cool-gray"><span class="cds--tag__label">Beta</span></span>',
    );
  });

  test("the tile renders its heading at the chosen level and the slot content inside", () => {
    const html = render(
      el("tile", { heading: "Plan", level: "4" }, [
        { id: "text0001", type: "text", props: { text: "Slot copy" } },
      ]),
    );
    const tile = html.slice(html.indexOf('<div class="cds--emvb-theme cds--tile"'));
    expect(tile.length < html.length).toBe(true);
    expect(tile).toMatch(/^<div class="cds--emvb-theme cds--tile"><h4 [^>]*>Plan<\/h4>/);
    expect(tile).toContain("Slot copy");
  });

  test("a tile without a heading renders no heading", () => {
    const html = render(el("tile", { heading: " ", level: "2" }));
    expect(html).toContain('<div class="cds--emvb-theme cds--tile"></div>');
  });

  test("an error notification is an alert with its kind named for screen readers", () => {
    const html = render(
      el("inline-notification", { kind: "error", title: "Save failed", subtitle: "Try again." }),
    );
    expect(html).toContain(
      '<div role="alert" class="cds--emvb-theme cds--inline-notification cds--inline-notification--hide-close-button cds--inline-notification--error">' +
        '<div class="cds--inline-notification__details"><div class="cds--inline-notification__text-wrapper">' +
        '<div class="cds--inline-notification__title"><span class="cds--visually-hidden">Error:</span><span>Save failed</span></div>' +
        '<div class="cds--inline-notification__subtitle"><span>Try again.</span></div>',
    );
  });

  test("other notification kinds are a status, and an empty subtitle is left out", () => {
    const html = render(
      el("inline-notification", { kind: "success", title: "Saved", subtitle: "" }),
    );
    expect(html).toContain('<div role="status" class="cds--emvb-theme cds--inline-notification');
    expect(html).not.toContain("cds--inline-notification__subtitle");
  });
});
