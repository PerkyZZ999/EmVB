import { MAX_TEXT_LENGTH } from "../../limits.ts";
import type { ImportContext } from "./context.ts";
import { cleanText, decodeEntities } from "./html.ts";
import type { Style } from "./style.ts";
import { link, type Settings, str } from "./values.ts";

/** A layout node under construction; the whole tree is validated at the end. */
export type N = {
  id: string;
  type: string;
  props: Record<string, unknown>;
  [key: string]: unknown;
};

export type Env = {
  /** The parent lays its children out in a row (alignment by auto margins needs a column). */
  parentRow: boolean;
  depth: number;
  /** Maps child Elementor elements (nested widgets), as the structure walker does. */
  walk: (elements: unknown, env: Env) => N[];
  /** Inside an Elementor 4 form: its labels by input id, so fields take their label. */
  form?: { labels: Map<string, string>; byField?: Map<Record<string, unknown>, string> };
  /** Inside a grid: its column counts, for children that span every column. */
  grid?: { desktop: number; tablet?: number; mobile?: number };
};

export type Widget = (s: Settings, ctx: ImportContext, el: string, env: Env, raw: Settings) => N[];

export const node = (
  ctx: ImportContext,
  type: string,
  props: Record<string, unknown>,
  extra: Record<string, unknown> = {},
): N => ({ id: ctx.id(), type, props, ...extra });

export const box = (
  ctx: ImportContext,
  children: N[],
  style: Style = {},
  extra: Record<string, unknown> = {},
): N =>
  node(
    ctx,
    "container",
    {},
    { style: { gap: { value: 0, unit: "px" }, ...style }, children, ...extra },
  );

/** Merges a device-style result into a node. */
export function styled(n: N, ds: { style?: Style; devices?: Record<string, Style> }): N {
  if (ds.style) n["style"] = { ...(n["style"] as Style | undefined), ...ds.style };
  if (ds.devices) n["devices"] = ds.devices;
  return n;
}

/** Inline HTML in a title → plain text (and whether markup was dropped). */
export function plain(value: unknown): { text: string; hadMarkup: boolean } {
  const raw = str(value) ?? "";
  const hadMarkup = /<[a-z/!]/i.test(raw);
  const text = cleanText(decodeEntities(raw.replace(/<br\s*\/?>/gi, " ").replace(/<[^>]*>/g, "")));
  return { text, hadMarkup };
}

export const short = (text: string, max = MAX_TEXT_LENGTH) => text.slice(0, max);

export function href(value: unknown, ctx: ImportContext): { href?: string; newTab?: boolean } {
  const l = link(value);
  if (!l) return {};
  const safe = ctx.href(l.url);
  return safe ? { href: safe, ...(l.newTab ? { newTab: true } : {}) } : {};
}
