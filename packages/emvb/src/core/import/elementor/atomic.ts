/**
 * Elementor 4 "atomic" elements (W-945): e-flexbox, e-div-block, e-heading, e-paragraph,
 * e-button, e-image, e-svg, e-form…, e-accordion…, e-tabs…. Their styles are CSS properties
 * with typed values (`{ $$type, value }`) in classes, each class a list of variants by
 * breakpoint and state. A template export carries the global classes and variables it uses
 * (`global_classes`, `global_variables`); their styles are inlined on each element, so an
 * import never rewrites the site's own design system.
 */
import { FIELD_NAME_PATTERN, type TextMark } from "../../schema/layout.ts";
import { sanitizeHref } from "../../sanitize/href.ts";
import { sanitizeMediaUrl } from "../../sanitize/media-url.ts";
import { type ImportContext, type ImportedClass, svgFileId } from "./context.ts";
import { combineLayers, inlineOver, type Layers, STATE_NAMES } from "./classes.ts";
import { declarations, decodeRawCss, finishBorders } from "./css.ts";
import { cleanText, decodeEntities, embedVideoUrl, inlineMarks, splitLong } from "./html.ts";
import type { Style } from "./style.ts";
import { altFromUrl, changedKeys, isEmptyStyle, isRecord, type Settings, str } from "./values.ts";
import { type AtomicSnapshots, type ClassDef, type ClassVariant, typeOf, un } from "./snapshots.ts";
import { type Env, type N, node } from "./widget-node.ts";
import { convert } from "./atomic-properties.ts";

const DEVICE_OF: Record<string, "wide" | "desktop" | "laptop" | "tablet" | "mobile"> = {
  desktop: "desktop",
  // W-959: EmVB has a Wide screen device (2400 px and up), like Elementor's.
  widescreen: "wide",
  // W-956: EmVB has a Laptop device (up to 1366 px), like Elementor's.
  laptop: "laptop",
  tablet_extra: "tablet",
  tablet: "tablet",
  mobile_extra: "mobile",
  mobile: "mobile",
};
/** Elementor's desktop-first cascade, narrowest last: later entries win. */
const BREAKPOINT_ORDER = [
  "widescreen",
  "desktop",
  "laptop",
  "tablet_extra",
  "tablet",
  "mobile_extra",
  "mobile",
];

type AtomicStyle = {
  style: Style;
  devices: { laptop?: Style; tablet?: Style; mobile?: Style };
  states: { hover?: Style; focus?: Style; active?: Style };
  display: { wide?: string; desktop?: string; laptop?: string; tablet?: string; mobile?: string };
  columns: { desktop?: number; tablet?: number; mobile?: number };
  tracks: { desktop?: string[]; tablet?: string[]; mobile?: string[] };
  fullRow: boolean;
};

/**
 * W-958: with "Add Elementor's classes" on, an element points at its Elementor global classes as
 * EmVB classes and keeps inline only what makes it look exactly as before (see `inlineOver`).
 * When the classes can't give that look (a class sets something the element doesn't have, two
 * classes disagree, or a class isn't valid), the element keeps its full inline style.
 */
function useClasses(n: N, el: Settings, snap: AtomicSnapshots, ctx: ImportContext): N {
  if (!ctx.useClasses) return n;
  const ids = un(settingsOf(el)["classes"]);
  const globals = (Array.isArray(ids) ? ids : []).filter(
    (id): id is string => typeof id === "string" && snap.classes.has(id),
  );
  if (globals.length === 0) return n;
  const made = globals.map((id) =>
    ctx.importedClass(id, () => classLook(id, snap, ctx), snap.classes.get(id)?.label),
  );
  if (made.some((l) => l === undefined)) return n;
  // A class whose look is only visibility or grid placement carries nothing as an EmVB class.
  const layers = made.filter((c) =>
    Object.values((c as ImportedClass).layers).some((layer) => !isEmptyStyle(layer)),
  );
  if (layers.length === 0) return n;
  const combined = combineLayers(layers.map((l) => (l as ImportedClass).layers));
  if (!combined) return n;
  const states = n["states"] as Record<string, Style> | undefined;
  const want: Layers = {
    desktop: (n["style"] as Style | undefined) ?? {},
    laptop: (n["devices"] as Record<string, Style> | undefined)?.["laptop"] ?? {},
    tablet: (n["devices"] as Record<string, Style> | undefined)?.["tablet"] ?? {},
    mobile: (n["devices"] as Record<string, Style> | undefined)?.["mobile"] ?? {},
    hover: states?.["hover"] ?? {},
    focus: states?.["focus"] ?? {},
    active: states?.["active"] ?? {},
  };
  const inline = inlineOver(want, combined);
  if (!inline) return n;
  delete n["style"];
  delete n["devices"];
  delete n["states"];
  if (!isEmptyStyle(inline.desktop)) n["style"] = inline.desktop;
  const devices: Record<string, Style> = {};
  if (!isEmptyStyle(inline.laptop)) devices["laptop"] = inline.laptop;
  if (!isEmptyStyle(inline.tablet)) devices["tablet"] = inline.tablet;
  if (!isEmptyStyle(inline.mobile)) devices["mobile"] = inline.mobile;
  if (Object.keys(devices).length > 0) n["devices"] = devices;
  const stateStyles: Record<string, Style> = {};
  for (const s of STATE_NAMES) if (!isEmptyStyle(inline[s])) stateStyles[s] = inline[s];
  if (Object.keys(stateStyles).length > 0) n["states"] = stateStyles;
  n["classes"] = layers.map((l) => (l as ImportedClass).id);
  return n;
}

