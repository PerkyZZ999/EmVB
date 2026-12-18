import { GlobalRegistrator } from "@happy-dom/global-registrator";
import { afterAll, afterEach, expect } from "bun:test";
import { clearExtensions } from "../../packages/emvb/src/core/extensions/registry.ts";

// Component tests run against the admin URL shape that plugin pages see in the browser.
// W-850: happy-dom 21 stops loading iframe pages by default (an SSRF guard for untrusted HTML), so
// an iframe got no window; the editor's canvas frame is one. Tests only render EmVB's own markup.
// Stylesheet loading stays off.
const nativeStreams = { ReadableStream, WritableStream, TransformStream };
GlobalRegistrator.register({
  url: "http://127.0.0.1:4411/_emdash/admin/plugins/emvb/pages",
  settings: { enableIframePageLoading: true },
});
// W-1191: EmDash 1.8 reads request bodies with `pipeThrough(new TransformStream())`; Bun's native
// streams refuse happy-dom's TransformStream, so route bodies arrived empty in server tests.
Object.assign(globalThis, nativeStreams);

// Tells React that component tests wrap updates in act().
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

// W-1061: Kumo warns, and screen readers get no name, when a field has no `label`, `aria-label`
// or `aria-labelledby` prop (a wrapping <label> doesn't count for its check). The unit run printed
// 203 of these; now any one fails the test that rendered the field.
// oxlint-disable-next-line no-console -- the preload wraps console.warn on purpose.
const realWarn = console.warn;
// oxlint-disable-next-line no-console -- see above.
console.warn = (...args: unknown[]) => {
  const first = args[0];
  if (typeof first === "string" && /^\[Kumo \w+\]: .* must have an accessible name/.test(first))
    throw new Error(first.split("\n")[0]);
  realWarn(...args);
};

