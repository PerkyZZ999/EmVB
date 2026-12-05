/**
 * W-1184: the open campaigns' Bombadil specification (runs in the browser). Bombadil explores with
 * its own clicks, typing, keys and scrolling; these properties hold on any page it reaches:
 *
 * - noUncaughtExceptions, noUnhandledPromiseRejections (Bombadil's own)
 * - noServerErrors: no response of 500 or more, in the page or the canvas
 * - editorStaysUp: on the editor, the editor and its canvas stay mounted (no crash, no blank)
 * - noInjectedScript: a typed payload never runs (adversarial)
 * - extensionsRender: every extension element renders, never as the missing placeholder
 * - focusOnVisibleControl: keyboard focus is never on a hidden or aria-hidden element
 *
 * Every state also extracts the console errors and failed requests, for the findings report.
 */
import { always } from "@antithesishq/bombadil";
import {
  actions,
  extract,
  registerCustomAction,
  weighted,
  type ActionTemplate,
} from "@antithesishq/bombadil/browser";
import {
  back,
  clicks,
  forward,
  inputs,
  reload,
  scroll,
} from "@antithesishq/bombadil/browser/defaults/actions";
import type { Campaign } from "./campaigns.ts";

export {
  noUncaughtExceptions,
  noUnhandledPromiseRejections,
} from "@antithesishq/bombadil/browser/defaults/properties";

/** Typed into whatever field has focus: markup, script, prototype keys, bidi, oversized. */
export const PAYLOADS = [
  `<img src=x onerror="top.emvbInjected=1">`,
  `"><svg onload=top.emvbInjected=1>`,
  `</style><script>top.emvbInjected=1</script>`,
  `javascript:top.emvbInjected=1`,
  `{"__proto__":{"emvbPolluted":1}}`,
  `‮gnp.exe‬ مرحبا שלום`,
  `${"W".repeat(5000)}`,
  `x}body{display:none}`,
];

const KEYS = { tab: 9, enter: 13, escape: 27, space: 32, left: 37, up: 38, right: 39, down: 40 };

function canvasDocument(document: Document) {
  return document.querySelector<HTMLIFrameElement>("iframe[data-emvb-canvas]")?.contentDocument;
}

const typePayload = registerCustomAction(
  "type-payload",
  async (document, _window, _operation: string, index: number) => {
    const field = document.activeElement as HTMLInputElement | HTMLTextAreaElement | HTMLElement;
    const text = PAYLOADS[index % PAYLOADS.length] ?? "";
    if (field instanceof HTMLInputElement || field instanceof HTMLTextAreaElement) {
      // React reads the value through the prototype's setter, then the input event.
      const proto = Object.getPrototypeOf(field) as object;
      Object.getOwnPropertyDescriptor(proto, "value")?.set?.call(field, text);
      field.dispatchEvent(new Event("input", { bubbles: true }));
      field.dispatchEvent(new Event("change", { bubbles: true }));
    } else if (field?.isContentEditable) {
      document.execCommand("insertText", false, text);
    }
    await new Promise((resolve) => setTimeout(resolve, 50));
  },
);

type Seen = {
  console: string[];
  failed: string[];
  editor: boolean;
  /** On the campaign's own pages (EmVB's admin, or the published fixture). */
  home: boolean;
  url: string;
  mountedFor: number;
  injected: boolean;
  missingExtensions: string[];
  hiddenFocus: string | null;
};

function failedRequests(window: Window): string[] {
  return (window.performance.getEntriesByType("resource") as PerformanceResourceTiming[])
    .filter((e) => (e.responseStatus ?? 0) >= 500)
    .map((e) => `${e.responseStatus} ${e.name}`);
}

function describe(element: Element) {
  return `${element.tagName.toLowerCase()}${element.id ? `#${element.id}` : ""}.${[...element.classList].join(".")}`;
}

/** The focused element when it is hidden from people: not drawn, or aria-hidden, or inert. */
function hiddenFocus(document: Document): string | null {
  const active = document.activeElement;
  if (!active || active === document.body || active === document.documentElement) return null;
  if (active.tagName === "IFRAME") return null;
  const hidden =
    active.getClientRects().length === 0 ||
    active.closest('[aria-hidden="true"], [inert], [hidden]') !== null;
  return hidden ? describe(active) : null;
}