/** One Elementor global class's own look, as EmVB layers. */
function classLook(id: string, snap: AtomicSnapshots, ctx: ImportContext): Layers {
  const def = snap.classes.get(id) as ClassDef;
  const look = atomicStyle("", {}, snap, ctx, id, true, [def]);
  return {
    desktop: look.style,
    laptop: look.devices.laptop ?? {},
    tablet: look.devices.tablet ?? {},
    mobile: look.devices.mobile ?? {},
    hover: look.states.hover ?? {},
    focus: look.states.focus ?? {},
    active: look.states.active ?? {},
  };
}

/**
 * W-950: emphasised and bold words take what the site's CSS gives them inside the element's
 * classes (the gold, upright word of a hero title).
 */
function styleWords(
  marks: TextMark[],
  el: Settings,
  snap: AtomicSnapshots,
  ctx: ImportContext,
): TextMark[] {
  if (marks.length === 0 || ctx.wordRules.size === 0) return marks;
  const ids = un(settingsOf(el)["classes"]);
  const names = (Array.isArray(ids) ? ids : []).flatMap((id) =>
    typeof id === "string" ? [id, snap.classes.get(id)?.label ?? ""] : [],
  );
  const ruleFor = (tag: "em" | "strong") =>
    names.map((name) => ctx.wordRules.get(`${name} ${tag}`)).findLast(Boolean);
  const em = ruleFor("em");
  const strong = ruleFor("strong");
  if (!em && !strong) return marks;
  return marks.flatMap((mark) => {
    const next: TextMark = { ...mark };
    for (const [rule, on] of [
      [em, mark.italic],
      [strong, mark.bold],
    ] as const) {
      if (!rule || !on) continue;
      if (rule.color && next.color === undefined) next.color = rule.color;
      if (rule.italic === false) delete next.italic;
      if (rule.italic === true) next.italic = true;
      if (rule.bold === false) delete next.bold;
      if (rule.bold === true) next.bold = true;
    }
    return next.bold || next.italic || next.color || next.href ? [next] : [];
  });
}

/** Base styles Elementor gives each atomic element before any class. */
const BASE: Record<string, Settings> = {
  "e-flexbox": {
    display: "flex",
    "flex-direction": "row",
    padding: { $$type: "size", value: { size: 10, unit: "px" } },
  },
  "e-div-block": {
    display: "block",
    padding: { $$type: "size", value: { size: 10, unit: "px" } },
    "min-width": { $$type: "size", value: { size: 30, unit: "px" } },
  },
  "e-button": {
    background: { $$type: "background", value: { color: { $$type: "color", value: "#375EFB" } } },
    color: { $$type: "color", value: "#ffffff" },
    padding: {
      $$type: "dimensions",
      value: {
        "block-start": { $$type: "size", value: { size: 12, unit: "px" } },
        "inline-end": { $$type: "size", value: { size: 24, unit: "px" } },
        "block-end": { $$type: "size", value: { size: 12, unit: "px" } },
        "inline-start": { $$type: "size", value: { size: 24, unit: "px" } },
      },
    },
    "border-radius": { $$type: "size", value: { size: 2, unit: "px" } },
    "border-style": { $$type: "string", value: "none" },
    "text-align": { $$type: "string", value: "center" },
  },
  "e-svg": {
    width: { $$type: "size", value: { size: 65, unit: "px" } },
    height: { $$type: "size", value: { size: 65, unit: "px" } },
  },
};

