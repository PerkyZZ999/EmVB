import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import {
  clearExtensions,
  emptyDesign,
  LAYOUT_SCHEMA_VERSION,
  rememberExtensions,
  renderPage,
} from "@perkyzz/emvb/core";
import bulma from "./index.ts";

const node = (id: string, name: string, props: Record<string, unknown>, children?: unknown[]) => ({
  id,
  type: `ext:emvb-ext-bulma/${name}`,
  props,
  ...(children ? { children } : {}),
});

const render = (...children: unknown[]) =>
  renderPage(
    {
      schemaVersion: LAYOUT_SCHEMA_VERSION,
      root: { id: "root0001", type: "container", props: {}, children },
    } as Parameters<typeof renderPage>[0],
    emptyDesign(),
    { mode: "public" },
  ).html;

beforeEach(() => {
  rememberExtensions([bulma]);
});
afterEach(() => {
  clearExtensions();
});

describe("W-1101 Bulma card", () => {
  test("renders the author's content in its body slot under the chosen heading level", () => {
    const html = render(
      node("card0001", "card", { title: "Plans", body: "", level: "4" }, [
        { id: "text0001", type: "text", props: { text: "Slot copy" } },
        node("tagg0001", "tag", { text: "Inside", color: "success" }),
      ]),
    );
    expect(html).not.toContain("emvb-ext-missing");
    expect(html).toMatch(/class="emvb-div-block( \S+)* bulma-card"/);
    expect(html).toMatch(
      /<h4 [^>]*class="emvb-heading( \S+)* bulma-card-header-title"[^>]*>Plans<\/h4>/,
    );
    expect(html).toMatch(/bulma-card-content"[^>]*><p [^>]*>Slot copy<\/p>/);
    expect(html).toContain("bulma-tag bulma-is-success");
  });

  test("a card saved before 1.5 still shows its body text, above any slot content", () => {
    const html = render(
      node("card0001", "card", { title: "Old", body: "Saved body", level: "3" }, [
        { id: "text0001", type: "text", props: { text: "Later copy" } },
      ]),
    );
    expect(html.indexOf("Saved body")).toBeGreaterThan(-1);
    expect(html.indexOf("Saved body")).toBeLessThan(html.indexOf("Later copy"));
    expect(html).toMatch(/<h3 [^>]*bulma-card-header-title[^>]*>Old<\/h3>/);
  });
});

describe("W-1101 Bulma button, tag and notification", () => {
  test("the button is a real link with its colour and size modifiers", () => {
    const html = render(
      node("butn0001", "link-button", {
        text: "Buy",
        href: "/buy",
        color: "danger",
        size: "large",
      }),
    );
    expect(html).toMatch(
      /<a [^>]*class="emvb-link( \S+)* bulma-button bulma-is-danger bulma-is-large"[^>]*>Buy<\/a>/,
    );
    expect(html).toMatch(/<a [^>]*href="\/buy"/);
  });

  test("default colour and normal size add no modifier", () => {
    const html = render(
      node("butn0001", "link-button", {
        text: "Plain",
        href: "/",
        color: "default",
        size: "normal",
      }),
    );
    expect(html).toMatch(/class="emvb-link( \S+)* bulma-button"/);
  });

  test("tag and notification keep their native classes and text", () => {
    const html = render(
      node("tagg0001", "tag", { text: "Beta", color: "warning" }),
      node("note0001", "notification", { text: "Saved <b>ok</b>", color: "info" }),
    );
    expect(html).toMatch(/<span [^>]*class="bulma-tag bulma-is-warning"[^>]*>Beta<\/span>/);
    expect(html).toMatch(
      /<div [^>]*class="bulma-notification bulma-is-info"[^>]*>Saved &lt;b&gt;ok/,
    );
  });
});
