import { always } from "@antithesishq/bombadil";
import {
  actions,
  extract,
  registerCustomAction,
  type ActionTemplate,
} from "@antithesishq/bombadil/browser";
import type { Campaign, RecordedStep } from "./campaigns.ts";

export { noUncaughtExceptions } from "@antithesishq/bombadil/browser/defaults/properties";

const widths = [1400, 900, 480];
const key = "emvb-bombadil-public";
type Journal = {
  steps: number;
  opener?: number;
  resize?: number;
  failure?: { property: string; operation: string; message: string };
};

function journal(window: Window): Journal {
  const value = window.sessionStorage.getItem(key);
  return value ? JSON.parse(value) : { steps: 0 };
}

const delay = (milliseconds: number) =>
  new Promise<void>((resolve) => setTimeout(resolve, milliseconds));

export function requireElement<T extends HTMLElement>(root: ParentNode, selector: string): T {
  const element = root.querySelector<T>(selector);
  if (!element) throw new Error(`Missing control ${selector}`);
  return element;
}

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}

function at<T>(items: readonly T[], index: number | undefined, what: string): T {
  const item = index === undefined ? undefined : items[index];
  if (item === undefined) throw new Error(`Missing ${what} ${index}`);
  return item;
}

function focusLabel(document: Document) {
  const active = document.activeElement;
  return active
    ? `${active.tagName}.${active.className} id=${active.id} tabindex=${active.getAttribute("tabindex")}`
    : "none";
}

function tabs(root: Element) {
  return [...root.querySelectorAll<HTMLElement>(":scope > .emvb-tab-list [role=tab]")];
}

function checkTab(root: Element, selected: number) {
  const inputs = [...root.querySelectorAll<HTMLInputElement>(":scope > .emvb-tab-input")];
  const panels = [
    ...root.querySelectorAll<HTMLElement>(":scope > .emvb-tab-panels > .emvb-tab-panel"),
  ];
  tabs(root).forEach((tab, index) => {
    const active = index === selected;
    assert(inputs[index]?.checked === active, `Tab ${index}: incorrect radio state`);
    assert(
      tab.getAttribute("aria-selected") === String(active) && tab.tabIndex === (active ? 0 : -1),
      `Tab ${index}: incorrect accessibility state`,
    );
    assert(
      panels[index]?.getAttribute("aria-hidden") === String(!active),
      `Tab panel ${index}: incorrect aria-hidden`,
    );
    assert(
      (getComputedStyle(panels[index]).display !== "none") === active,
      `Tab panel ${index}: incorrect visibility`,
    );
  });
}

function tabsKey(document: Document, index: number) {
  const roots = [...document.querySelectorAll(".emvb-tabs")];
  const root = at(roots, index >= 4 ? 1 : 0, "tabs");
  const buttons = tabs(root);
  const current = buttons.findIndex((tab) => tab.getAttribute("aria-selected") === "true");
  const pressed = (["ArrowLeft", "ArrowRight", "Home", "End"] as const)[index % 4];
  const selected =
    pressed === "Home"
      ? 0
      : pressed === "End"
        ? buttons.length - 1
        : (current + (pressed === "ArrowRight" ? 1 : -1) + buttons.length) % buttons.length;
  at(buttons, current, "tab").focus();
  at(buttons, current, "tab").dispatchEvent(
    new KeyboardEvent("keydown", { key: pressed, bubbles: true, cancelable: true }),
  );
  checkTab(root, selected);
  assert(
    document.activeElement === buttons[selected],
    `Tabs ${pressed} left focus on ${focusLabel(document)}`,
  );
}

const openers = (document: Document) => [
  ...document.querySelectorAll<HTMLButtonElement>(".emvb-gallery-open"),
];