// W-1061: React's act() warnings ("An update to X inside a test was not wrapped in act(...)")
// mean a test checked the page before an update it caused had rendered, so it can pass on stale
// markup. The unit run printed hundreds; now each one is noted and fails the test it happened in,
// once the test ends (throwing inside React's update would break the component under test).
const ACT_WARNING =
  /not wrapped in act\(|not configured to support act\(|act\(async \(\) => \.\.\.\) without await|`act` call was not awaited/;
const actWarnings: string[] = [];
// oxlint-disable-next-line no-console -- the preload wraps console.error on purpose.
const realError = console.error;
// oxlint-disable-next-line no-console -- see above.
console.error = (...args: unknown[]) => {
  const first = args[0];
  if (typeof first === "string" && ACT_WARNING.test(first)) {
    const line = (first.split("\n")[0] ?? first).replace(/\.$/, "");
    actWarnings.push(line.replace(/%s/, String(args[1] ?? "")));
  }
  realError(...args);
};

/** The act() warnings noted since the last call, emptied. */
export function takeActWarnings(): string[] {
  return actWarnings.splice(0);
}

/** Throws when act() warnings were noted since the last check; the preload runs it after each test. */
export function failOnActWarnings(): void {
  const found = takeActWarnings();
  if (found.length > 0)
    throw new Error(
      `React act() warning (W-1061): ${[...new Set(found)].join("; ")}. Wrap the update in act() or await settle() before checking the page.`,
    );
}

afterEach(failOnActWarnings);
// Keep module-level extension registrations from leaking across files under `bun test --no-isolate`.
afterAll(clearExtensions);

// A failing matcher prints its values, and a happy-dom node reaches the whole window and React
// fiber graph: one failed `expect(element).toBeNull()` printed gigabytes and got the desktop
// killed (2026-09-30). So nodes print as a short tag, and the diff matchers, which ignore that
// hook, refuse nodes outright.
const MAX_PRINT = 200;

/** A node as bun prints it in a failure: its markup, cut to a few lines. */
function briefNode(node: Node): string {
  const text = node instanceof Element ? node.outerHTML : `${node.nodeName} ${node.textContent}`;
  return text.length > MAX_PRINT ? `${text.slice(0, MAX_PRINT)}…` : text;
}

Object.defineProperty(Object.getPrototypeOf(Node.prototype) as object, Bun.inspect.custom, {
  configurable: true,
  value(this: unknown) {
    return this instanceof Node ? briefNode(this) : `[${String(this?.constructor.name)}]`;
  },
});

/** Whether a node or the window sits in a value, looking through arrays, plain objects and mocks. */
export function holdsDomNode(value: unknown, seen = new Set<unknown>()): boolean {
  if (value instanceof Node || value === window) return true;
  if (value === null || (typeof value !== "object" && typeof value !== "function")) return false;
  if (seen.has(value)) return false;
  seen.add(value);
  const calls = (value as { mock?: { calls?: unknown } }).mock?.calls;
  if (typeof value === "function") return Array.isArray(calls) && holdsDomNode(calls, seen);
  const proto: unknown = Object.getPrototypeOf(value);
  if (value instanceof Map || value instanceof Set) {
    return [...value.values()].some((item) => holdsDomNode(item, seen));
  }
  if (!Array.isArray(value) && proto !== Object.prototype && proto !== null) return false;
  return Object.values(value).some((item) => holdsDomNode(item, seen));
}

type BuiltIn = (this: unknown, ...args: unknown[]) => unknown;
const matchers = Object.getPrototypeOf(expect(null)) as Record<string, BuiltIn | undefined>;
// Taken before expect.extend below replaces them on the same prototype.
const builtIns = new Map(
  [
    "toEqual",
    "toStrictEqual",
    "toMatchObject",
    "toHaveProperty",
    "toHaveBeenCalledWith",
    "toHaveBeenLastCalledWith",
    "toHaveBeenNthCalledWith",
  ].map((name) => [name, matchers[name]]),
);

function refuseNodes(
  context: { isNot: boolean },
  name: string,
  received: unknown,
  args: unknown[],
) {
  const builtIn = builtIns.get(name);
  if (!builtIn) throw new Error(`bun:test has no ${name} to guard`);
  if (holdsDomNode(received) || args.some((arg) => holdsDomNode(arg))) {
    return {
      pass: context.isNot,
      message: () =>
        `${name} refuses DOM nodes (printing one takes gigabytes). ` +
        "Compare a property such as textContent or outerHTML, or use toBe for identity.",
    };
  }
  try {
    builtIn.apply(context.isNot ? expect(received).not : expect(received), args);
    return { pass: !context.isNot, message: () => `${name} passed` };
  } catch (error) {
    // Bun heads the failure with the matcher's name, so drop the built-in's own heading.
    const detail = error instanceof Error ? error.message : String(error);
    return { pass: context.isNot, message: () => detail.replace(/^expect\(.*\n+/, "") };
  }
}

// Plain methods: bun reads the failure heading, e.g. "toEqual(expected)", from their source.
expect.extend({
  toEqual(received: unknown, expected: unknown) {
    return refuseNodes(this, "toEqual", received, [expected]);
  },
  toStrictEqual(received: unknown, expected: unknown) {
    return refuseNodes(this, "toStrictEqual", received, [expected]);
  },
  toMatchObject(received: unknown, expected: unknown) {
    return refuseNodes(this, "toMatchObject", received, [expected]);
  },
  toHaveProperty(received: unknown, ...expected: unknown[]) {
    return refuseNodes(this, "toHaveProperty", received, expected);
  },
  toHaveBeenCalledWith(received: unknown, ...expected: unknown[]) {
    return refuseNodes(this, "toHaveBeenCalledWith", received, expected);
  },
  toHaveBeenLastCalledWith(received: unknown, ...expected: unknown[]) {
    return refuseNodes(this, "toHaveBeenLastCalledWith", received, expected);
  },
  toHaveBeenNthCalledWith(received: unknown, ...expected: unknown[]) {
    return refuseNodes(this, "toHaveBeenNthCalledWith", received, expected);
  },
});