const seen = extract((state): Seen => {
  const { document, window } = state;
  const editor = window.location.pathname.includes("/plugins/emvb/editor");
  const canvas = canvasDocument(document);
  const mounted = !!document.querySelector("[data-emvb-editor]") && !!canvas?.body;
  const top = window as Window & { emvbInjected?: unknown; emvbMissingSince?: number };
  const missing = [...(canvas?.querySelectorAll(".emvb-ext-missing") ?? [])].map(
    (el) => el.getAttribute("data-emvb-ext") ?? "?",
  );
  // W1184-1: the canvas shows every extension element as missing until the server's outputs
  // arrive (about 0.15 s after it mounts, 0.3 s after an insert); only a placeholder that stays
  // breaks the property.
  if (missing.length === 0) delete top.emvbMissingSince;
  else top.emvbMissingSince ??= window.performance.now();
  return {
    console: state.console
      .filter((entry) => entry.level === "error")
      .map((entry) => JSON.stringify(entry.args).slice(0, 500))
      .slice(-20),
    failed: [
      ...failedRequests(window),
      ...(canvas?.defaultView ? failedRequests(canvas.defaultView) : []),
    ].slice(-20),
    editor,
    home: /^\/(_emdash\/admin\/plugins\/emvb\/|bombadil-widgets)/.test(window.location.pathname),
    url: window.location.href,
    // How long the page has been loaded with the editor missing (0 when it is there).
    mountedFor: editor && !mounted ? window.performance.now() : 0,
    injected:
      top.emvbInjected !== undefined ||
      ({} as Record<string, unknown>)["emvbPolluted"] !== undefined,
    missingExtensions:
      missing.length > 0 && window.performance.now() - (top.emvbMissingSince ?? 0) > 3000
        ? missing
        : [],
    hiddenFocus: hiddenFocus(document),
  };
});

// Elsewhere on the demo site (its home page, a blog post) Bombadil only goes back.
const here = (check: (now: Seen) => boolean) =>
  always(() => !seen.current.home || check(seen.current));
export const noServerErrors = here((now) => now.failed.length === 0);
// A fresh editor takes a few seconds to mount; 15 s with nothing is a crash or a blank page.
export const editorStaysUp = here((now) => now.mountedFor < 15_000);
export const noInjectedScript = always(() => !seen.current.injected);
export const extensionsRender = here((now) => now.missingExtensions.length === 0);
export const focusOnVisibleControl = here((now) => now.hiddenFocus === null);

const key = (code: number): ActionTemplate => ({ PressKey: { code } });

function explorer(campaign: Campaign) {
  if (campaign === "keyboard") {
    return weighted([
      [6, actions(() => [key(KEYS.tab)])],
      [3, actions(() => [key(KEYS.enter), key(KEYS.space)])],
      [2, actions(() => [key(KEYS.left), key(KEYS.right), key(KEYS.up), key(KEYS.down)])],
      [1, actions(() => [key(KEYS.escape)])],
      [1, scroll],
      [1, actions(() => ["Wait"])],
    ]);
  }
  const explore: [number, ActionTemplate | ReturnType<typeof actions>][] = [
    [8, clicks],
    [3, inputs],
    [2, scroll],
    [1, actions(() => [key(KEYS.escape), key(KEYS.tab), key(KEYS.enter)])],
    // Always something to do: a page with nothing clickable (a dialog closing, a load) waits.
    [1, actions(() => ["Wait"])],
  ];
  if (campaign === "adversarial")
    explore.push(
      [4, actions(() => PAYLOADS.map((_, index) => typePayload("type-payload", index)))],
      [1, forward],
      [1, reload],
    );
  // Exit or a page link leaves for the EmVB admin pages; Back returns to the editor.
  explore.push([1, back]);
  return weighted(explore);
}

/** The campaign's actions on its own pages; elsewhere, Back. */
export function openActions(campaign: Campaign) {
  const own = explorer(campaign);
  return actions(() => (seen.current.home ? own.generate() : ["Back"]));
}