function checkPicture(dialog: HTMLDialogElement, index: number, pictures: HTMLButtonElement[]) {
  const original = requireElement<HTMLImageElement>(at(pictures, index, "picture"), "img");
  const visible = requireElement<HTMLImageElement>(dialog, "img");
  const counter = requireElement(dialog, "[aria-live=polite]");
  assert(visible.alt === original.alt, `Expected ${original.alt}, got ${visible.alt}`);
  assert(
    counter.textContent?.endsWith(`${index + 1} of ${pictures.length}`),
    `Wrong lightbox counter: ${counter.textContent}`,
  );
  for (const label of ["Previous picture", "Next picture"]) {
    assert(
      requireElement(dialog, `[aria-label="${label}"]`).hidden === (pictures.length === 1),
      `Incorrect ${label} visibility for ${pictures.length} images`,
    );
  }
}

function forCarousel(document: Document, label: string) {
  const root = requireElement(document, `.emvb-carousel[aria-label="${label}"]`);
  return { root, track: requireElement(root, ".emvb-carousel-track") };
}

function snapStarts(track: HTMLElement) {
  const slides = [...track.children] as HTMLElement[];
  const first = at(slides, 0, "slide").getBoundingClientRect().left;
  const maxTravel = track.scrollWidth - track.clientWidth;
  const perView = Number(getComputedStyle(track).getPropertyValue("--emvb-carousel-per")) || 1;
  return slides.slice(0, Math.max(1, slides.length - perView + 1)).map((slide) => {
    const offset = slide.getBoundingClientRect().left - first;
    return Math.sign(offset) * Math.min(Math.abs(offset), maxTravel);
  });
}

function carouselDots(root: HTMLElement) {
  return [...root.querySelectorAll<HTMLButtonElement>(".emvb-carousel-dots button")];
}

function checkCarousel(root: HTMLElement, track: HTMLElement) {
  const starts = snapStarts(track);
  const dots = carouselDots(root);
  const current = starts.reduce(
    (best, start, index) =>
      Math.abs(start - track.scrollLeft) < Math.abs((starts[best] ?? 0) - track.scrollLeft)
        ? index
        : best,
    0,
  );
  const active = dots.flatMap((dot, index) =>
    dot.getAttribute("aria-current") === "true" ? [index + 1] : [],
  );
  assert(
    dots.length === starts.length,
    `At ${window.innerWidth}px, expected ${starts.length} dots for reachable snap starts, found ${dots.length}`,
  );
  assert(
    active.length === 1 && active[0] === current + 1,
    `scrollLeft=${track.scrollLeft}, snap starts=${starts.join(", ")}, expected current dot ${current + 1}, active dots=${active.join(", ") || "none"}`,
  );
  const prev = requireElement<HTMLButtonElement>(root, '[aria-label="Previous slide"]');
  const next = requireElement<HTMLButtonElement>(root, '[aria-label="Next slide"]');
  assert(
    prev.disabled === (current === 0) && next.disabled === (current === starts.length - 1),
    `Wrong ends for slide ${current + 1} of ${starts.length} (previous disabled=${prev.disabled}, next disabled=${next.disabled})`,
  );
}

async function carouselAutoplay(document: Document, operation: string) {
  const { root, track } = forCarousel(document, "Autoplay");
  const toggle = requireElement<HTMLButtonElement>(root, ".emvb-carousel-play");
  const outside = requireElement(document, "#probe-anchor");
  if (toggle.getAttribute("aria-label") === "Play slides") toggle.click();
  if (operation === "manual-pause") toggle.click();
  else {
    root.dispatchEvent(new PointerEvent("pointerenter"));
    track.focus();
    assert(
      document.activeElement === track,
      `Could not focus carousel track: ${focusLabel(document)}`,
    );
    if (operation === "hover-and-focus") root.dispatchEvent(new PointerEvent("pointerleave"));
    else outside.focus();
  }
  await delay(500);
  const initial = track.scrollLeft;
  await delay(3350);
  const end = track.scrollLeft;
  root.dispatchEvent(new PointerEvent("pointerleave"));
  outside.focus();
  assert(
    Math.abs(initial - end) < 2,
    `Autoplay advanced from scrollLeft ${initial} to ${end} while ${operation === "manual-pause" ? "manually paused" : operation === "hover-and-focus" ? "keyboard focus remained inside after the pointer left" : "pointer remained over the carousel after focus left"}`,
  );
}

