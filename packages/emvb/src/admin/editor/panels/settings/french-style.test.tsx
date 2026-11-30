import { afterEach, beforeEach, expect, test } from "bun:test";
import { act } from "react";
import {
  emptyDesign,
  type DesignSystem,
  type FlatStyleProps,
  type LayoutNode,
} from "../../../../core/index.ts";
import { englishLeaks } from "../../../../../test/dom/english.ts";
import { cleanup, mount, settle, untilPopupClosed } from "../../../../../test/dom/mount.ts";
import { attributeErrors, htmlIdError } from "./advanced-rules.ts";
import {
  AttributesEditor,
  ContainerQueryFields,
  DirectionField,
  HtmlIdField,
} from "./AdvancedFields.tsx";
import { BoxControl } from "./BoxControl.tsx";
import { BOX_GROUPS } from "./box-sides.ts";
import { ClassChipInput } from "./ClassChipInput.tsx";
import { parseLengthDraft } from "./length-units.ts";
import { parseStyleValue } from "./query-style.ts";
import { StateSwitcher } from "./StateSwitcher.tsx";
import { IMPLEMENTED_STYLE_KEYS, StyleRow } from "./StyleRow.tsx";
import { StyleSources } from "./StyleSources.tsx";
import type { StyleKey } from "./style-sections.ts";
import { TextMarksControl } from "./TextMarksControl.tsx";

// W-1125: the Style tab's controls in the French admin carry no English.
let lang = "";
beforeEach(() => {
  lang = document.documentElement.lang;
  document.documentElement.lang = "fr";
});
afterEach(async () => {
  await cleanup();
  document.documentElement.lang = lang;
});

/**
 * Stored data the fixtures show on purpose (class names, CSS values), and "Centre", French though
 * the detector lists it as British English.
 */
const ALLOW = ["Carte", "Noto Sans, system-ui, sans-serif", "Centre"];

/** The page's text, without colour pickers (ColorControl is checked with the panels). */
function leaks(): string[] {
  const copy = document.body.cloneNode(true) as HTMLElement;
  for (const color of copy.querySelectorAll('[data-emvb-control="color"]')) color.remove();
  return englishLeaks(copy, ALLOW);
}

/** The page's leaks, plus those of each select and menu, opened one at a time and closed again. */
async function pageLeaks(): Promise<string[]> {
  const found = new Set(leaks());
  for (const trigger of document.querySelectorAll<HTMLElement>(
    '[role="combobox"], [aria-haspopup="menu"]',
  )) {
    // oxlint-disable-next-line no-await-in-loop -- one popup at a time
    await act(async () => {
      trigger.dispatchEvent(new MouseEvent("pointerdown", { bubbles: true }));
      trigger.dispatchEvent(new MouseEvent("mousedown", { bubbles: true }));
      trigger.click();
      await new Promise((resolve) => setTimeout(resolve, 10));
    });
    for (const leak of leaks()) found.add(leak);
    // oxlint-disable-next-line no-await-in-loop
    await act(async () => {
      document.activeElement?.dispatchEvent(
        new KeyboardEvent("keydown", { key: "Escape", bubbles: true }),
      );
    });
    // oxlint-disable-next-line no-await-in-loop
    await untilPopupClosed();
  }
  return [...found];
}

const design: DesignSystem = {
  ...emptyDesign(),
  classes: [{ id: "carte", name: "Carte", style: { opacity: 0.5 }, states: { hover: {} } }],
};

const SET: FlatStyleProps = {
  boxShadow: { x: 0, y: 4, blur: 12, spread: 0, color: "#000000" },
  filter: { blur: 2, brightness: 110 },
  backdropFilter: { blur: 4 },
  transform: { x: 4, scale: 105 },
  entrance: { type: "fade-up", duration: 400, delay: 100, trigger: "view" },
  transition: { duration: 200, easing: "ease-in-out", property: "transform" },
  scrollMotion: {
    range: "cross",
    effects: [
      { type: "fade", from: 0, to: 100 },
      { type: "move-y", from: 40, to: 0 },
    ],
  },
  stickyMotion: { hide: true, shadow: true, distance: 200 },
  position: "sticky",
  textAlign: "justify",
  textTransform: "capitalize",
  textDecoration: "line-through",
  overflow: "clip",
  alignSelf: "baseline",
  objectFit: "scale-down",
  objectPosition: "bottom right",
  fontStyle: "italic",
  whiteSpace: "pre-wrap",
  overflowWrap: "anywhere",
  cursor: "not-allowed",
  borderStyle: "dashed",
  fontWeight: 600,
  flexDirection: "row-reverse",
  justifyContent: "space-evenly",
  flexWrap: "wrap-reverse",
  fontFamily: "Noto Sans, system-ui, sans-serif",
  backgroundImage: "/uploads/photo.jpg",
  backgroundRepeat: "repeat-x",
  overlay: { color: "#000000", opacity: 0.4 },
  width: { value: 50, unit: "%" },
  lineHeight: 1.5,
};