/** The classes an atomic element uses, in the order their styles apply (last wins). */
function classesOf(el: Settings, snap: AtomicSnapshots): ClassDef[] {
  const settings = isRecord(el["settings"]) ? el["settings"] : {};
  const ids = un(settings["classes"]);
  const local = isRecord(el["styles"]) ? el["styles"] : {};
  const list = Array.isArray(ids) ? ids.filter((id): id is string => typeof id === "string") : [];
  const globals = list
    .filter((id) => snap.classes.has(id))
    // Elementor: a class higher in the Class Manager order wins, so it is applied last.
    .toSorted((a, b) => (snap.rank.get(b) ?? 0) - (snap.rank.get(a) ?? 0))
    .map((id) => snap.classes.get(id) as ClassDef);
  const locals = list.filter((id) => isRecord(local[id])).map((id) => local[id] as ClassDef);
  return [...globals, ...locals];
}

/** Every class and base style of an element, folded into EmVB style, devices and states. */
function atomicStyle(
  type: string,
  el: Settings,
  snap: AtomicSnapshots,
  ctx: ImportContext,
  name: string,
  /** Read again for one value: don't repeat the notes. */
  quiet = false,
  /** W-958: only these classes, without Elementor's base styles (a class's own look). */
  only?: readonly ClassDef[],
): AtomicStyle {
  const layers: Record<"wide" | "desktop" | "laptop" | "tablet" | "mobile", Style> = {
    wide: {},
    desktop: {},
    laptop: {},
    tablet: {},
    mobile: {},
  };
  const phoneFromFluid: Style = {};
  const narrowFromWidth: Style = {};
  const states: AtomicStyle["states"] = {};
  const display: AtomicStyle["display"] = {};
  const columns: AtomicStyle["columns"] = {};
  const tracks: AtomicStyle["tracks"] = {};
  let fullRow = false;
  const unsupported = new Set<string>();
  const variants: ClassVariant[] = [];
  if (BASE[type] && !only)
    variants.push({ meta: { breakpoint: "desktop", state: null }, props: BASE[type] });
  for (const def of only ?? classesOf(el, snap)) {
    // Untrusted export: a variant may be null or not an object (W1166-4).
    const own = Array.isArray(def.variants)
      ? def.variants.filter((v): v is ClassVariant => isRecord(v))
      : [];
    // Within a class, wider breakpoints first so narrower ones override them.
    variants.push(
      ...own.toSorted(
        (a, b) =>
          BREAKPOINT_ORDER.indexOf(a.meta?.breakpoint ?? "desktop") -
          BREAKPOINT_ORDER.indexOf(b.meta?.breakpoint ?? "desktop"),
      ),
    );
  }
  let folded = false;
  for (const variant of variants) {
    const breakpoint = variant.meta?.breakpoint ?? "desktop";
    const state = variant.meta?.state ?? null;
    const device = DEVICE_OF[breakpoint];
    if (!device) {
      unsupported.add(`${breakpoint} breakpoint`);
      continue;
    }
    if (breakpoint !== device && breakpoint !== "widescreen") folded = true;
    const converted = convert(isRecord(variant.props) ? variant.props : {}, snap, ctx);
    if (variant.custom_css) {
      const raw = isRecord(variant.custom_css) ? variant.custom_css["raw"] : undefined;
      const css = decodeRawCss(raw);
      if (css === undefined) unsupported.add("custom CSS");
      else {
        const extra = declarations(css);
        Object.assign(converted.style, extra.style);
        for (const prop of extra.unmapped) unsupported.add(prop);
      }
    }
    for (const u of converted.unsupported) unsupported.add(u);
    if (state) {
      const key = state === "focus-visible" ? "focus" : state;
      if ((key === "hover" || key === "focus" || key === "active") && device === "desktop") {
        states[key] = { ...states[key], ...converted.style };
      } else unsupported.add(`${state} state`);
      continue;
    }
    // A fluid value set for phones uses its small bound there (narrow phones get it in Elementor).
    Object.assign(layers[device], converted.style, device === "mobile" ? converted.phone : {});
    if (device === "desktop") Object.assign(phoneFromFluid, converted.phone);
    if (converted.narrow && device === "desktop") {
      Object.assign(narrowFromWidth, converted.narrow);
    }
    if (converted.display) display[device] = converted.display;
    if (converted.fullRow) fullRow = true;
    if (converted.columns && device === "laptop") {
      // EmVB's grid columns have no laptop value: laptops keep the desktop columns.
      unsupported.add("grid columns for laptops (laptops use the desktop columns)");
    } else if (converted.columns && device === "wide") {
      unsupported.add("grid columns for wide screens (wide screens use the desktop columns)");
    } else if (converted.columns && device !== "laptop" && device !== "wide") {
      columns[device] = converted.columns;
      if (converted.tracks) tracks[device] = converted.tracks;
      else delete tracks[device];
    }
  }
  if (folded && !quiet)
    ctx.note(
      "approximated",
      "Breakpoints",
      "Extra breakpoints were folded into Tablet and Mobile.",
    );
  if (Object.keys(phoneFromFluid).length > 0 && !quiet) {
    ctx.note(
      "approximated",
      "Fluid sizes",
      "Fluid sizes use their large value on desktop and their small value on phones.",
    );
  }
  for (const what of quiet ? [] : unsupported) {
    ctx.note("approximated", name, `Left out a style EmVB has no setting for: ${what}.`);
  }
  for (const layer of [layers.wide, layers.desktop, layers.laptop, layers.tablet, layers.mobile])
    finishBorders(layer);
  // W-959: Wide screen values build on Desktop's and sit in the style's `wide` record.
  const wideScreen = changedKeys(layers.desktop, layers.wide);
  const mobile = { ...narrowFromWidth, ...phoneFromFluid, ...layers.mobile };
  const laptop = changedKeys(layers.desktop, layers.laptop);
  const wide = { ...layers.desktop, ...laptop };
  const tablet = changedKeys(wide, { ...narrowFromWidth, ...layers.tablet });
  const devices: AtomicStyle["devices"] = {};
  if (!isEmptyStyle(laptop)) devices.laptop = laptop;
  if (!isEmptyStyle(tablet)) devices.tablet = tablet;
  const mobileChanged = changedKeys({ ...wide, ...layers.tablet }, mobile);
  if (!isEmptyStyle(mobileChanged)) devices.mobile = mobileChanged;
  const statesOut: AtomicStyle["states"] = {};
  for (const [k, v] of Object.entries(states))
    if (!isEmptyStyle(v)) statesOut[k as keyof AtomicStyle["states"]] = v;
  // A narrower device with only a count must not inherit a wider device's custom tracks.
  let wider = tracks.desktop;
  for (const device of ["tablet", "mobile"] as const) {
    const count = columns[device];
    if (count && !tracks[device] && wider)
      tracks[device] = Array.from({ length: count }, () => "1fr");
    wider = tracks[device] ?? wider;
  }
  const style = isEmptyStyle(wideScreen) ? layers.desktop : { ...layers.desktop, wide: wideScreen };
  return { style, devices, states: statesOut, display, columns, tracks, fullRow };
}