async function apply(
  document: Document,
  window: Window,
  state: Journal,
  operation: string,
  index: number,
) {
  switch (operation) {
    case "dismiss-alert": {
      const button = requireElement<HTMLButtonElement>(document, "[data-emvb-alert-dismiss]");
      button.focus();
      button.click();
      assert(
        button.closest<HTMLElement>(".emvb-alert")?.hidden,
        "Dismissed alert remained visible",
      );
      const tab = requireElement(document, ".emvb-tabs [role=tab][tabindex='0']");
      assert(
        document.activeElement === tab,
        `Expected focus on visible tab “${tab.textContent}”; focus landed on ${focusLabel(document)}`,
      );
      break;
    }
    case "tabs-key":
      tabsKey(document, index);
      break;
    case "nested-anchor": {
      requireElement<HTMLElement>(document, "#probe-anchor").click();
      const roots = [...document.querySelectorAll(".emvb-tabs")];
      checkTab(at(roots, 0, "tabs"), 1);
      checkTab(at(roots, 1, "tabs"), 1);
      assert(
        requireElement(document, "#inside-nested-tabs").getClientRects().length,
        "Nested anchor is still hidden",
      );
      break;
    }
    case "gallery-open": {
      const opener = at(openers(document), index, "gallery opener");
      const pictures = [
        ...(opener
          .closest("[data-emvb-lightbox]")
          ?.querySelectorAll<HTMLButtonElement>(".emvb-gallery-open") ?? []),
      ];
      opener.focus();
      opener.click();
      const dialog = requireElement<HTMLDialogElement>(document, ".emvb-lightbox");
      assert(dialog.open, "Gallery did not open its modal");
      checkPicture(dialog, pictures.indexOf(opener), pictures);
      state.opener = index;
      break;
    }
    case "gallery-step": {
      const dialog = requireElement<HTMLDialogElement>(document, ".emvb-lightbox[open]");
      const opener = at(openers(document), state.opener, "gallery opener");
      const pictures = [
        ...(opener
          .closest("[data-emvb-lightbox]")
          ?.querySelectorAll<HTMLButtonElement>(".emvb-gallery-open") ?? []),
      ];
      const visible = requireElement<HTMLImageElement>(dialog, "img");
      const current = pictures.findIndex(
        (picture) => requireElement<HTMLImageElement>(picture, "img").alt === visible.alt,
      );
      const direction = index === 0 ? -1 : 1;
      requireElement<HTMLButtonElement>(
        dialog,
        `[aria-label="${direction === -1 ? "Previous" : "Next"} picture"]`,
      ).click();
      checkPicture(dialog, (current + direction + pictures.length) % pictures.length, pictures);
      break;
    }
    case "gallery-close": {
      const dialog = requireElement<HTMLDialogElement>(document, ".emvb-lightbox[open]");
      const opener = at(openers(document), state.opener, "gallery opener");
      const closed = new Promise<void>((resolve) =>
        dialog.addEventListener("close", () => resolve(), { once: true }),
      );
      requireElement<HTMLButtonElement>(dialog, '[aria-label="Close"]').click();
      await Promise.race([closed, delay(800)]);
      assert(
        !dialog.open && document.activeElement === opener,
        `Closing lightbox did not restore original focus: ${focusLabel(document)}`,
      );
      delete state.opener;
      break;
    }
    case "hotspot": {
      const button = at(
        [...document.querySelectorAll<HTMLButtonElement>("button[popovertarget]")],
        index,
        "hotspot",
      );
      const target = document.getElementById(button.getAttribute("popovertarget") ?? "");
      assert(target, "Hotspot button has no target");
      const wasOpen = target.matches(":popover-open");
      button.click();
      assert(
        target.matches(":popover-open") !== wasOpen &&
          document.querySelectorAll("[popover]:popover-open").length === (wasOpen ? 0 : 1),
        "Hotspot did not toggle exclusively",
      );
      break;
    }
    case "headline-pause": {
      const pause = requireElement<HTMLButtonElement>(document, ".emvb-headline-pause");
      pause.focus();
      pause.click();
      assert(
        !document.querySelector(".emvb-headline-pause") &&
          document.activeElement?.matches(".emvb-headline"),
        `Headline pause did not stop with focus on the heading: ${focusLabel(document)}`,
      );
      break;
    }
    case "headline-end": {
      const pause = requireElement<HTMLButtonElement>(document, ".emvb-headline-pause");
      pause.focus();
      assert(document.activeElement === pause, "The rotation control was not focusable");
      for (let tick = 0; pause.isConnected && tick < 125; tick++) await delay(200);
      assert(!pause.isConnected, "The rotating headline did not finish");
      assert(
        document.activeElement !== document.body,
        `When rotation ended, the focused Pause button was removed and focus moved to ${focusLabel(document)}`,
      );
      break;
    }
    case "countdown-pause": {
      const pause = requireElement<HTMLButtonElement>(document, ".emvb-countdown-pause");
      const seconds = requireElement(document, '.emvb-countdown-num[data-unit="seconds"]');
      if (pause.getAttribute("aria-pressed") === "true") pause.click();
      pause.click();
      const initial = seconds.textContent;
      await delay(1150);
      assert(
        pause.getAttribute("aria-pressed") === "true" && seconds.textContent === initial,
        "Paused countdown kept ticking",
      );
      pause.click();
      break;
    }
    case "countdown-deadline": {
      const countdown = requireElement(document, "[data-emvb-countdown]");
      const target = Date.parse(countdown.dataset.target ?? "");
      const expired = requireElement(countdown, ".emvb-countdown-expired");
      assert(
        !expired.hasAttribute("data-emvb-shown"),
        "The deadline was reached before the probe started",
      );
      const stopAt = target + 2000;
      while (!expired.hasAttribute("data-emvb-shown") && Date.now() < stopAt) await delay(20);
      const remaining = target - Date.now();
      assert(
        expired.hasAttribute("data-emvb-shown"),
        "The countdown did not switch to its expired state",
      );
      assert(
        remaining <= 0,
        `Countdown showed the expired message ${remaining} ms before its UTC deadline`,
      );
      break;
    }
    case "show-carousel-tab": {
      const outer = requireElement(document, ".emvb-tabs");
      at(tabs(outer), 1, "tab").click();
      checkTab(outer, 1);
      const { root, track } = forCarousel(document, "Tabbed");
      assert(track.clientWidth > 0, "The selected tab did not reveal the carousel");
      checkCarousel(root, track);
      break;
    }
    case "size":
      state.resize = widths[index];
      break;
    case "check-size": {
      assert(
        window.innerWidth === state.resize,
        `Requested width ${state.resize}, got ${window.innerWidth}`,
      );
      await delay(100);
      const { root, track } = forCarousel(document, "Responsive");
      checkCarousel(root, track);
      delete state.resize;
      break;
    }
    case "check-mobile": {
      const { track } = forCarousel(document, "Responsive");
      const width = track.clientWidth;
      const slide = track.firstElementChild?.getBoundingClientRect().width ?? 0;
      assert(window.innerWidth === widths[2] && width > 0, "The mobile viewport was not applied");
      assert(
        Math.abs(width - slide) <= 2,
        `At ${window.innerWidth}px, track width=${width}px and slide width=${slide}px. Expected one full-width slide.`,
      );
      delete state.resize;
      break;
    }
    case "gap-scroll": {
      const { root, track } = forCarousel(document, "Responsive");
      track.scrollTo({ left: snapStarts(track)[11], behavior: "instant" });
      await delay(120);
      checkCarousel(root, track);
      break;
    }
    case "carousel-step":
    case "carousel-scroll": {
      const { root, track } = forCarousel(document, index >= 10 ? "RTL" : "Responsive");
      const direction = index % 10;
      if (operation === "carousel-step") {
        const button = requireElement<HTMLButtonElement>(
          root,
          `[aria-label="${direction ? "Next" : "Previous"} slide"]`,
        );
        if (!button.disabled) button.click();
        await delay(650);
      } else {
        const offsets = snapStarts(track);
        track.scrollTo({
          left: offsets[Math.min(direction, offsets.length - 1)],
          behavior: "instant",
        });
        await delay(120);
      }
      checkCarousel(root, track);
      break;
    }
    default:
      await carouselAutoplay(document, operation);
  }
}

