import { colorAt, deviceStyles, textReader, typographyReader } from "./style.ts";
import { image, isRecord, link, str } from "./values.ts";
import { box, href, type N, node, plain, short, styled, type Widget } from "./widget-node.ts";

/** W-1049: Elementor's Call to Action → a Call to action: picture, title, text, button, ribbon. */
export const callToAction: Widget = (s, ctx, el) => {
  const title = plain(s["title"]).text.slice(0, 200);
  if (!title) return [];
  const level = Number(/^h([2-6])$/.exec(str(s["title_tag"]) ?? "h2")?.[1] ?? 2);
  const bg = image(s["bg_image"]);
  if (bg) ctx.externalImage(bg.url);
  const layout = str(s["layout"]);
  const where =
    str(s["skin"]) === "cover"
      ? "behind"
      : layout === "left"
        ? "left"
        : layout === "right"
          ? "right"
          : "top";
  const target = href(s["link"], ctx);
  const btn = plain(s["button"]).text.slice(0, 80);
  const description = plain(s["description"]).text;
  const ribbon = plain(s["ribbon_title"]).text.slice(0, 30);
  ctx.note("approximated", el, "Call to Action boxes keep their content, not their hover effects.");
  const fill = colorAt(s, "background_color", ctx);
  return [
    node(
      ctx,
      "cta",
      {
        title,
        ...(level !== 3 ? { titleLevel: level } : {}),
        ...(description ? { text: short(description) } : {}),
        ...(bg ? { src: bg.url, alt: bg.alt ?? "" } : {}),
        layout: where,
        ...(btn && target.href ? { buttonText: btn } : {}),
        ...target,
        ...(ribbon ? { ribbon } : {}),
      },
      fill ? { style: { backgroundColor: fill } } : {},
    ),
  ];
};

const CURRENCY_SYMBOLS: Record<string, string> = {
  dollar: "$",
  euro: "€",
  pound: "£",
  yen: "¥",
  rupee: "₹",
  franc: "₣",
  real: "R$",
  baht: "฿",
  krona: "kr",
  lira: "₺",
  peseta: "₧",
  peso: "₱",
  shekel: "₪",
  won: "₩",
  guilder: "ƒ",
};

/** W-1049: Elementor's Price Table → a Price table: price, sale price, features, button, ribbon. */
export const priceTable: Widget = (s, ctx, el) => {
  const title = plain(s["heading"]).text.slice(0, 120);
  const price = plain(s["price"]).text.slice(0, 20);
  if (!title && !price) return [];
  const currency = (
    str(s["currency_symbol"]) === "custom"
      ? plain(s["currency_symbol_custom"]).text
      : (CURRENCY_SYMBOLS[str(s["currency_symbol"]) ?? "dollar"] ?? "")
  ).slice(0, 5);
  const regular = s["sale"] === "yes" ? plain(s["original_price"]).text.slice(0, 20) : "";
  const features = (Array.isArray(s["features_list"]) ? s["features_list"] : [])
    .filter(isRecord)
    .map((f) => plain(f["item_text"]).text.slice(0, 200))
    .filter(Boolean)
    .slice(0, 30);
  const sub = plain(s["sub_heading"]).text;
  const footer = plain(s["footer_additional_info"]).text;
  const description = [sub, footer].filter(Boolean).join("\n").slice(0, 500);
  const target = href(s["link"], ctx);
  const btn = plain(s["button_text"]).text.slice(0, 80);
  const ribbon = s["show_ribbon"] === "yes" ? plain(s["ribbon_title"]).text.slice(0, 30) : "";
  if (footer) ctx.note("approximated", el, "A price table's footer text joined its description.");
  const level = Number(/^h([2-6])$/.exec(str(s["heading_tag"]) ?? "h3")?.[1] ?? 3);
  return [
    node(ctx, "price-table", {
      title: title || price,
      ...(level !== 3 ? { titleLevel: level } : {}),
      ...(description ? { description } : {}),
      price: price || "0",
      ...(currency ? { currency } : {}),
      ...(plain(s["period"]).text ? { period: plain(s["period"]).text.slice(0, 40) } : {}),
      ...(regular ? { regularPrice: regular } : {}),
      ...(features.length > 0 ? { features } : {}),
      ...(btn && target.href ? { buttonText: btn, buttonHref: target.href } : {}),
      ...(target.newTab && btn ? { newTab: true } : {}),
      ...(s["show_ribbon"] === "yes" ? { featured: true, ...(ribbon ? { ribbon } : {}) } : {}),
    }),
  ];
};