/** Rows other work items own: colour pickers (panels), icon and loop motion (content settings). */
const OWNED_ELSEWHERE = new Set<StyleKey>([
  "color",
  "backgroundColor",
  "borderColor",
  "markerColor",
  "loopMotion",
  "iconRotate",
  "iconFlip",
  "iconShadow",
  "iconAnimation",
]);
const KEYS = [...new Set(IMPLEMENTED_STYLE_KEYS)].filter((key) => !OWNED_ELSEWHERE.has(key));

const row = (styleKey: StyleKey, style: FlatStyleProps, inherited?: FlatStyleProps) =>
  mount(
    <StyleRow
      styleKey={styleKey}
      style={style}
      inherited={inherited}
      design={design}
      elementType="image"
      onPatch={() => undefined}
      onDesignChange={async () => undefined}
    />,
  );

test("W-1125: every Style row reads French, unset, set and inherited", async () => {
  const found = new Set<string>();
  for (const key of KEYS) {
    for (const [style, inherited] of [[{}], [SET], [{}, SET]] as const) {
      // oxlint-disable-next-line no-await-in-loop -- one row at a time
      await row(key, style, inherited);
      // Selects and menus list the same options whatever is set, so open them once per row.
      // oxlint-disable-next-line no-await-in-loop
      const shown = style === SET ? await pageLeaks() : leaks();
      for (const leak of shown) found.add(`${key}: ${leak}`);
    }
  }
  expect([...found]).toEqual([]);
}, 60_000);

test("W-1125: background fills, gradients and overlays read French", async () => {
  const found = new Set<string>();
  const fills: FlatStyleProps[] = [
    {},
    {
      gradient: {
        type: "radial",
        position: "top left",
        stops: [
          { color: "#ffffff", at: 0 },
          { color: "#000000", at: 100 },
        ],
      },
    },
    {
      gradient: {
        type: "linear",
        angle: 90,
        stops: [
          { color: "#ffffff", at: 0 },
          { color: "#808080", at: 50 },
          { color: "#000000", at: 100 },
        ],
      },
    },
    { backgroundImage: "/uploads/photo.jpg", overlay: SET.overlay },
    {
      backgroundVideo: "/uploads/clip.mp4",
      overlay: {
        gradient: {
          type: "linear",
          stops: [
            { color: "#000000", at: 0 },
            { color: "#ffffff", at: 100 },
          ],
        },
      },
    },
    { backgroundColor: "#ff0000", backgroundImage: "/uploads/photo.jpg" },
  ];
  for (const style of fills) {
    // oxlint-disable-next-line no-await-in-loop -- one fill at a time
    await mount(
      <StyleRow
        styleKey="backgroundColor"
        style={style}
        design={design}
        elementType="container"
        onPatch={() => undefined}
        onDesignChange={async () => undefined}
      />,
    );
    // oxlint-disable-next-line no-await-in-loop
    for (const leak of await pageLeaks()) found.add(leak);
  }
  expect([...found]).toEqual([]);
});

test("W-1125: four-box controls, linked and unlinked, read French", async () => {
  const found = new Set<string>();
  for (const group of BOX_GROUPS) {
    for (const style of [{}, { [group.sides[0]]: { value: 4, unit: "px" } }]) {
      // oxlint-disable-next-line no-await-in-loop -- one control at a time
      await mount(
        <BoxControl group={group} style={style} design={design} onPatch={() => undefined} />,
      );
      // oxlint-disable-next-line no-await-in-loop
      for (const leak of await pageLeaks()) found.add(leak);
    }
  }
  expect([...found]).toEqual([]);
});