// ---------------------------------------------------------------------------------------------
// Elements

const settingsOf = (el: Settings): Settings => (isRecord(el["settings"]) ? el["settings"] : {});
const text = (v: unknown) =>
  cleanText(
    decodeEntities((str(un(v)) ?? "").replace(/<br\s*\/?>/gi, "\n").replace(/<[^>]*>/g, "")),
    true,
  );

/** An atomic link: a URL, or a page or dynamic link that can't be resolved here (noted). */
function linkOf(v: unknown, ctx: ImportContext, name: string): { href?: string; newTab?: boolean } {
  const raw = un(v);
  if (!isRecord(raw)) return {};
  const destination = raw["destination"];
  const kind = typeOf(destination);
  const newTab = un(raw["isTargetBlank"]) === true;
  if (kind === "url" || typeof destination === "string") {
    const safe = ctx.href(str(un(destination)) ?? "");
    return safe ? { href: safe, ...(newTab ? { newTab: true } : {}) } : {};
  }
  if (kind === "query") {
    // W-958: a link to a WordPress page by its id; the import dialog asks where it goes.
    const target = un(destination);
    const id = isRecord(target) ? un(target["id"]) : undefined;
    if (typeof id === "number" && Number.isInteger(id) && id > 0) {
      const safe = ctx.pageLink(id);
      if (safe) return { href: safe, ...(newTab ? { newTab: true } : {}) };
      ctx.note(
        "skipped",
        "Links",
        "Links to WordPress pages were left out; choose where each page goes under Page links in the import dialog.",
      );
      return {};
    }
  }
  if (kind)
    ctx.note(
      "approximated",
      name,
      "Links to WordPress pages or dynamic values were left out; set them in the editor.",
    );
  return {};
}

/** An Elementor 4 `svg-src` that names only a WordPress media id (W-951). */
function mediaId(v: unknown): number | undefined {
  const source = un(v);
  const id = isRecord(source) ? un(source["id"]) : undefined;
  return typeof id === "number" && Number.isInteger(id) && id > 0 ? id : undefined;
}

/**
 * An Elementor 4 SVG as an Icon (W-951): sized from its width in px (the svg fills the box), named
 * by its link when it has one, decorative otherwise. Without markup the icon is an empty slot.
 */
