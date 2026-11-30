import { describe, expect, test } from "bun:test";
import { ELEMENT_DESCRIPTORS } from "../../core/index.ts";
import { ELEMENT_ICONS, elementName } from "./element-chrome.ts";
import { setAdminExtensionManifests } from "./extension-manifests.ts";

describe("element chrome (W-361)", () => {
  test("every element type has an icon", () => {
    const missing = ELEMENT_DESCRIPTORS.map((descriptor) => descriptor.type).filter(
      (type) => ELEMENT_ICONS[type] === undefined,
    );
    expect(missing).toEqual([]);
  });
});

test("UX-036: no two Add panel tiles in one group share an icon", () => {
  const shared: string[] = [];
  const seen = new Map<string, string>();
  for (const { type, group } of ELEMENT_DESCRIPTORS) {
    if (type === "tab-panel") continue;
    const key = `${group}:${ELEMENT_ICONS[type]?.displayName ?? type}`;
    const first = seen.get(key);
    if (first) shared.push(`${first} and ${type}`);
    else seen.set(key, type);
  }
  expect(shared).toEqual([]);
});

describe("elementName: extension elements are named by their manifest label (#58)", () => {
  const manifest = (label: string) =>
    [
      {
        extensionApi: 1,
        id: "kit",
        label: "Kit",
        elements: [{ type: "ext:kit/card", name: "card", label }],
        panels: [],
        sources: [],
      },
    ] as never;
  test("a built-in keeps its own name, an unknown type has none", () => {
    expect(elementName("heading")).toBe("Heading");
    expect(elementName("ext:kit/card")).toBeUndefined();
  });
  test("an installed extension element is named by its label", () => {
    setAdminExtensionManifests(manifest("Pricing card"));
    try {
      expect(elementName("ext:kit/card")).toBe("Pricing card");
      expect(elementName("heading")).toBe("Heading");
    } finally {
      setAdminExtensionManifests([]);
    }
  });
});