/** W-1049: Elementor's Price List → a Price list, one item per row with its picture and link. */
export const priceList: Widget = (s, ctx, el) => {
  const rows = (Array.isArray(s["price_list"]) ? s["price_list"] : []).filter(isRecord);
  if (rows.length > 50) ctx.note("skipped", el, "Price lists keep their first 50 items.");
  const items: N[] = [];
  for (const row of rows.slice(0, 50)) {
    const title = plain(row["title"]).text.slice(0, 120);
    if (!title) continue;
    const img = image(row["image"]);
    if (img) ctx.externalImage(img.url);
    const target = href(row["link"], ctx);
    const description = plain(row["item_description"]).text.slice(0, 500);
    items.push(
      node(ctx, "price-list-item", {
        title,
        price: plain(row["price"]).text.slice(0, 20),
        ...(description ? { description } : {}),
        ...(img ? { src: img.url, ...(img.alt ? { alt: img.alt } : {}) } : {}),
        ...target,
      }),
    );
  }
  return items.length > 0 ? [node(ctx, "price-list", {}, { children: items })] : [];
};

/** W-1049: Elementor's Flip Box → a Flip box: front and back, its direction and button. */
export const flipBox: Widget = (s, ctx, el) => {
  const frontTitle = plain(s["title_text_a"]).text.slice(0, 200);
  const backTitle = plain(s["title_text_b"]).text.slice(0, 200);
  if (!frontTitle && !backTitle) return [];
  const frontText = plain(s["description_text_a"]).text;
  const backText = plain(s["description_text_b"]).text;
  const target = href(s["link"], ctx);
  const btn = plain(s["button_text"]).text.slice(0, 80);
  const direction = str(s["flip_direction"]);
  if (image(s["image"]) || isRecord(s["selected_icon"]))
    ctx.note("approximated", el, "A flip box's front image or icon was left out.");
  return [
    node(ctx, "flip-box", {
      frontTitle: frontTitle || backTitle,
      ...(frontText ? { frontText: short(frontText) } : {}),
      ...(backTitle ? { backTitle } : {}),
      ...(backText ? { backText: short(backText) } : {}),
      ...(btn && target.href ? { buttonText: btn, ...target } : {}),
      ...(direction === "left" || direction === "up" || direction === "down" ? { direction } : {}),
    }),
  ];
};

export const blockquote: Widget = (s, ctx) => {
  const content = plain(s["blockquote_content"]).text;
  if (!content) return [];
  const author = plain(s["author_name"]).text;
  return [
    box(
      ctx,
      [
        node(
          ctx,
          "text",
          { text: short(content) },
          { style: { fontSize: { value: 1.2, unit: "em" } } },
        ),
        ...(author ? [node(ctx, "text", { text: short(`— ${author}`) })] : []),
      ],
      {
        gap: { value: 8, unit: "px" },
        borderStyle: "solid",
        borderLeftWidth: { value: 4, unit: "px" },
        paddingLeft: { value: 20, unit: "px" },
      },
    ),
  ];
};

/** Elementor's highlight shapes → the closest Animated headline mark. */
const HEADLINE_MARKERS: Record<string, "underline" | "circle" | "strike"> = {
  circle: "circle",
  curly: "underline",
  underline: "underline",
  double: "underline",
  double_underline: "underline",
  underline_zigzag: "underline",
  diagonal: "strike",
  strikethrough: "strike",
  x: "strike",
};

/** W-1049: Elementor's Animated Headline → an Animated headline with its mark or rotating words. */
export const animatedHeadline: Widget = (s, ctx, el) => {
  const rotate = str(s["headline_style"]) === "rotate";
  const words = (str(s["rotating_text"]) ?? "")
    .split("\n")
    .map((w) => plain(w).text.slice(0, 120))
    .filter(Boolean);
  const highlight = (rotate ? words[0] : plain(s["highlighted_text"]).text)?.slice(0, 120) ?? "";
  const before = plain(s["before_text"]).text.slice(0, 200);
  const after = plain(s["after_text"]).text.slice(0, 200);
  if (!highlight && !before && !after) return [];
  const level = Number(/^h([1-6])$/.exec(str(s["tag"]) ?? "h3")?.[1] ?? 3);
  if (link(s["link"])) ctx.note("approximated", el, "An animated headline's link was left out.");
  const marker = HEADLINE_MARKERS[str(s["marker"]) ?? "circle"] ?? "underline";
  return [
    styled(
      node(ctx, "headline", {
        level,
        ...(before ? { before } : {}),
        highlight: highlight || before || after,
        ...(after && highlight ? { after } : {}),
        mark: rotate ? "none" : marker,
        ...(rotate && words.length > 1
          ? { rotate: words.slice(1, 11), rotating: true, turns: s["loop"] === "yes" ? 5 : 1 }
          : {}),
      }),
      deviceStyles(s, ctx, el, [
        typographyReader("title_typography", "primary"),
        textReader("title_color", "secondary", "alignment"),
      ]),
    ),
  ];
};