function svgIcon(
  styled: (n: N) => N,
  ctx: ImportContext,
  iconId: string,
  markup: string | undefined,
  linkProps: { href?: string; newTab?: boolean },
  title: string,
): N {
  const n = styled(
    node(ctx, "icon", {
      iconId,
      ...(markup ? { iconSvg: markup } : {}),
      ...(linkProps.href ? { ...linkProps, title } : { decorative: true }),
    }),
  );
  const width = (n["style"] as Style | undefined)?.width;
  if (isRecord(width) && width["unit"] === "px" && typeof width["value"] === "number") {
    const px = Math.round(width["value"]);
    if (px > 0 && px <= 512) (n["props"] as Record<string, unknown>)["size"] = px;
  }
  return n;
}

function imageUrl(v: unknown): string | undefined {
  const image = un(v);
  const src = isRecord(image) && "src" in image ? un(image["src"]) : image;
  const url = isRecord(src) ? str(un(src["url"])) : undefined;
  return url ? sanitizeMediaUrl(url) : undefined;
}

const LABEL_FOR = (el: Settings) => str(un(settingsOf(el)["input-id"]));

function applyStyle(n: N, s: AtomicStyle): N {
  if (!isEmptyStyle(s.style)) n["style"] = { ...(n["style"] as Style | undefined), ...s.style };
  if (s.devices.laptop || s.devices.tablet || s.devices.mobile) n["devices"] = s.devices;
  if (Object.keys(s.states).length > 0) n["states"] = s.states;
  // W-956: a laptop shows what desktop shows unless a laptop variant says otherwise.
  const shown = { ...s.display, laptop: s.display.laptop ?? s.display.desktop };
  const hidden = (["desktop", "laptop", "tablet", "mobile"] as const).filter(
    (d) => shown[d] === "none",
  );
  if (hidden.length > 0) n["hiddenOn"] = hidden;
  // W-959: a widescreen display that hides or shows unlike Desktop.
  if (s.display.wide !== undefined && (s.display.wide === "none") !== hidden.includes("desktop")) {
    const style = { ...(n["style"] as Style | undefined) };
    style["wide"] = { ...(style["wide"] as Style | undefined), hidden: s.display.wide === "none" };
    n["style"] = style;
  }
  return n;
}

const CONTAINER_TAGS = new Set([
  "section",
  "header",
  "footer",
  "main",
  "article",
  "aside",
  "nav",
  "div",
]);

/** Maps Elementor 4 elements; returns undefined for types it doesn't know. */
export function atomicElement(
  el: Settings,
  ctx: ImportContext,
  snap: AtomicSnapshots,
  env: Env,
): N[] | undefined {
  const nodes = elementNodes(el, ctx, snap, env);
  const [first] = nodes ?? [];
  const grid = env.grid;
  if (first && grid && nodes?.length === 1) {
    const type = str(el["widgetType"]) ?? str(el["elType"]) ?? "";
    if (atomicStyle(type, el, snap, ctx, labelOf(type), true).fullRow) {
      // `grid-column: 1 / -1` spans the parent's columns on each device.
      first["style"] = { ...(first["style"] as Style | undefined), gridColumnSpan: grid.desktop };
      const devices = { ...(first["devices"] as Record<string, Style> | undefined) };
      if (grid.tablet && grid.tablet !== grid.desktop)
        devices["tablet"] = { ...devices["tablet"], gridColumnSpan: grid.tablet };
      if (grid.mobile && grid.mobile !== (grid.tablet ?? grid.desktop))
        devices["mobile"] = { ...devices["mobile"], gridColumnSpan: grid.mobile };
      if (Object.keys(devices).length > 0) first["devices"] = devices;
    }
  }
  return nodes;
}

