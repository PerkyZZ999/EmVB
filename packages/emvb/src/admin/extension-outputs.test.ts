import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import {
  EXTENSION_OUTPUT_PENDING,
  extensionOutputKey,
  renderPage,
  emptyDesign,
} from "../core/index.ts";
import {
  EXTENSION_OUTPUTS_DEBOUNCE_MS,
  EXTENSION_OUTPUTS_RETRY_MS,
  extensionNodesIn,
  fetchExtensionOutputs,
  useExtensionOutputs,
} from "./extension-outputs.ts";

// W-1086: the admin asks the server for each extension element once.

const layout = {
  schemaVersion: 18,
  root: {
    id: "root0001",
    type: "container",
    props: {},
    children: [
      { id: "a0000001", type: "ext:kit/tile", props: { b: 1, a: 2 } },
      { id: "a0000002", type: "ext:kit/tile", props: { a: 2, b: 1 } },
      {
        id: "c0000001",
        type: "div-block",
        props: {},
        children: [{ id: "a0000003", type: "ext:kit/tile" }],
      },
      { id: "h0000001", type: "heading", props: { text: "x", level: 1 } },
    ],
  },
};

describe("extensionNodesIn (W-1086)", () => {
  test("finds each extension element once by id, type and props, in stored JSON text too", () => {
    expect(extensionNodesIn([layout, JSON.stringify(layout), "{broken"])).toEqual([
      { id: "a0000001", type: "ext:kit/tile", props: { b: 1, a: 2 } },
      { id: "a0000002", type: "ext:kit/tile", props: { a: 2, b: 1 } },
      { id: "a0000003", type: "ext:kit/tile" },
    ]);
  });
  test("an element's stored child count is asked about, since render() is told it (#57)", () => {
    const withChildren = {
      schemaVersion: 18,
      root: {
        id: "root0001",
        type: "container",
        props: {},
        children: [
          {
            id: "card0001",
            type: "ext:kit/card",
            props: {},
            children: [
              { id: "text0001", type: "text", props: { text: "a" } },
              { id: "text0002", type: "text", props: { text: "b" } },
            ],
          },
          { id: "card0002", type: "ext:kit/card", props: {}, children: [] },
        ],
      },
    };
    const nodes = extensionNodesIn([withChildren]);
    expect(nodes).toEqual([
      { id: "card0001", type: "ext:kit/card", props: {}, childCount: 2 },
      { id: "card0002", type: "ext:kit/card", props: {} },
    ]);
    expect(new Set(nodes.map(extensionOutputKey)).size).toBe(2);
  });
  test("fetchExtensionOutputs asks for the mode it is given, public by default (#56)", async () => {
    const bodies: { mode?: string }[] = [];
    const fetcher = (async (_path: string, init?: { body?: string }) => {
      bodies.push(JSON.parse(init?.body ?? "{}"));
      return new Response(JSON.stringify({ data: { outputs: [] } }), {
        headers: { "content-type": "application/json" },
      });
    }) as never;
    await fetchExtensionOutputs(fetcher, [{ type: "ext:kit/tile" }]);
    await fetchExtensionOutputs(fetcher, [{ type: "ext:kit/tile" }], undefined, "editor");
    expect(bodies.map((b) => b.mode)).toEqual(["public", "editor"]);
  });
  test("two elements with the same props are two (#59), and the key ignores prop order", () => {
    const keys = extensionNodesIn([layout]).map(extensionOutputKey);
    expect(keys).toHaveLength(3);
    expect(new Set(keys).size).toBe(3);
    const props = { id: "x0000001", type: "ext:kit/tile" };
    expect(extensionOutputKey({ ...props, props: { b: 1, a: 2 } })).toBe(
      extensionOutputKey({ ...props, props: { a: 2, b: 1 } }),
    );
  });
  test("a page of 1,150 identical elements asks for 1,000 of them, 100 per request", async () => {
    const children = Array.from({ length: 1150 }, (_, i) => ({
      id: `e${String(i).padStart(7, "0")}`,
      type: "ext:kit/tile",
      props: { text: "same" },
    }));
    const page = { schemaVersion: 18, root: { id: "root0001", type: "container", children } };
    const nodes = extensionNodesIn([page]);
    expect(nodes).toHaveLength(1000);
    const sizes: number[] = [];
    const fetcher = (async (_path: string, init?: { body?: string }) => {
      const body = JSON.parse(init?.body ?? "{}") as { nodes: { id?: string; type: string }[] };
      sizes.push(body.nodes.length);
      const outputs = body.nodes.map((n) => ({ key: extensionOutputKey(n), nodes: [] }));
      return new Response(JSON.stringify({ data: { outputs } }), {
        headers: { "content-type": "application/json" },
      });
    }) as never;
    const answered = new Set<string>();
    await fetchExtensionOutputs(fetcher, nodes, answered);
    expect(sizes).toEqual(Array.from({ length: 10 }, () => 100));
    expect(answered.size).toBe(1000);
  });

  test("fetchExtensionOutputs keeps array answers and drops a failed batch", async () => {
    const calls: unknown[] = [];
    const fetcher = (async (_path: string, init?: { body?: string }) => {
      calls.push(JSON.parse(init?.body ?? "{}"));
      return new Response(
        JSON.stringify({
          data: {
            outputs: [
              { key: "k1", nodes: [{ id: "x" }] },
              { key: "k2", nodes: null },
            ],
          },
        }),
        { headers: { "content-type": "application/json" } },
      );
    }) as never;
    const got = await fetchExtensionOutputs(fetcher, [{ type: "ext:kit/tile" }]);
    expect([...got.keys()]).toEqual(["k1"]);
    expect(calls).toHaveLength(1);
    const failing = (async () => new Response("no", { status: 500 })) as never;
    expect((await fetchExtensionOutputs(failing, [{ type: "ext:kit/tile" }])).size).toBe(0);
  });
});

