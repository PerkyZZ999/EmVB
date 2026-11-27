import { ELEMENT_DESCRIPTORS } from "../../../packages/emvb/src/core/index.ts";

export interface Feature {
  title: string;
  body: string;
}

export interface FeatureGroup {
  id: string;
  label: string;
  items: Feature[];
}

export const featureGroups: FeatureGroup[] = [
  {
    id: "build",
    label: "Build",
    items: [
      {
        title: "Drag, drop, nest",
        body: "Drop elements from the Add panel onto the canvas or straight into the Layers tree, then reorder and nest them there or with the keyboard.",
      },
      {
        title: "Edit text in place",
        body: "Double-click a heading or paragraph on the canvas and type.",
      },
      {
        title: "Copy, paste, undo",
        body: "Copy elements and styles between pages, and step back through up to 100 edits with Ctrl or Cmd + Z. Your latest steps are still there when you reopen the page.",
      },
      {
        title: "Compare versions",
        body: "Put any two saved versions, or a version and the current page, side by side with the changes outlined. Name the versions that matter and restore one section or the whole page.",
      },
      {
        title: "An image editor",
        body: "Crop, adjust, filter, curves and blur a media-library picture without leaving the admin, saved as a new copy.",
      },
      {
        title: "An icon library",
        body: "Over 15,000 icons from Lucide, Font Awesome Free, Tabler and Remix, or upload your own SVG.",
      },
    ],
  },
  {
    id: "widgets",
    label: "Widgets and publishing",
    items: [
      {
        title: "Common widgets",
        body: "Star rating, alert, icon and image boxes, testimonial, social icons, a gallery with a lightbox and a carousel, accessible and script-free unless you turn on an option that needs one.",
      },
      {
        title: "Marketing widgets",
        body: "Counters, progress bars, countdowns, maps that load on request, price tables and lists, calls to action, flip boxes, animated headlines, share buttons and hotspots, with motion that respects reduced-motion settings and can be paused.",
      },
      {
        title: "Site widgets",
        body: "A search form, mega menu panels that hold any layout, off-canvas panels for mobile menus and carts, and a light and dark Theme toggle. Each works from the keyboard and adds a script only if it needs one.",
      },
      {
        title: "Content widgets",
        body: "Breadcrumbs with search-engine markup, code blocks with syntax colours drawn on the server, and data tables you type, paste from a spreadsheet or fill from a collection.",
      },
      {
        title: "Loops visitors can filter",
        body: "Let visitors narrow a list of posts by category or tag and change its order with a plain form, list related posts under an article, and show the author's photo and bio.",
      },
      {
        title: "Schedule publishing",
        body: "Pick the date and time a page or theme part goes live; EmDash publishes it by itself.",
      },
      {
        title: "Templates and synced sections",
        body: "Ready-made hero, features, pricing, FAQ, team, contact and footer sections in your own Site styles, page templates for new pages, and Section elements that render a shared part live.",
      },
    ],
  },
  {
    id: "style",
    label: "Style",
    items: [
      {
        title: "Four states",
        body: "Normal, Hover, Focus and Active, each with its own styles, plus transitions between them.",
      },
      {
        title: "Per device",
        body: "Tablet (up to 1024 px) and mobile (up to 767 px) overrides, and hide on device.",
      },
      {
        title: "Backgrounds",
        body: "Images, linear, radial and conic gradients with up to 10 stops, overlays and background video.",
      },
      {
        title: "Grid and flexbox",
        body: "Flexbox and CSS Grid containers, with 1 to 12 columns and spans on the children.",
      },
      {
        title: "Motion and sticky headers",
        body: "Fade, slide and scale in, scroll effects, and sticky headers that shrink, change colour or hide while scrolling down. Reduced motion turns them off.",
      },
    ],
  },
  {
    id: "system",
    label: "Design system",
    items: [
      {
        title: "Variables",
        body: "Colours with an optional dark mode value, fonts with your own or Google font files served from your site, font sizes and spacings, published as CSS custom properties.",
      },
      {
        title: "Classes with a clear order",
        body: "When two classes set the same property, the one lower in the list wins. Local styles still win.",
      },
      {
        title: "Tag defaults",
        body: "Set the look of every h1, paragraph or link once.",
      },
      {
        title: "Staged until published",
        body: "Site style changes wait as a draft until you press Publish styles, then reach every live page. Compare the draft with the published styles on a real page first.",
      },
      {
        title: "Import and export",
        body: "Move a design between sites as JSON. Pages come over from Elementor, WordPress blocks or plain HTML as drafts, with a report.",
      },
    ],
  },
];

/** The Add panel's groups, in the editor's order. */
const addGroups = [
  { id: "layout", label: "Layout" },
  { id: "content", label: "Content" },
  { id: "dynamic", label: "Dynamic" },
  { id: "form", label: "Form" },
] as const;

/** Every element the Add panel offers (Tab panels come with their Tabs), grouped as it shows them. */
export const addPanel = addGroups.map(({ id, label }) => ({
  id,
  label,
  items: ELEMENT_DESCRIPTORS.filter((d) => d.group === id && d.type !== "tab-panel").map((d) => ({
    type: d.type,
    name: d.name,
  })),
}));

export const elementCount = addPanel.reduce((sum, group) => sum + group.items.length, 0);