function elementNodes(
  el: Settings,
  ctx: ImportContext,
  snap: AtomicSnapshots,
  env: Env,
): N[] | undefined {
  const { walk, form } = env;
  const type = str(el["widgetType"]) ?? str(el["elType"]) ?? "";
  const s = settingsOf(el);
  const name = labelOf(type);
  const styled = (n: N) =>
    useClasses(applyStyle(n, atomicStyle(type, el, snap, ctx, name)), el, snap, ctx);
  const kids = (next: Partial<Env> = {}) => {
    const { grid: _grid, ...rest } = env;
    return walk(el["elements"], { ...rest, depth: env.depth + 1, ...next });
  };
  const editorLabel = isRecord(el["editor_settings"])
    ? str(el["editor_settings"]["title"])?.trim().slice(0, 80)
    : undefined;
  const label = (n: N) => {
    if (editorLabel) n["editorLabel"] = editorLabel;
    const id = str(un(s["_cssid"]));
    if (id && /^[A-Za-z][A-Za-z0-9_-]{0,63}$/.test(id) && !ctx.htmlIds.has(id)) {
      ctx.htmlIds.add(id);
      n["htmlId"] = id;
    }
    return n;
  };

  switch (type) {
    case "e-flexbox":
    case "e-div-block":
    case "e-form-success-message":
    case "e-form-error-message": {
      if (type === "e-form-success-message" || type === "e-form-error-message") {
        ctx.note(
          "approximated",
          "Form",
          "Form success and error messages come from the forms plugin; Elementor's were left out.",
        );
        return [];
      }
      const st = atomicStyle(type, el, snap, ctx, name);
      const d = st.display.desktop ?? (type === "e-flexbox" ? "flex" : "block");
      const tag = str(un(s["tag"]));
      const linkProps = linkOf(s["link"], ctx, name);
      let n: N;
      if (d === "grid") {
        const tablet = st.columns.tablet;
        const mobile = st.columns.mobile;
        n = node(
          ctx,
          "grid",
          {
            columns: st.columns.desktop ?? 1,
            ...(tablet ? { columnsTablet: tablet } : {}),
            ...(mobile ? { columnsMobile: mobile } : {}),
            ...(st.tracks.desktop ? { columnTracks: st.tracks.desktop } : {}),
            ...(st.tracks.tablet ? { columnTracksTablet: st.tracks.tablet } : {}),
            ...(st.tracks.mobile ? { columnTracksMobile: st.tracks.mobile } : {}),
            ...linkProps,
          },
          {
            children: kids({
              parentRow: true,
              grid: {
                desktop: st.columns.desktop ?? 1,
                ...(tablet ? { tablet } : {}),
                ...(mobile ? { mobile } : {}),
              },
            }),
          },
        );
      } else if (
        d === "flex" ||
        d === "inline-flex" ||
        (tag && CONTAINER_TAGS.has(tag) && tag !== "div")
      ) {
        const row =
          d.includes("flex") && (st.style["flexDirection"] ?? "row").toString().startsWith("row");
        n = node(
          ctx,
          "container",
          { ...(tag && CONTAINER_TAGS.has(tag) ? { tag } : {}), ...linkProps },
          {
            style: { flexDirection: d.includes("flex") ? "row" : "column" },
            children: kids({ parentRow: row }),
          },
        );
        // Block on desktop, flex elsewhere is rare; a block box is shown as a column.
      } else {
        n = node(ctx, "div-block", linkProps, { children: kids({ parentRow: false }) });
      }
      applyStyle(n, st);
      // A container that turns into a block on a device stacks its children there.
      for (const device of ["tablet", "mobile"] as const) {
        const dd = st.display[device];
        if (n.type === "container" && dd === "block") {
          const devices = { ...(n["devices"] as Record<string, Style> | undefined) };
          devices[device] = { ...devices[device], flexDirection: "column" };
          n["devices"] = devices;
        }
      }
      return [label(useClasses(n, el, snap, ctx))];
    }
    case "e-heading": {
      const tag = str(un(s["tag"])) ?? "h2";
      const level = /^h([1-6])$/.exec(tag)?.[1];
      const t = text(s["title"]).replace(/\n+/g, " ");
      if (!t) return [];
      const linkProps = linkOf(s["link"], ctx, name);
      // W-950: bold, italic, coloured and linked words stay formatted (the gold word in a title).
      const found = styleWords(
        inlineMarks(str(un(s["title"])) ?? "", (url) => ctx.href(url), t),
        el,
        snap,
        ctx,
      );
      const marks = linkProps.href ? found.filter((m) => m.bold || m.italic || m.color) : found;
      const withMarks = marks.length > 0 ? { marks } : {};
      if (level)
        return splitLong(t).map((part) =>
          label(
            styled(
              node(ctx, "heading", {
                text: part,
                level: Number(level),
                ...linkProps,
                ...withMarks,
              }),
            ),
          ),
        );
      return splitLong(t).map((part) =>
        label(
          styled(node(ctx, "text", { text: part, tag: tag === "div" ? "div" : "p", ...withMarks })),
        ),
      );
    }
    case "e-paragraph": {
      const t = text(s["paragraph"]);
      if (!t) return [];
      const linkProps = linkOf(s["link"], ctx, name);
      if (linkProps.href)
        return [label(styled(node(ctx, "link", { text: t.slice(0, 2000), ...linkProps })))];
      const tag = str(un(s["tag"]));
      const marks = styleWords(
        inlineMarks(str(un(s["paragraph"])) ?? "", (url) => ctx.href(url), t),
        el,
        snap,
        ctx,
      );
      return splitLong(t).map((part) =>
        label(
          styled(
            node(ctx, "text", {
              text: part,
              ...(tag === "div" ? { tag: "div" } : {}),
              ...(marks.length > 0 ? { marks } : {}),
            }),
          ),
        ),
      );
    }
    case "e-button": {
      const t = text(s["text"]).replace(/\n+/g, " ") || "Button";
      return [
        label(
          styled(node(ctx, "button", { text: t.slice(0, 2000), ...linkOf(s["link"], ctx, name) })),
        ),
      ];
    }
    case "e-image": {
      const url = imageUrl(s["image"]);
      if (!url) {
        ctx.note("skipped", name, "An image without an address in the export was left out.");
        return [];
      }
      ctx.externalImage(url);
      const alt = text(s["alt"]) || "";
      if (!alt)
        ctx.note(
          "approximated",
          name,
          "Images without alt text got one from their file name; check it.",
        );
      return [
        label(
          styled(
            node(ctx, "image", {
              src: url,
              alt: alt || altFromUrl(url),
              ...linkOf(s["link"], ctx, name),
            }),
          ),
        ),
      ];
    }
    case "e-svg": {
      const url = imageUrl(s["svg"]);
      const linkProps = linkOf(s["link"], ctx, name);
      // W-951: with the file's markup the SVG is inline, so CSS colour reaches currentColor.
      const markup = url ? ctx.svgMarkup(url) : undefined;
      if (url && markup)
        return [label(svgIcon(styled, ctx, svgFileId(url), markup, linkProps, altFromUrl(url)))];
      if (!url) {
        // Elementor exports name an uploaded SVG by its WordPress media id only.
        const media = mediaId(s["svg"]);
        if (media === undefined) return [];
        ctx.note(
          "skipped",
          name,
          "SVG files aren't in Elementor exports, so these are empty Icon elements at their size; pick each file again in the editor (Icon → My uploads).",
        );
        return [label(svgIcon(styled, ctx, `wp-media:${media}`, undefined, linkProps, "Icon"))];
      }
      ctx.externalImage(url);
      ctx.note(
        "approximated",
        name,
        "SVG files that couldn't be read are shown as images, so colours can't change them; add the .svg files in the import dialog to make them recolourable icons.",
      );
      return [
        label(
          styled(
            node(ctx, "image", {
              src: url,
              alt: linkProps.href ? altFromUrl(url) : "",
              ...(linkProps.href ? linkProps : { decorative: true }),
            }),
          ),
        ),
      ];
    }
    case "e-divider":
      return [label(styled(node(ctx, "divider", {})))];
    case "e-youtube": {
      const url = embedVideoUrl(str(un(s["source"])) ?? "") ?? str(un(s["source"]));
      const safe = url ? sanitizeHref(url) : undefined;
      return safe ? [label(styled(node(ctx, "video", { url: safe, title: "Video" })))] : [];
    }
    case "e-accordion": {
      const items = (Array.isArray(el["elements"]) ? el["elements"] : []).filter(isRecord);
      const first = str(un(s["default_state"])) === "first_expanded";
      const children = items.map((item, i) => {
        const parts = (Array.isArray(item["elements"]) ? item["elements"] : []).filter(isRecord);
        const header = parts.find((p) => p["elType"] === "e-accordion-item-header");
        const content = parts.find((p) => p["elType"] === "e-accordion-item-content");
        const summary = (collectText(header) || "Item").slice(0, 200);
        return node(
          ctx,
          "accordion-item",
          { summary, ...(first && i === 0 ? { open: true } : {}) },
          {
            children: content
              ? walk(content["elements"], { ...env, parentRow: false, depth: env.depth + 2 })
              : [],
          },
        );
      });
      return children.length > 0 ? [label(styled(node(ctx, "accordion", {}, { children })))] : [];
    }
    case "e-tabs": {
      const panels: N[] = [];
      const menu = findAll(el, "e-tab");
      const contents = findAll(el, "e-tab-content");
      menu.slice(0, 12).forEach((tab, i) => {
        const content = contents[i];
        panels.push(
          node(
            ctx,
            "tab-panel",
            { label: (collectText(tab) || `Tab ${i + 1}`).slice(0, 2000) },
            {
              children: content
                ? walk(content["elements"], { ...env, parentRow: false, depth: env.depth + 2 })
                : [],
            },
          ),
        );
      });
      return panels.length > 0 ? [label(styled(node(ctx, "tabs", {}, { children: panels })))] : [];
    }
    case "e-form": {
      const labels = new Map<string, string>();
      const byField = new Map<Settings, string>();
      for (const l of findAll(el, "e-form-label")) {
        const id = LABEL_FOR(l);
        if (id) labels.set(id, text(settingsOf(l)["text"]).replace(/\n+/g, " ").slice(0, 200));
      }
      // A label without `input-id` names the field beside it in the same box.
      pairSiblingLabels(el, byField);
      ctx.note(
        "approximated",
        "Form",
        "Connect each imported form to a form in the forms plugin; Elementor's submit actions weren't imported.",
      );
      const n = node(
        ctx,
        "form",
        { formId: "" },
        {
          children: kids({ form: { labels, byField }, parentRow: false }),
        },
      );
      return [label(styled(n))];
    }
    case "e-form-label":
      return form
        ? []
        : [label(styled(node(ctx, "text", { text: text(settingsOf(el)["text"]) || "Label" })))];
    case "e-form-input":
    case "e-form-textarea":
    case "e-form-select":
    case "e-form-checkbox": {
      if (!form) {
        ctx.note("skipped", name, "A form field outside a form was left out.");
        return [];
      }
      const id = str(un(s["_cssid"]));
      let field = str(un(s["name"])) ?? id ?? "";
      field = field.replace(/[^A-Za-z0-9_-]/g, "_");
      if (!FIELD_NAME_PATTERN.test(field) || field.length > 80) field = `field_${ctx.nodes + 1}`;
      const fieldLabel =
        (id ? form.labels.get(id) : undefined) ??
        form.byField?.get(el) ??
        (text(s["label"]) || (type === "e-form-checkbox" ? text(s["value"]) : ""));
      const placeholder = text(s["placeholder"]).slice(0, 200);
      const kind =
        type === "e-form-textarea"
          ? "textarea"
          : type === "e-form-select"
            ? "select"
            : type === "e-form-checkbox"
              ? "checkbox"
              : "text-input";
      if (kind === "select")
        ctx.note(
          "approximated",
          "Form",
          "Select options come from the forms plugin form; Elementor's options weren't imported.",
        );
      return [
        node(ctx, kind, {
          field,
          ...(fieldLabel ? { label: fieldLabel.slice(0, 200) } : {}),
          ...(placeholder && kind !== "checkbox" ? { placeholder } : {}),
        }),
      ];
    }
    case "e-form-submit-button": {
      if (!form) return [];
      const t = text(s["text"]).replace(/\n+/g, " ").slice(0, 80);
      return [label(styled(node(ctx, "submit", t ? { label: t } : {})))];
    }
    default:
      return undefined;
  }
}