const perform = registerCustomAction(
  "probe-step",
  async (document, window, operation: string, index: number) => {
    const state = journal(window);
    try {
      await apply(document, window, state, operation, index);
    } catch (error) {
      state.failure = {
        property: operation,
        operation,
        message: error instanceof Error ? error.message : String(error),
      };
    }
    state.steps++;
    window.sessionStorage.setItem(key, JSON.stringify(state));
  },
);

const observed = extract(({ document, window }) => {
  const state = journal(window);
  return {
    steps: state.steps,
    failure: state.failure ?? null,
    resize: state.resize ?? null,
    width: window.innerWidth,
    ready:
      !!document.querySelector("[data-emvb-carousel-ready]") &&
      !!document.querySelector("[data-emvb-lightbox-ready]") &&
      !!document.querySelector(".emvb-tabs[data-emvb-tabs-ready]"),
    innerVisible: (document.querySelectorAll(".emvb-tabs")[1]?.getClientRects().length ?? 0) > 0,
    opener: state.opener ?? null,
    openHotspots: document.querySelectorAll("button[popovertarget]").length,
    headline: !!document.querySelector(".emvb-headline-pause"),
    untilDeadline:
      (Date.parse(
        document.querySelector<HTMLElement>("[data-emvb-countdown]")?.dataset.target ?? "",
      ) || 0) - Date.now(),
  };
});

