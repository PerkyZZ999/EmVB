import { afterEach, expect, test } from "bun:test";
import { act } from "react";
import { emptyDesign, type DesignSystem } from "../../core/index.ts";
import { cleanup, mount, settle } from "../../../test/dom/mount.ts";
import { StyleHistoryDialog } from "./StyleHistoryDialog.tsx";

afterEach(cleanup);

const withBrand = (value: string): DesignSystem => ({
  ...emptyDesign(),
  variables: { ...emptyDesign().variables, colors: [{ id: "brand", name: "Brand", value }] },
});

const items = [
  { id: "new", at: "2026-11-30T10:00:00Z", kind: "publish", by: "editor", userName: "Ada" },
  { id: "old", at: "2026-11-29T10:00:00Z", kind: "draft", by: "agent", userName: "Bo" },
];
const stored: Record<string, DesignSystem> = {
  new: withBrand("#111111"),
  old: withBrand("#222222"),
};

const fetcher = async (path: string, init?: RequestInit) => {
  if (path.endsWith("/design/history")) return Response.json({ data: { items } });
  const { id } = JSON.parse(String(init?.body)) as { id: string };
  return Response.json({ data: { design: stored[id] } });
};

test("W-1147: lists who saved each version, previews the picked one and restores it as the draft", async () => {
  const restored: DesignSystem[] = [];
  const rendered: string[] = [];
  await mount(
    <StyleHistoryDialog
      fetcher={fetcher}
      device="desktop"
      current={withBrand("#111111")}
      render={(design) => {
        const value = design.variables.colors[0]?.value ?? "";
        rendered.push(value);
        return `<p>${value}</p>`;
      }}
      onRestore={async (design) => {
        restored.push(design);
      }}
      onClose={() => undefined}
    />,
  );
  await settle();
  const versions = [...document.querySelectorAll<HTMLButtonElement>("[data-emvb-style-version]")];
  expect(versions.map((button) => button.querySelector("strong")?.textContent)).toEqual([
    "Published",
    "Draft",
  ]);
  expect(
    versions.map((button) => button.querySelector(".emvb-timeline-time")?.textContent),
  ).toEqual(["Ada", "AI agent (Bo)"]);
  expect(versions[0]?.getAttribute("aria-current")).toBe("true");
  expect(document.querySelector("[data-emvb-style-history-changes]")?.textContent).toBe(
    "Same as the current draft.",
  );

  await act(async () => versions[1]?.click());
  await settle();
  expect(versions[1]?.getAttribute("aria-current")).toBe("true");
  expect(rendered.includes("#222222")).toBe(true);
  expect(document.querySelector("[data-emvb-style-history-changes]")?.textContent).toContain(
    "Brand",
  );

  await act(async () =>
    document.querySelector<HTMLButtonElement>("[data-emvb-style-restore]")?.click(),
  );
  await settle();
  expect(restored.map((design) => design.variables.colors[0]?.value)).toEqual(["#222222"]);
  expect(document.querySelector("[data-emvb-style-history-status]")?.textContent).toBe(
    "Restored as the style draft. Publish styles when you're ready.",
  );
});

test("W-1147: a refused restore says why and keeps the dialog open", async () => {
  await mount(
    <StyleHistoryDialog
      fetcher={fetcher}
      device="desktop"
      current={emptyDesign()}
      render={() => null}
      onRestore={async () => {
        throw new Error("Site styles were changed in another tab or window (Brand).");
      }}
      onClose={() => undefined}
    />,
  );
  await settle();
  await act(async () =>
    document.querySelector<HTMLButtonElement>("[data-emvb-style-restore]")?.click(),
  );
  await settle();
  expect(document.querySelector('[role="alert"]')?.textContent).toContain("another tab");
  expect(document.querySelector("[data-emvb-style-restore]") !== null).toBe(true);
});

test("W-1147: an empty history says how versions are added", async () => {
  const empty = async () => Response.json({ data: { items: [] } });
  await mount(
    <StyleHistoryDialog
      fetcher={empty}
      device="desktop"
      current={emptyDesign()}
      render={() => null}
      onRestore={async () => undefined}
      onClose={() => undefined}
    />,
  );
  await settle();
  expect(document.querySelector("[data-emvb-style-history-empty]")?.textContent).toBe(
    "No Site styles saved yet. Each style save and publish adds one.",
  );
});