describe("useExtensionOutputs (W-1086)", () => {
  let root: Root | undefined;
  const realSetTimeout = globalThis.setTimeout;
  const realClearTimeout = globalThis.clearTimeout;
  type Entry = { id: number; at: number; fn: () => void };
  let now = 0;
  let nextTimerId = 1;
  let timers: Entry[] = [];

  beforeEach(() => {
    now = 0;
    nextTimerId = 1;
    timers = [];
    globalThis.setTimeout = ((fn: (...args: unknown[]) => void, ms = 0, ...args: unknown[]) => {
      const id = nextTimerId++;
      const delay = Number.isFinite(Number(ms)) ? Math.max(0, Number(ms)) : 0;
      timers.push({ id, at: now + delay, fn: () => fn(...args) });
      // Node's timer shape: under --no-isolate another file's socket may call .unref() on it.
      const handle = {
        unref: () => handle,
        ref: () => handle,
        hasRef: () => false,
        [Symbol.toPrimitive]: () => id,
      };
      return handle as unknown as ReturnType<typeof setTimeout>;
    }) as typeof setTimeout;
    globalThis.clearTimeout = ((id: ReturnType<typeof setTimeout> | undefined) => {
      timers = timers.filter((t) => t.id !== Number(id));
    }) as typeof clearTimeout;
  });

  afterEach(async () => {
    await act(async () => root?.unmount());
    root = undefined;
    timers = [];
    globalThis.setTimeout = realSetTimeout;
    globalThis.clearTimeout = realClearTimeout;
  });

  const advance = async (ms: number) => {
    const target = now + ms;
    await act(async () => {
      for (;;) {
        timers.sort((a, b) => a.at - b.at || a.id - b.id);
        const next = timers[0];
        if (!next || next.at > target) break;
        timers.shift();
        now = next.at;
        next.fn();
        // Flush async fetch + React state updates before checking newly scheduled timers.
        // oxlint-disable-next-line no-await-in-loop -- step through virtual clock
        await Promise.resolve();
        // oxlint-disable-next-line no-await-in-loop -- same
        await Promise.resolve();
        // oxlint-disable-next-line no-await-in-loop -- same
        await Promise.resolve();
      }
      now = target;
    });
  };

  const tile = (text: string) => ({ id: "a0000001", type: "ext:kit/tile", props: { text } });
  const pageWith = (...children: unknown[]) => ({
    schemaVersion: 18,
    root: { id: "root0001", type: "container", props: {}, children },
  });
  const keyOf = (text: string, id = "a0000001", mode: "editor" | "public" = "editor") =>
    extensionOutputKey({ id, type: "ext:kit/tile", props: { text }, mode });

  /** Mounts the hook; returns a way to change the layout and the latest outputs. */
  async function mountHook(fetcher: unknown, first: unknown, mode?: "editor" | "public") {
    let latest: ReadonlyMap<string, unknown> = new Map();
    const Probe = (props: { layout: unknown }) => {
      latest = useExtensionOutputs(props.layout, fetcher as never, mode);
      return null;
    };
    const host = document.createElement("div");
    root = createRoot(host);
    const created = root;
    await act(async () => created.render(createElement(Probe, { layout: first })));
    return {
      set: (next: unknown) =>
        act(async () => created.render(createElement(Probe, { layout: next }))),
      outputs: () =>
        [...latest].filter(([, value]) => value !== EXTENSION_OUTPUT_PENDING).map(([k]) => k),
      pending: () =>
        [...latest].filter(([, value]) => value === EXTENSION_OUTPUT_PENDING).map(([k]) => k),
      latest: () => latest,
    };
  }
  const settle = () => advance(EXTENSION_OUTPUTS_DEBOUNCE_MS + 80);

  /** A fetcher that answers each asked element, or fails while `failing` is set. */
  function server() {
    const asked: string[][] = [];
    const modes: string[] = [];
    const state = { failing: false, empty: false };
    const fetcher = async (_path: string, init?: { body?: string }) => {
      const body = JSON.parse(init?.body ?? "{}") as {
        mode?: string;
        nodes: { id?: string; type: string; props?: unknown }[];
      };
      asked.push(body.nodes.map((n) => JSON.stringify(n.props)));
      modes.push(body.mode ?? "");
      if (state.failing) return new Response("down", { status: 503 });
      const outputs = body.nodes.map((n) => ({
        key: extensionOutputKey({ ...n, mode: body.mode }),
        nodes: state.empty
          ? undefined
          : [{ id: "h0000001", type: "heading", props: { text: "x", level: 2 } }],
      }));
      return new Response(JSON.stringify({ data: { outputs } }), {
        headers: { "content-type": "application/json" },
      });
    };
    return { fetcher, asked, modes, state };
  }

  test("prop edits are asked for once they pause", async () => {
    const { fetcher, asked } = server();
    const hook = await mountHook(fetcher, pageWith(tile("a")));
    // oxlint-disable-next-line no-await-in-loop -- keystrokes, one after another
    for (const text of ["ab", "abc", "abcd"]) {
      // Simulate fast keystrokes (10 ms apart): 0 ms debounce fires, 300 ms debounce waits.
      // oxlint-disable-next-line no-await-in-loop -- keystrokes, one after another
      await advance(10);
      // oxlint-disable-next-line no-await-in-loop -- keystrokes, one after another
      await hook.set(pageWith(tile(text)));
    }
    await settle();
    expect(asked).toEqual([['{"text":"abcd"}']]);
    expect(hook.outputs()).toEqual([keyOf("abcd")]);
  });

  test("a failed request is asked again", async () => {
    const { fetcher, asked, state } = server();
    state.failing = true;
    const hook = await mountHook(fetcher, pageWith(tile("a")));
    await settle();
    expect(hook.outputs()).toEqual([]);
    state.failing = false;
    await advance(EXTENSION_OUTPUTS_RETRY_MS);
    await settle();
    expect(asked).toEqual([['{"text":"a"}'], ['{"text":"a"}']]);
    expect(hook.outputs()).toEqual([keyOf("a")]);
  });

  test("outputs of elements no longer on the page are dropped", async () => {
    const { fetcher } = server();
    const hook = await mountHook(fetcher, pageWith(tile("a")));
    await settle();
    await hook.set(pageWith(tile("b")));
    await settle();
    expect(hook.outputs()).toEqual([keyOf("b")]);
  });
  test("the canvas asks for editor outputs, a preview for public ones (#56)", async () => {
    const canvas = server();
    const hook = await mountHook(canvas.fetcher, pageWith(tile("a")));
    await settle();
    expect(canvas.modes).toEqual(["editor"]);
    expect(hook.outputs()).toEqual([keyOf("a")]);
    await act(async () => root?.unmount());
    const preview = server();
    const publicHook = await mountHook(preview.fetcher, pageWith(tile("a")), "public");
    await settle();
    expect(preview.modes).toEqual(["public"]);
    expect(publicHook.outputs()).toEqual([keyOf("a", undefined, "public")]);
    expect(keyOf("a")).not.toBe(keyOf("a", undefined, "public"));
  });
  test("two identical elements are asked for twice; a pasted copy asks for its own only (#59)", async () => {
    const { fetcher, asked } = server();
    const hook = await mountHook(fetcher, pageWith(tile("a"), { ...tile("a"), id: "a0000002" }));
    await settle();
    expect(asked).toEqual([['{"text":"a"}', '{"text":"a"}']]);
    expect(hook.outputs()).toEqual([keyOf("a"), keyOf("a", "a0000002")]);
    // A paste: the same props under a new id. Only that element is asked about.
    await hook.set(
      pageWith(tile("a"), { ...tile("a"), id: "a0000002" }, { ...tile("a"), id: "a0000003" }),
    );
    await settle();
    expect(asked).toHaveLength(2);
    expect(asked[1]).toEqual(['{"text":"a"}']);
    expect(hook.outputs()).toEqual([keyOf("a"), keyOf("a", "a0000002"), keyOf("a", "a0000003")]);
  });

  test("W1184-1: an element not answered yet is pending, drawn as a loading box", async () => {
    const { fetcher } = server();
    const hook = await mountHook(fetcher, pageWith(tile("a")));
    expect(hook.pending()).toEqual([keyOf("a")]);
    const draw = () =>
      renderPage(pageWith(tile("a")) as never, emptyDesign(), {
        mode: "editor",
        extensionOutputs: hook.latest(),
      });
    const pending = draw();
    expect(pending.html).toContain('class="emvb-ext-pending"');
    expect(pending.html).toContain('aria-busy="true"');
    expect(pending.html).not.toContain("Missing extension");
    expect(pending.css).toContain(".emvb-ext-pending");
    await settle();
    expect(hook.pending()).toEqual([]);
    expect(hook.outputs()).toEqual([keyOf("a")]);
    // Answered: the box and its CSS are gone.
    expect(draw().css).not.toContain("emvb-ext-pending");
  });

  test("W1184-1: an element the server has no output for is missing", async () => {
    const empty = server();
    empty.state.empty = true;
    const hook = await mountHook(empty.fetcher, pageWith(tile("a")));
    await settle();
    expect(hook.latest().size).toBe(0);
  });

  test("W1184-1: an element whose requests are given up on is missing", async () => {
    const down = server();
    down.state.failing = true;
    const failing = await mountHook(down.fetcher, pageWith(tile("a")));
    await settle();
    // Still retrying: still pending.
    expect(failing.pending()).toEqual([keyOf("a")]);
    // oxlint-disable-next-line no-await-in-loop -- retries, one after another
    for (let n = 1; n <= 3; n++) {
      // oxlint-disable-next-line no-await-in-loop -- retries, one after another
      await advance(EXTENSION_OUTPUTS_RETRY_MS * n);
      // oxlint-disable-next-line no-await-in-loop -- retries, one after another
      await settle();
    }
    expect(down.asked).toHaveLength(4);
    expect(failing.latest().size).toBe(0);
    // Three retries at 1 s, 2 s and 3 s.
  }, 10_000);
});