export const publicBehavior = always(() => !observed.current.failure);

export function publicActions(campaign: Campaign, replay?: RecordedStep[]) {
  return actions((): ActionTemplate[] => {
    const state = observed.current;
    if (!state.ready || state.failure) return ["Wait"];
    if (campaign === "countdown-deadline" && state.untilDeadline > 2_500) return ["Wait"];
    if (state.resize !== null && state.width !== state.resize) {
      return [{ SetViewport: { width: state.resize, height: 900 } }];
    }
    if (replay) {
      const step = replay[state.steps];
      return step ? [perform(step[0], step[1])] : ["Wait"];
    }
    if (state.resize !== null)
      return [perform(campaign === "carousel-mobile" ? "check-mobile" : "check-size", 0)];
    if (campaign === "carousel-mobile") return state.steps ? ["Wait"] : [perform("size", 2)];
    if (campaign === "carousel-gap") return state.steps ? ["Wait"] : [perform("gap-scroll", 0)];
    if (campaign === "alert-focus") return state.steps ? ["Wait"] : [perform("dismiss-alert", 0)];
    if (campaign === "headline-focus") return state.steps ? ["Wait"] : [perform("headline-end", 0)];
    if (campaign === "countdown-deadline")
      return state.steps ? ["Wait"] : [perform("countdown-deadline", 0)];
    if (campaign === "carousel-hidden")
      return state.steps ? ["Wait"] : [perform("show-carousel-tab", 0)];
    if (campaign === "carousel-autoplay") {
      return [
        perform("hover-and-focus", 0),
        perform("focus-and-hover", 0),
        perform("manual-pause", 0),
      ];
    }
    if (campaign === "carousel-resize") {
      return [
        perform("size", 1),
        perform("size", 2),
        perform("size", 0),
        perform("carousel-step", 1),
        perform("carousel-scroll", 3),
      ];
    }
    if (campaign === "carousel-rtl") {
      return [
        perform("carousel-step", 11),
        perform("carousel-scroll", 11),
        perform("carousel-scroll", 14),
      ];
    }
    if (state.opener !== null) {
      return state.opener === 3
        ? [perform("gallery-close", 0)]
        : [perform("gallery-step", 0), perform("gallery-step", 1), perform("gallery-close", 0)];
    }
    const choices = [
      perform("nested-anchor", 0),
      ...Array.from({ length: state.innerVisible ? 8 : 4 }, (_, index) =>
        perform("tabs-key", index),
      ),
      ...Array.from({ length: 4 }, (_, index) => perform("gallery-open", index)),
      ...Array.from({ length: state.openHotspots }, (_, index) => perform("hotspot", index)),
      perform("countdown-pause", 0),
    ];
    if (state.headline) choices.push(perform("headline-pause", 0));
    return choices;
  });
}
