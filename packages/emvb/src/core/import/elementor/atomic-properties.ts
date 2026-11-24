/** Converts the CSS properties of an Elementor atomic style variant. */
import {
  ALIGN_ITEMS,
  BORDER_STYLES,
  FLEX_DIRECTIONS,
  FLEX_WRAPS,
  JUSTIFY_CONTENT,
  LENGTH_UNITS,
  OBJECT_FITS,
  OVERFLOWS,
  POSITIONS,
  TEXT_ALIGNS,
  TEXT_DECORATIONS,
  TEXT_TRANSFORMS,
} from "../../css-keywords.ts";
import { sanitizeMediaUrl } from "../../sanitize/media-url.ts";
import type { ImportContext } from "./context.ts";
import { declarations } from "./css.ts";
import { type AtomicSnapshots, typeOf, un } from "./snapshots.ts";
import type { Style } from "./style.ts";
import { color, fontWeight, isRecord, type Settings, str } from "./values.ts";

const UNITS = new Set<string>(LENGTH_UNITS);
type Len = { value: number; unit: string };

/**
 * A size. Fluid Elementor values `max(A, min(B, …))` become B (the large-screen value) with A
 * offered for phones; a bare number with the custom unit is returned as a number.
 */
function size(
  v: unknown,
  opts: { negative?: boolean } = {},
): { len?: Len | "auto"; small?: Len; number?: number; fluid?: boolean } {
  const raw = un(v);
  if (!isRecord(raw)) return {};
  const unit = str(raw["unit"]) ?? "px";
  const amount = raw["size"];
  if (unit === "auto") return { len: "auto" };
  if (unit === "custom") {
    const text = str(amount)?.trim() ?? "";
    if (/^-?\d+(?:\.\d+)?$/.test(text)) return { number: Number(text) };
    const plainLen = cssLen(text, opts.negative);
    if (plainLen) return { len: plainLen };
    const fluid =
      /^max\(\s*([^,]+?)\s*,\s*min\(\s*([^,]+?)\s*,/.exec(text) ??
      /^clamp\(\s*([^,]+?)\s*,[^,]+,\s*([^)]+?)\s*\)$/.exec(text);
    if (fluid) {
      const small = cssLen(fluid[1] ?? "", opts.negative);
      const large = cssLen(fluid[2] ?? "", opts.negative);
      if (large) return { len: large, ...(small ? { small } : {}), fluid: true };
    }
    return { fluid: true };
  }
  const n =
    typeof amount === "number"
      ? amount
      : /^-?\d+(?:\.\d+)?$/.test(str(amount) ?? "")
        ? Number(amount)
        : undefined;
  if (n === undefined || !UNITS.has(unit) || Math.abs(n) > 10_000 || (!opts.negative && n < 0))
    return {};
  return { len: { value: n, unit } };
}

function cssLen(text: string, negative = false): Len | undefined {
  const m = /^(-?\d+(?:\.\d+)?)(px|rem|em|%|vw|vh|ch)$/.exec(text.trim());
  if (!m) return undefined;
  const value = Number(m[1]);
  if ((!negative && value < 0) || Math.abs(value) > 10_000) return undefined;
  return { value, unit: m[2] ?? "px" };
}

const SIDES: Record<string, string> = {
  "block-start": "Top",
  "inline-end": "Right",
  "block-end": "Bottom",
  "inline-start": "Left",
};
const CORNERS: Record<string, string> = {
  "start-start": "borderTopLeftRadius",
  "start-end": "borderTopRightRadius",
  "end-end": "borderBottomRightRadius",
  "end-start": "borderBottomLeftRadius",
};
const pick = (list: readonly string[], v: unknown) => {
  const s = str(un(v));
  return s && list.includes(s) ? s : undefined;
};

/** What one variant's props become: base style, phone-only values from fluid sizes, and notes. */
type Converted = {
  style: Style;
  phone: Style;
  /** Applies on tablet and phone (a capped wrapper's side gutters). */
  narrow?: Style;
  display?: string;
  columns?: number;
  tracks?: string[];
  /** `grid-column: 1 / -1`: spans every column of the parent grid. */
  fullRow?: boolean;
  unsupported: string[];
};

function colorOf(v: unknown, snap: AtomicSnapshots): string | undefined {
  if (typeOf(v) === "global-color-variable") {
    const variable = snap.variables.get(str(un(v)) ?? "");
    return color(isRecord(variable?.value) ? un(variable.value) : variable?.value);
  }
  return color(un(v));
}

/** Top-level tokens of a track list (commas and spaces inside parentheses stay put). */
function topLevel(text: string, separator: RegExp): string[] {
  const out: string[] = [];
  let depth = 0;
  let current = "";
  for (const ch of text) {
    if (ch === "(") depth++;
    if (ch === ")") depth = Math.max(0, depth - 1);
    if (depth === 0 && separator.test(ch)) {
      if (current.trim()) out.push(current.trim());
      current = "";
    } else current += ch;
  }
  if (current.trim()) out.push(current.trim());
  return out;
}

const EMVB_TRACK =
  /^(?:1fr|2fr|3fr|auto|min-content|max-content|0|\d+(?:\.\d+)?(?:px|rem|em|%|vw|vh|ch))$/;

/** One CSS track → an EmVB track (`minmax` takes its larger side, fractions round to 1–3fr). */
function emvbTrack(track: string): string | undefined {
  const minmax = /^minmax\(\s*([^,]+?)\s*,\s*(.+?)\s*\)$/.exec(track);
  const value = minmax ? (minmax[2] ?? "") : track;
  const fr = /^(\d*\.?\d+)fr$/.exec(value);
  if (fr) return `${Math.min(3, Math.max(1, Math.round(Number(fr[1]))))}fr`;
  return EMVB_TRACK.test(value) ? value : undefined;
}

/** `grid-template-columns` → a column count and, when the columns differ, EmVB tracks. */
function gridTracks(template: string): { count: number; tracks?: string[] } | undefined {
  const tracks: string[] = [];
  for (const token of topLevel(template.trim(), /\s/)) {
    const repeat = /^repeat\(\s*(\d{1,2})\s*,\s*(.+)\)$/.exec(token);
    const times = repeat ? Number(repeat[1]) : 1;
    const inner = repeat ? topLevel(repeat[2] ?? "", /\s/) : [token];
    for (let i = 0; i < times && tracks.length <= 12; i++) {
      for (const one of inner) {
        const mapped = emvbTrack(one);
        if (!mapped) return undefined;
        tracks.push(mapped);
      }
    }
  }
  if (tracks.length === 0 || tracks.length > 12) return undefined;
  const equal =
    tracks.every((t) => t === tracks[0]) && (tracks[0] === "1fr" || tracks.length === 1);
  return equal ? { count: tracks.length } : { count: tracks.length, tracks };
}

/** W-955: style keys that keep a fluid size exactly, as EmVB's `{ fluid: { min, max } }`. */
const FLUID_KEYS = new Set([
  "fontSize",
  "gap",
  "width",
  "minWidth",
  "maxWidth",
  "height",
  "minHeight",
  "maxHeight",
  "paddingTop",
  "paddingRight",
  "paddingBottom",
  "paddingLeft",
  "marginTop",
  "marginRight",
  "marginBottom",
  "marginLeft",
]);

const toPx = (l: Len): number | undefined =>
  l.unit === "px" ? l.value : l.unit === "rem" ? l.value * 16 : undefined;

/**
 * W-955: `max(A, min(B, …))` or `clamp(A, …, B)` in px or rem as a fluid size from A to B, when
 * the key takes one; otherwise the caller keeps B with A for phones.
 */
function fluidOf(
  key: string,
  s: { len?: Len | "auto"; small?: Len },
): { fluid: { min: number; max: number } } | undefined {
  if (!FLUID_KEYS.has(key) || !s.small || !s.len || s.len === "auto") return undefined;
  const min = toPx(s.small);
  const max = toPx(s.len);
  if (min === undefined || max === undefined || min < 0 || max < 0) return undefined;
  if (min > 10_000 || max > 10_000) return undefined;
  return { fluid: { min: Math.round(min * 100) / 100, max: Math.round(max * 100) / 100 } };
}

/** One variant's props → EmVB style keys. */
export function convert(props: Settings, snap: AtomicSnapshots, ctx: ImportContext): Converted {
  const out: Converted = { style: {}, phone: {}, unsupported: [] };
  const { style, phone } = out;
  const putSize = (key: string, v: unknown, allowAuto = false, negative = false) => {
    const s = size(v, { negative });
    if (s.len === "auto") {
      if (allowAuto) style[key] = "auto";
      return;
    }
    const fluid = fluidOf(key, s);
    if (fluid) {
      style[key] = fluid;
      return;
    }
    if (s.len) style[key] = s.len;
    if (s.small) phone[key] = s.small;
    if (!s.len && s.fluid) out.unsupported.push(key);
  };
  const putBox = (prefix: "padding" | "margin" | "border", v: unknown, suffix = "") => {
    const raw = un(v);
    const sides = isRecord(raw) && !("size" in raw) ? raw : undefined;
    const entries: [string, unknown][] = sides
      ? Object.entries(sides)
          .filter(([k]) => k in SIDES)
          .map(([k, s]) => [SIDES[k] ?? "", s])
      : ["Top", "Right", "Bottom", "Left"].map((side) => [side, v]);
    for (const [side, s] of entries) {
      const sz = size(s, { negative: prefix === "margin" });
      const key = `${prefix}${side}${suffix}`;
      const fluid = fluidOf(key, sz);
      if (fluid) {
        style[key] = fluid;
        continue;
      }
      if (sz.len === "auto") {
        if (prefix === "margin") style[key] = "auto";
      } else if (sz.len) style[key] = sz.len;
      if (sz.small) phone[key] = sz.small;
    }
  };
  for (const [prop, v] of Object.entries(props)) {
    switch (prop) {
      case "color": {
        const c = colorOf(v, snap);
        if (c) style["color"] = c;
        break;
      }
      case "background": {
        const bg = un(v);
        if (!isRecord(bg)) break;
        const c = colorOf(bg["color"], snap);
        if (c) style["backgroundColor"] = c;
        const overlays = un(bg["background-overlay"]);
        if (Array.isArray(overlays) && overlays.length > 0) {
          const kinds = overlays.map((layer) => typeOf(layer));
          const imageAt = kinds.indexOf("background-image-overlay");
          for (const [index, layer] of overlays.entries()) {
            const t = typeOf(layer);
            const body = un(layer);
            if (t === "background-image-overlay" && isRecord(body)) {
              const image = un(body["image"]);
              const src = isRecord(image) ? un(image["src"]) : undefined;
              const url = isRecord(src) ? str(un(src["url"])) : undefined;
              const safe = url ? sanitizeMediaUrl(url) : undefined;
              if (safe && !/[()\\\s"'`]/.test(safe)) {
                ctx.externalImage(safe);
                style["backgroundImage"] = safe;
                const sizeKw = str(un(body["size"]));
                if (sizeKw === "cover" || sizeKw === "contain" || sizeKw === "auto")
                  style["backgroundSize"] = sizeKw;
              } else out.unsupported.push("background image");
            } else if (t === "background-color-overlay" && isRecord(body)) {
              const overlay = colorOf(body["color"], snap);
              if (overlay) style["overlay"] = { color: overlay, opacity: 1 };
            } else if (t === "background-gradient-overlay" && isRecord(body)) {
              const stops = (
                Array.isArray(un(body["stops"])) ? (un(body["stops"]) as unknown[]) : []
              )
                .map((stop) => un(stop))
                .filter(isRecord)
                .map((stop) => ({
                  color: colorOf(stop["color"], snap),
                  at: Number(un(stop["offset"])),
                }))
                .filter(
                  (stop): stop is { color: string; at: number } =>
                    Boolean(stop.color) && Number.isFinite(stop.at),
                )
                .slice(0, 10)
                .map((stop) => ({
                  color: stop.color,
                  at: Math.min(100, Math.max(0, Math.round(stop.at))),
                }));
              if (stops.length >= 2) {
                const radial = str(un(body["type"])) === "radial";
                const angle = Number(un(body["angle"]));
                const gradient = {
                  type: radial ? "radial" : "linear",
                  ...(radial
                    ? {}
                    : {
                        angle: Number.isFinite(angle)
                          ? ((Math.round(angle) % 360) + 360) % 360
                          : 180,
                      }),
                  stops,
                };
                // CSS draws the first layer on top: a gradient before the image is a scrim,
                // EmVB's gradient overlay (W-949); after it, the gradient under the image.
                if (imageAt > index) style["overlay"] = { gradient };
                else style["gradient"] = gradient;
              } else out.unsupported.push("background gradient");
            } else {
              out.unsupported.push("background layer");
            }
          }
        }
        break;
      }
      case "display": {
        const d = str(un(v));
        if (d) out.display = d;
        break;
      }
      case "grid-template-columns": {
        const grid = gridTracks(str(un(v)) ?? "");
        if (grid) {
          out.columns = grid.count;
          if (grid.tracks) out.tracks = grid.tracks;
        } else out.unsupported.push("grid-template-columns");
        break;
      }
      case "font-size":
      case "letter-spacing":
      case "min-width":
      case "min-height":
      case "max-width":
      case "max-height":
        putSize(
          {
            "font-size": "fontSize",
            "letter-spacing": "letterSpacing",
            "min-width": "minWidth",
            "min-height": "minHeight",
            "max-width": "maxWidth",
            "max-height": "maxHeight",
          }[prop] ?? prop,
          v,
          false,
          prop === "letter-spacing",
        );
        break;
      case "width": {
        const raw = un(v);
        const textValue =
          isRecord(raw) && raw["unit"] === "custom" ? (str(raw["size"])?.trim() ?? "") : "";
        // Centred wrappers: min(1180px, calc(100% - 48px)) and calc(100% - 32px).
        const capped =
          /^min\(\s*(\d+(?:\.\d+)?)px\s*,\s*calc\(\s*100%\s*-\s*(\d+(?:\.\d+)?)px\s*\)\s*\)$/.exec(
            textValue,
          );
        const gutter = /^calc\(\s*100%\s*-\s*(\d+(?:\.\d+)?)px\s*\)$/.exec(textValue);
        if (capped) {
          const half = { value: Number(capped[2]) / 2, unit: "px" };
          style["width"] = { value: 100, unit: "%" };
          style["maxWidth"] = { value: Number(capped[1]), unit: "px" };
          out.narrow = { width: "auto", marginLeft: half, marginRight: half };
          break;
        }
        if (gutter) {
          const half = { value: Number(gutter[1]) / 2, unit: "px" };
          style["width"] = "auto";
          style["marginLeft"] = half;
          style["marginRight"] = half;
          break;
        }
        putSize(prop, v, true);
        break;
      }
      case "height":
        putSize(prop, v, true);
        break;
      case "line-height": {
        const s = size(v);
        if (s.number !== undefined && s.number >= 0 && s.number <= 100)
          style["lineHeight"] = s.number;
        else if (s.len && s.len !== "auto")
          style["lineHeight"] = s.len.unit === "em" ? s.len.value : s.len;
        if (s.small) phone["lineHeight"] = s.small;
        break;
      }
      case "padding":
        putBox("padding", v);
        break;
      case "margin":
        putBox("margin", v);
        break;
      case "border-width": {
        const raw = un(v);
        if (isRecord(raw) && !("size" in raw)) putBox("border", v, "Width");
        else {
          const s = size(v);
          if (s.len && s.len !== "auto") style["borderWidth"] = s.len;
        }
        break;
      }
      case "border-radius": {
        const raw = un(v);
        if (isRecord(raw) && !("size" in raw)) {
          for (const [corner, key] of Object.entries(CORNERS)) {
            const s = size(raw[corner]);
            if (s.len && s.len !== "auto") style[key] = s.len;
          }
        } else {
          const s = size(v);
          if (s.len && s.len !== "auto") style["borderRadius"] = s.len;
          if (s.small) phone["borderRadius"] = s.small;
        }
        break;
      }
      case "border-color": {
        const c = colorOf(v, snap);
        if (c) style["borderColor"] = c;
        break;
      }
      case "border-style": {
        const s = pick(BORDER_STYLES, v);
        if (s) style["borderStyle"] = s;
        break;
      }
      case "font-family": {
        const name =
          typeOf(v) === "global-font-variable"
            ? str(snap.variables.get(str(un(v)) ?? "")?.value)
            : str(un(v));
        const stack = ctx.useFont(name);
        if (stack) style["fontFamily"] = stack;
        break;
      }
      case "font-weight": {
        const w = fontWeight(un(v));
        if (w !== undefined) style["fontWeight"] = w;
        break;
      }
      case "gap": {
        const raw = un(v);
        const s = isRecord(raw) && "column" in raw ? size(raw["column"]) : size(v);
        const fluid = fluidOf("gap", s);
        if (fluid) {
          style["gap"] = fluid;
          break;
        }
        if (s.len && s.len !== "auto") style["gap"] = s.len;
        if (s.small) phone["gap"] = s.small;
        break;
      }
      case "align-items":
      case "justify-content":
      case "flex-direction":
      case "flex-wrap":
      case "text-transform":
      case "text-align":
      case "text-decoration":
      case "overflow":
      case "object-fit":
      case "position": {
        const lists: Record<string, readonly string[]> = {
          "align-items": ALIGN_ITEMS,
          "justify-content": JUSTIFY_CONTENT,
          "flex-direction": FLEX_DIRECTIONS,
          "flex-wrap": FLEX_WRAPS,
          "text-transform": TEXT_TRANSFORMS,
          "text-align": TEXT_ALIGNS,
          "text-decoration": TEXT_DECORATIONS,
          overflow: OVERFLOWS,
          "object-fit": OBJECT_FITS,
          position: POSITIONS,
        };
        const raw = str(un(v));
        const mapped = raw === "start" ? "flex-start" : raw === "end" ? "flex-end" : raw;
        const value =
          pick(lists[prop] ?? [], mapped) ??
          (prop === "text-align" && (raw === "start" || raw === "end")
            ? raw === "start"
              ? "left"
              : "right"
            : undefined);
        const key = prop.replace(/-([a-z])/g, (_m, c: string) => c.toUpperCase());
        if (value) style[key] = value;
        else out.unsupported.push(`${prop}: ${raw ?? "?"}`);
        break;
      }
      case "inset-block-start":
      case "inset-inline-end":
      case "inset-block-end":
      case "inset-inline-start": {
        const key = {
          "inset-block-start": "top",
          "inset-inline-end": "right",
          "inset-block-end": "bottom",
          "inset-inline-start": "left",
        }[prop];
        if (key) putSize(key, v, true, true);
        break;
      }
      case "z-index": {
        const n = Number(un(v));
        if (Number.isInteger(n) && Math.abs(n) <= 9999) style["zIndex"] = n;
        break;
      }
      case "opacity": {
        const s = size(v);
        if (s.len && s.len !== "auto")
          style["opacity"] = Math.min(
            1,
            Math.max(0, s.len.unit === "%" ? s.len.value / 100 : s.len.value),
          );
        else if (s.number !== undefined) style["opacity"] = Math.min(1, Math.max(0, s.number));
        break;
      }
      case "aspect-ratio": {
        const m = /^\s*(\d{1,4})\s*\/\s*(\d{1,4})\s*$/.exec(str(un(v)) ?? "");
        if (m && Number(m[1]) > 0 && Number(m[2]) > 0) style["aspectRatio"] = `${m[1]}/${m[2]}`;
        break;
      }
      case "cursor": {
        const c = str(un(v));
        if (c === "pointer" || c === "default") style["cursor"] = c;
        break;
      }
      case "box-shadow": {
        const list = un(v);
        const first = Array.isArray(list) ? un(list[0]) : undefined;
        if (!isRecord(first)) break;
        const n = (key: string, lo: number, hi: number) => {
          const s = size(first[key], { negative: true });
          return s.len && s.len !== "auto" ? Math.min(hi, Math.max(lo, s.len.value)) : 0;
        };
        const c = colorOf(first["color"], snap);
        style["boxShadow"] = {
          x: n("hOffset", -1000, 1000),
          y: n("vOffset", -1000, 1000),
          blur: n("blur", 0, 1000),
          spread: n("spread", -1000, 1000),
          ...(c ? { color: c } : {}),
          ...(str(un(first["position"])) === "inset" ? { inset: true } : {}),
        };
        break;
      }
      case "transition": {
        const list = un(v);
        const items = (Array.isArray(list) ? list : []).map((item) => un(item)).filter(isRecord);
        const targets = new Set<string>();
        let ms = 0;
        for (const item of items) {
          const selection = un(item["selection"]);
          const key = isRecord(selection) ? str(un(selection["key"])) : undefined;
          const amount = un(item["size"]);
          if (isRecord(amount)) {
            const n = Number(amount["size"]);
            const unitName = str(amount["unit"]);
            if (Number.isFinite(n)) ms = Math.max(ms, unitName === "s" ? n * 1000 : n);
          }
          const mapped =
            key === "opacity"
              ? "opacity"
              : key === "box-shadow"
                ? "shadow"
                : key === "filter"
                  ? "filter"
                  : key && /color/.test(key)
                    ? "colors"
                    : "all";
          targets.add(mapped);
        }
        if (items.length > 0) {
          style["motion"] = {
            transition: {
              property: targets.size === 1 ? [...targets][0] : "all",
              duration: Math.min(2000, Math.max(0, Math.round(ms))),
              easing: "ease",
            },
          };
        }
        break;
      }
      case "grid-column": {
        const span = str(un(v))?.replace(/\s+/g, "");
        if (span === "1/-1" || span === "span-1" || span === "1/span-1") out.fullRow = true;
        else out.unsupported.push(`grid-column: ${span ?? "?"}`);
        break;
      }
      case "flex": {
        // W-954: `{ flexGrow?, flexShrink?, flexBasis? }`.
        const raw = un(v);
        if (!isRecord(raw)) break;
        const grow = Number(un(raw["flexGrow"]));
        const shrink = Number(un(raw["flexShrink"]));
        if (raw["flexGrow"] !== undefined && Number.isFinite(grow) && grow >= 0 && grow <= 100)
          style["flexGrow"] = grow;
        if (
          raw["flexShrink"] !== undefined &&
          Number.isFinite(shrink) &&
          shrink >= 0 &&
          shrink <= 100
        )
          style["flexShrink"] = shrink;
        if (raw["flexBasis"] !== undefined) {
          const basis = size(raw["flexBasis"]);
          if (basis.len) style["flexBasis"] = basis.len;
        }
        break;
      }
      case "align-self":
      case "order": {
        const { style: mapped } = declarations(`${prop}: ${str(un(v)) ?? String(un(v))}`);
        if (Object.keys(mapped).length > 0) Object.assign(style, mapped);
        else out.unsupported.push(prop);
        break;
      }
      case "transform": {
        // W-953: move, scale and rotate; skew and 3D parts are left out.
        const fns = un(isRecord(un(v)) ? (un(v) as Settings)["transform-functions"] : undefined);
        const out3: Record<string, number> = {};
        for (const fn of Array.isArray(fns) ? fns : []) {
          const kind = typeOf(fn);
          const body = un(fn);
          if (!isRecord(body)) continue;
          if (kind === "transform-move") {
            for (const axis of ["x", "y"] as const) {
              const sz = size(body[axis], { negative: true });
              if (sz.len && sz.len !== "auto" && sz.len.unit === "px" && sz.len.value !== 0) {
                out3[axis] = Math.round(Math.min(2000, Math.max(-2000, sz.len.value)));
              }
            }
          } else if (kind === "transform-scale") {
            const x = Number(un(body["x"]));
            if (Number.isFinite(x) && x !== 1)
              out3["scale"] = Math.round(Math.min(4, Math.max(0.1, x)) * 100);
          } else if (kind === "transform-rotate") {
            const z = un(body["z"]);
            const amount = isRecord(z) ? Number(z["size"]) : Number.NaN;
            const unit = isRecord(z) ? str(z["unit"]) : undefined;
            const perUnit: Record<string, number> = {
              deg: 1,
              turn: 360,
              rad: 180 / Math.PI,
              grad: 0.9,
            };
            const deg =
              Number.isFinite(amount) && unit && perUnit[unit]
                ? amount * (perUnit[unit] ?? 1)
                : undefined;
            if (deg !== undefined && deg !== 0)
              out3["rotate"] = Math.round(Math.min(360, Math.max(-360, deg)));
          } else out.unsupported.push(kind ?? "transform");
        }
        if (Object.keys(out3).length > 0) style["transform"] = out3;
        break;
      }
      case "font-style":
      case "white-space":
      case "overflow-wrap":
      case "object-position":
      case "overflow-x":
      case "overflow-y": {
        const raw = str(un(v));
        const { style: mapped } = declarations(`${prop}: ${raw ?? ""}`);
        if (Object.keys(mapped).length > 0) Object.assign(style, mapped);
        else out.unsupported.push(`${prop}: ${raw ?? "?"}`);
        break;
      }
      case "backdrop-filter": {
        const list = un(v);
        const blur = (Array.isArray(list) ? list : [])
          .map((f) => un(f))
          .filter(isRecord)
          .find((f) => str(un(f["func"])) === "blur");
        // `{ func: "blur", args: { $$type: "blur", value: { size: <size> } } }`
        const args = blur ? un(blur["args"]) : undefined;
        const radius = isRecord(args) ? size(args["size"]) : {};
        const px =
          radius.len && radius.len !== "auto" && radius.len.unit === "px"
            ? radius.len.value
            : undefined;
        if (px !== undefined && px >= 0 && px <= 100) style["backdropFilter"] = { blur: px };
        else out.unsupported.push("backdrop-filter");
        break;
      }
      default:
        out.unsupported.push(prop);
    }
  }
  return out;
}