const heading: LayoutNode = {
  id: "head0001",
  type: "heading",
  props: {
    text: "Bonjour à tous",
    level: 2,
    marks: [
      { start: 0, end: 7, bold: true, italic: true },
      { start: 8, end: 14, color: "#ff0000", href: "/contact", newTab: true },
    ],
  },
  classes: ["carte", "disparue"],
  style: { opacity: 0.9 },
  devices: { mobile: { opacity: 0.5 } },
  states: { hover: { opacity: 1 } },
  query: { min: 480, style: { opacity: 0.4 } },
  attributes: [
    { name: "data-x", value: "1" },
    { name: "onclick", value: "" },
  ],
};

test("W-1125: classes, states, sources, formatting and Advanced read French", async () => {
  await mount(
    <div data-emvb-fields="">
      <input data-emvb-field="text" defaultValue="Bonjour à tous" />
      <TextMarksControl node={heading} onChange={() => undefined} />
      <ClassChipInput
        applied={heading.classes}
        design={design}
        editing="carte"
        onEdit={() => undefined}
        onChange={() => undefined}
        onDesignChange={async () => undefined}
        onSaveLocal={async () => undefined}
      />
      <ClassChipInput
        applied={["carte", "carte2"]}
        design={design}
        editing={null}
        onEdit={() => undefined}
        onChange={() => undefined}
        onDesignChange={async () => undefined}
        onSaveLocal={async () => undefined}
      />
      <StateSwitcher value="hover" states={heading.states} className="Carte" onChange={() => {}} />
      <StateSwitcher value="focus" states={undefined} className={null} onChange={() => {}} />
      <StyleSources node={heading} design={design} device="mobile" state="hover" />
      <HtmlIdField node={{ ...heading, htmlId: "emvb-x" }} layout={null} onChange={() => {}} />
      <DirectionField node={{ ...heading, dir: "rtl" }} onChange={() => {}} />
      <ContainerQueryFields node={{ ...heading, children: [] } as LayoutNode} onChange={() => {}} />
      <AttributesEditor attributes={heading.attributes} onChange={() => undefined} />
    </div>,
  );
  const button = (name: string) =>
    [...document.querySelectorAll("button")].find((b) => b.textContent === name);
  await act(async () => button("Enregistrer les styles locaux comme classe")?.click());
  await act(async () => button("Utiliser le style actuel à cette largeur")?.click());
  const input = document.querySelector<HTMLInputElement>("[data-emvb-class-input]");
  await act(async () => input?.focus());
  await settle();
  // No words selected: the formatting buttons say why.
  await act(async () => button("Effacer")?.click());
  expect(await pageLeaks()).toEqual([]);
});

test("W-1125: validation messages read French", async () => {
  const messages = [
    ...(["16pt", "1,5", "-4", "99999", "auto", "10-20", "abc"] as const).flatMap((text) =>
      (["width", "borderWidth", "lineHeight", "fontSize"] as const).map((key) => {
        const parsed = parseLengthDraft(text, key, key === "lineHeight" ? "x" : "px");
        return parsed.ok ? "" : parsed.message;
      }),
    ),
    ...[
      parseStyleValue("constructor", "1"),
      parseStyleValue("opacity", ""),
      parseStyleValue("opacity", "1,5"),
      parseStyleValue("position", "nowhere"),
    ].map((parsed) => ("error" in parsed ? parsed.error : "")),
    htmlIdError("1x", null, "a"),
    htmlIdError("emvb-x", null, "a"),
    htmlIdError("location", null, "a"),
    ...attributeErrors([
      { name: "onclick", value: "" },
      { name: "data-emvb-node", value: "" },
      { name: "data-a", value: "x".repeat(300) },
      { name: "data-b", value: "a\nb" },
      { name: "data-b", value: "" },
    ]),
  ].filter((message): message is string => Boolean(message));
  expect(messages.length).toBeGreaterThan(15);
  await mount(
    <ul>
      {[...new Set(messages)].map((message) => (
        <li key={message}>{message}</li>
      ))}
    </ul>,
  );
  expect(leaks()).toEqual([]);
});