const FIELD_TYPES = new Set([
  "e-form-input",
  "e-form-textarea",
  "e-form-select",
  "e-form-checkbox",
]);

function pairSiblingLabels(el: Settings, into: Map<Settings, string>, depth = 0): void {
  if (depth > 12) return;
  const kids = (Array.isArray(el["elements"]) ? el["elements"] : []).filter(isRecord);
  kids.forEach((child, i) => {
    if (child["widgetType"] === "e-form-label" && !LABEL_FOR(child)) {
      const isField = (n: Settings | undefined) =>
        n !== undefined && FIELD_TYPES.has(str(n["widgetType"]) ?? "");
      const target =
        isField(kids[i - 1]) && !into.has(kids[i - 1] as Settings)
          ? kids[i - 1]
          : isField(kids[i + 1])
            ? kids[i + 1]
            : undefined;
      if (target)
        into.set(target, text(settingsOf(child)["text"]).replace(/\n+/g, " ").slice(0, 200));
    }
    pairSiblingLabels(child, into, depth + 1);
  });
}

function findAll(el: Settings, type: string, out: Settings[] = [], depth = 0): Settings[] {
  if (depth > 12) return out;
  for (const child of Array.isArray(el["elements"]) ? el["elements"] : []) {
    if (!isRecord(child)) continue;
    if (child["elType"] === type || child["widgetType"] === type) out.push(child);
    else findAll(child, type, out, depth + 1);
  }
  return out;
}

/** The text of an element subtree (accordion and tab titles). */
function collectText(el: Settings | undefined): string {
  if (!el) return "";
  const parts: string[] = [];
  const visit = (n: Settings, depth: number) => {
    if (depth > 8) return;
    const s = settingsOf(n);
    for (const key of ["title", "paragraph", "text"])
      if (s[key] !== undefined) parts.push(text(s[key]));
    for (const child of Array.isArray(n["elements"]) ? n["elements"] : [])
      if (isRecord(child)) visit(child, depth + 1);
  };
  visit(el, 0);
  return cleanText(parts.join(" ").replace(/[▸▾►▼]\s*/g, ""));
}

function labelOf(type: string): string {
  return (
    type
      .replace(/^e-/, "")
      .split("-")
      .filter(Boolean)
      .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
      .join(" ") || "Element"
  );
}
