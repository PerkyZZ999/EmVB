export const fixtureSlug = "bombadil-editor";
export const fixtureTitle = "Bombadil editor";
export const rootId = "bombroot";
export const initialHeadings = [
  { id: "bombhead1", text: "One", level: 1 },
  { id: "bombhead2", text: "Two", level: 2 },
  { id: "bombhead3", text: "Three", level: 3 },
];

export type Heading = (typeof initialHeadings)[number];

export function fixtureLayout(schemaVersion: number) {
  return {
    schemaVersion,
    root: {
      id: rootId,
      type: "container",
      props: {},
      style: { flexDirection: "column" },
      children: initialHeadings.map(({ id, text, level }) => ({
        id,
        type: "heading",
        props: { text, level },
      })),
    },
  };
}

/** The extension-developer persona's page: the headings, every kit's button and hello's greeting. */
export function extensionLayout(schemaVersion: number) {
  const layout = fixtureLayout(schemaVersion);
  const kits = ["bulma", "carbon", "uikit", "pure", "spectrum"].map((kit) => ({
    id: `bomb${kit.slice(0, 4)}`,
    type: `ext:emvb-ext-${kit}/link-button`,
    props: { text: `${kit} button`, href: "/" },
  }));
  return {
    ...layout,
    root: {
      ...layout.root,
      children: [
        ...layout.root.children,
        ...kits,
        { id: "bombhelo", type: "ext:emvb-ext-hello/greeting", props: { text: "Hello" } },
      ],
    },
  };
}
