import type { ImportContext, MenuLink } from "./context.ts";
import { isRecord, str } from "./values.ts";
import { href, type N, node, plain, short, type Widget } from "./widget-node.ts";

/** W-1026: a site menu's links as Menu items (three levels, as the Menu shows). */
function menuItems(ctx: ImportContext, links: readonly MenuLink[], depth = 0): N[] {
  return links.slice(0, 50).map((entry) =>
    node(
      ctx,
      "menu-item",
      {
        text: short(entry.text || "Link", 200),
        ...(entry.href ? { href: entry.href.slice(0, 2000) } : {}),
        ...(entry.newTab ? { newTab: true } : {}),
      },
      { children: depth < 2 && entry.children ? menuItems(ctx, entry.children, depth + 1) : [] },
    ),
  );
}

/**
 * Elementor's Nav Menu → a Menu. W-1026: filled with the site menu's links when the dialog
 * found it (EmDash's WordPress import keeps the menu's name); otherwise empty, with a note.
 */
export const navMenu: Widget = (s, ctx, el) => {
  const name = str(s["menu"])?.trim();
  const vertical = str(s["layout"]) === "vertical" || str(s["layout"]) === "dropdown";
  if (name) ctx.menus.add(name.slice(0, 100));
  const links = name ? ctx.menuOf?.(name) : undefined;
  if (!links || links.length === 0) {
    ctx.note(
      "approximated",
      el,
      `The WordPress menu${name ? ` "${name.slice(0, 40)}"` : ""} isn't on this site; add its links to the Menu in the editor.`,
    );
  }
  return [
    node(
      ctx,
      "menu",
      { direction: vertical ? "column" : "row" },
      { children: links ? menuItems(ctx, links) : [] },
    ),
  ];
};

/**
 * Elementor's Mega Menu → a Menu whose items hold their dropdown content. W-1069: Elementor's
 * dropdowns span the menu unless Content width is Fit to content, so those panels are wide. The
 * content stays in the item (Elementor keeps it in the widget, not in a shared template), so it
 * isn't turned into a Section theme part.
 */
export const megaMenu: Widget = (s, ctx, _el, env, raw) => {
  const items = (Array.isArray(s["menu_items"]) ? s["menu_items"] : [])
    .filter(isRecord)
    .slice(0, 50);
  const kids = Array.isArray(raw["elements"]) ? raw["elements"] : [];
  const wide = str(s["content_width"]) !== "fit_to_content";
  const children = items.map((item, i) => {
    const text = plain(item["item_title"]).text || "Item";
    const panel =
      str(item["item_dropdown_content"]) === "yes"
        ? env.walk([kids[i]], { ...env, parentRow: false, depth: env.depth + 2 })
        : [];
    return node(
      ctx,
      "menu-item",
      {
        text: short(text),
        ...href(item["item_link"], ctx),
        ...(wide && panel.length > 0 ? { wide: true } : {}),
      },
      { children: panel },
    );
  });
  return [node(ctx, "menu", { direction: "row" }, { children })];
};
