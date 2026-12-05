// No zod here: the public popup runtime imports this file, and pages with popups should only
// ship the runtime.

/** Trigger limits shared by the triggers schema, the editor fields and the public runtime. */
export const TRIGGER_LIMITS = {
  maxDelayMs: 120_000,
  maxScrollPercent: 100,
  minIdleMs: 1_000,
  maxClickSelectorLength: 200,
} as const;

export const POPUP_DEVICES = ["desktop", "tablet", "mobile"] as const;
export type PopupDevice = (typeof POPUP_DEVICES)[number];

/**
 * W-956: the devices a page is edited, previewed and hidden on: Laptop sits between Desktop and
 * Tablet. Popup targeting and visitor rules keep Desktop, Tablet and Mobile (a laptop is desktop).
 */
export const DEVICES = ["desktop", "laptop", "tablet", "mobile"] as const;
export type Device = (typeof DEVICES)[number];

/** Device override layers, widest first; each narrower one wins over the wider ones. */
export const STYLE_DEVICES = ["laptop", "tablet", "mobile"] as const;
export type StyleDevice = (typeof STYLE_DEVICES)[number];

/**
 * Widths that agree with `deviceForWidth` (W-096). The canvas lays the page out at 1440 on
 * desktop (at least), 1200 on laptop, 768 on tablet and 390 on mobile, scaled to fit (W-158,
 * D-046); Preview opens the same widths. Public CSS uses the matching max-width queries.
 * W1171-2: desktop was 1280, inside the Laptop range (1025–1366.98 px), so the canvas showed
 * Desktop rules where a visitor at that width gets the Laptop ones.
 */
export const DEVICE_PREVIEW_PX = { desktop: 1440, laptop: 1200, tablet: 768, mobile: 390 } as const;

/**
 * W-959 (1.1): the devices the editor shows, Wide screen first. Wide screen is not a `hiddenOn`
 * value (1.0 would refuse it): its values and hide live in the own style's `wide` record.
 */
export const EDITOR_DEVICES = ["wide", ...DEVICES] as const;
export type EditorDevice = (typeof EDITOR_DEVICES)[number];

/** W-959: Wide screen starts at 2400 px (Elementor's widescreen); the canvas lays it out at 2560. */
export const WIDE_MIN_PX = 2400;
export const WIDE_PREVIEW_PX = 2560;

/**
 * Public CSS queries. Bounds match `deviceForWidth`: below 768 mobile, below 1025 tablet.
 * W-506: zoom and display scaling give fractional viewport widths; with whole-pixel bounds a
 * width such as 1024.5 matched neither the tablet nor the desktop "hide" query, so an element
 * hidden on both showed. The max bounds sit just under the next device's min (as Bootstrap does).
 */
export const DEVICE_MEDIA = {
  /** W-956: laptops are 1025 to 1366 px wide. */
  laptop: "(max-width: 1366.98px)",
  tablet: "(max-width: 1024.98px)",
  mobile: "(max-width: 767.98px)",
  /** Hidden on Desktop and Laptop: every page saved before W-956 that hid on Desktop. */
  hideDesktop: "(min-width: 1025px)",
  hideDesktopOnly: "(min-width: 1367px)",
  hideLaptop: "(min-width: 1025px) and (max-width: 1366.98px)",
  hideTablet: "(min-width: 768px) and (max-width: 1024.98px)",
  hideMobile: "(max-width: 767.98px)",
  /** W-959: Wide screen, 2400 px and up. */
  wide: "(min-width: 2400px)",
  /** An element hidden on Desktop that Wide screen shows again (`wide.hidden: false`). */
  hideDesktopNotWide: "(min-width: 1025px) and (max-width: 2399.98px)",
  hideDesktopOnlyNotWide: "(min-width: 1367px) and (max-width: 2399.98px)",
} as const;

/** A scroll percent as a number from 0 to 100; anything unreadable is 0. */
export const clampScrollPercent = (value: unknown): number =>
  Math.min(TRIGGER_LIMITS.maxScrollPercent, Math.max(0, Number(value) || 0));

/** Breakpoints aligned with common Elementor/EmVB device tiers. */
export function deviceForWidth(width: number): PopupDevice {
  if (width < 768) return "mobile";
  if (width < 1025) return "tablet";
  return "desktop";
}

/** True when advanced.devices is unset/empty or includes the current device. */
export function matchesPopupDevices(
  advanced: { devices?: readonly PopupDevice[] | null | undefined } | undefined,
  width: number,
): boolean {
  const devices = advanced?.devices;
  if (!devices || devices.length === 0) return true;
  return devices.includes(deviceForWidth(width));
}

/**
 * Pure check for show-times (localStorage count is supplied by the runtime).
 * `null`/`undefined` showTimes = unlimited.
 */
export function withinShowTimes(
  advanced: { showTimes?: number | null | undefined } | undefined,
  timesShown: number,
): boolean {
  const limit = advanced?.showTimes;
  if (limit === null || limit === undefined) return true;
  return timesShown < limit;
}

/** W-1081: a query parameter name a URL rule can test. */
export const URL_PARAM_NAME = /^[A-Za-z0-9_.\-[\]]{1,64}$/;
export const MAX_URL_PARAM_RULES = 5;

export type UrlParamRule = { name: string; value?: string | undefined; absent?: true | undefined };

/**
 * W-1081: true when every URL rule holds for the page address's query (`location.search`);
 * no rules always hold.
 */
export function matchesUrlParams(
  advanced: { urlParams?: readonly UrlParamRule[] | null | undefined } | undefined,
  search: string,
): boolean {
  const rules = advanced?.urlParams;
  if (!rules || rules.length === 0) return true;
  const params = new URLSearchParams(search);
  return rules.every((rule) => {
    const values = params.getAll(rule.name);
    const has = rule.value === undefined ? values.length > 0 : values.includes(rule.value);
    return rule.absent ? !has : has;
  });
}

/** W-1081: true from `from` (inclusive) until `until` (exclusive); unset ends are open. */
export function withinShowDates(
  advanced: { from?: string | null | undefined; until?: string | null | undefined } | undefined,
  now: number,
): boolean {
  const from = advanced?.from ? Date.parse(advanced.from) : Number.NaN;
  const until = advanced?.until ? Date.parse(advanced.until) : Number.NaN;
  if (!Number.isNaN(from) && now < from) return false;
  if (!Number.isNaN(until) && now >= until) return false;
  return true;
}
