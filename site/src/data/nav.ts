import { project } from "./project";

export type NavLink = { href: string; label: string; note?: string };
export type NavGroup = { label: string; items: readonly NavLink[] };
export type NavEntry = NavLink | NavGroup;

export const isGroup = (entry: NavEntry): entry is NavGroup => "items" in entry;

/** The top bar: two menus and three direct links, so the row stays short as the site grows. */
export const nav: readonly NavEntry[] = [
  {
    label: "Product",
    items: [
      { href: "/", label: "Overview", note: "What EmVB is, in one page" },
      { href: "/#features", label: "Features", note: "Elements, widgets, loops and forms" },
      { href: "/#styles", label: "Styling", note: "Site styles, classes and variables" },
      { href: "/#theme-builder", label: "Theme Builder", note: "Headers, footers and templates" },
      {
        href: "/#under-the-hood",
        label: "Under the hood",
        note: "Static HTML, no runtime lock-in",
      },
      {
        href: "/#faq",
        label: "Frequently asked questions",
        note: "Versions, hosting, languages, moving in",
      },
    ],
  },
  {
    label: "Documentation",
    items: [
      { href: "/docs/", label: "All documentation", note: "Guides for editors and developers" },
      {
        href: "/docs/install-in-a-host-site/",
        label: "Install EmVB",
        note: "Add it to an EmDash site",
      },
      {
        href: "/docs/editor/",
        label: "Work in the editor",
        note: "Canvas, Layers and the inspector",
      },
      { href: "/docs/mcp/", label: "AI agents (MCP)", note: "Let an agent draft pages for review" },
      { href: "/docs/ui-kits/", label: "UI kits", note: "Bulma, Carbon, UIkit, Pure, Spectrum" },
      {
        href: "/docs/extensions-api/",
        label: "Extensions API reference",
        note: "Build your own elements",
      },
    ],
  },
  { href: "/extensions/", label: "Extensions Registry" },
  { href: "/playground/", label: "Playground" },
  { href: "/changelog/", label: "Changelog" },
];

/** Every top-bar link, menus flattened, in order. */
export const navLinks: readonly NavLink[] = nav.flatMap((entry) =>
  isGroup(entry) ? entry.items : [entry],
);

/** The footer keeps every home-page section and every top-level page. */
export const footerNav = [
  { href: "/", label: "Home" },
  { href: "/#features", label: "Features" },
  { href: "/#styles", label: "Styling" },
  { href: "/#theme-builder", label: "Theme Builder" },
  { href: "/#under-the-hood", label: "Under the hood" },
  { href: "/#faq", label: "Frequently asked questions" },
  { href: "/docs/", label: "Documentation" },
  { href: "/extensions/", label: "Extensions Registry" },
  { href: "/playground/", label: "Playground" },
  { href: "/changelog/", label: "Changelog" },
] as const;

export const externalLinks = [
  { href: project.repoUrl, label: "GitHub" },
  { href: project.npmUrl, label: "npm" },
] as const;
