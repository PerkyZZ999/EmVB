import { beforeAll, describe, expect, test } from "bun:test";
import { hasWebGL2, planRendering, probeWorker } from "./worker.ts";

const env = { hasWorker: true, hasOffscreenCanvas: true, canTransfer: true };

type Reply = "ok" | "error" | "silent" | "no-webgl2";

// The probe hands the worker a canvas and a pixel; the test runtime has neither.
beforeAll(() => {
  const g = globalThis as Record<string, unknown>;
  g["OffscreenCanvas"] ??= class {
    constructor(
      public width: number,
      public height: number,
    ) {}
  };
  g["ImageData"] ??= class {
    constructor(
      public width: number,
      public height: number,
    ) {}
  };
});

/** Answers like photocn's worker: `init` is ok only with a WebGL 2 context in the worker. */
class FakeWorker extends EventTarget {
  terminated = false;
  received: { msg: { type: string; reqId: number; canvas?: unknown }; transfer: unknown[] }[] = [];
  constructor(private reply: Reply) {
    super();
  }
  postMessage(msg: { type: string; reqId: number; canvas?: unknown }, transfer: unknown[] = []) {
    this.received.push({ msg, transfer });
    queueMicrotask(() => {
      if (this.reply === "ok")
        this.dispatchEvent(new MessageEvent("message", { data: { type: "ok", reqId: msg.reqId } }));
      if (this.reply === "no-webgl2")
        this.dispatchEvent(
          new MessageEvent("message", {
            data: {
              type: "error",
              reqId: msg.reqId,
              error: { name: "Error", message: "webgl2 not available in worker context" },
            },
          }),
        );
      if (this.reply === "error") this.dispatchEvent(new Event("error"));
    });
  }
  terminate() {
    this.terminated = true;
  }
}

const spawner = (reply: Reply) => () => new FakeWorker(reply) as unknown as Worker;

describe("probeWorker", () => {
  test("resolves true when the worker answers", async () => {
    expect(await probeWorker(spawner("ok"))).toBe(true);
  });
  test("reports a load error", async () => {
    expect(await probeWorker(spawner("error"))).toBe("Worker failed to load");
  });
  test("reports a throwing constructor (CSP block)", async () => {
    const r = await probeWorker(() => {
      throw new Error("blocked by CSP");
    });
    expect(r).toBe("Worker blocked: blocked by CSP");
  });
  test("times out", async () => {
    expect(await probeWorker(spawner("silent"), 10)).toBe("Worker did not start in time");
  });
  test("asks the worker to start a renderer on a transferred canvas (W1172-2)", async () => {
    const worker = new FakeWorker("ok");
    await probeWorker(() => worker as unknown as Worker);
    const [sent] = worker.received;
    expect(sent?.msg.type).toBe("init");
    expect(sent?.transfer).toEqual([sent?.msg.canvas]);
    expect(worker.terminated).toBe(true);
  });
  test("reports a worker that starts but has no WebGL 2 (W1172-2)", async () => {
    expect(await probeWorker(spawner("no-webgl2"))).toBe(
      "Worker can't render: webgl2 not available in worker context",
    );
  });
});

describe("planRendering", () => {
  test("uses the worker when it starts", async () => {
    const spawn = spawner("ok");
    expect(await planRendering({ env, spawn })).toEqual({
      renderMode: "worker",
      spawnWorker: spawn,
    });
  });
  test("falls back to the main thread when the worker fails", async () => {
    expect(await planRendering({ env, spawn: spawner("error") })).toEqual({
      renderMode: "main",
      reason: "Worker failed to load",
    });
  });
  test("falls back to the main thread when the worker has no WebGL 2 (W1172-2)", async () => {
    expect((await planRendering({ env, spawn: spawner("no-webgl2") })).renderMode).toBe("main");
  });
  test("falls back without OffscreenCanvas", async () => {
    const plan = await planRendering({
      env: { ...env, hasOffscreenCanvas: false },
      spawn: spawner("ok"),
    });
    expect(plan.renderMode).toBe("main");
  });
  test("can be forced to the main thread", async () => {
    expect((await planRendering({ force: "main" })).renderMode).toBe("main");
  });
});

describe("hasWebGL2", () => {
  test("is false when the canvas has no webgl2 context", () => {
    const doc = { createElement: () => ({ getContext: () => null }) } as unknown as Document;
    expect(hasWebGL2(doc)).toBe(false);
  });
  test("is false when getContext throws", () => {
    const doc = {
      createElement: () => ({
        getContext: () => {
          throw new Error("no");
        },
      }),
    } as unknown as Document;
    expect(hasWebGL2(doc)).toBe(false);
  });
  test("is true with a context", () => {
    const doc = { createElement: () => ({ getContext: () => ({}) }) } as unknown as Document;
    expect(hasWebGL2(doc)).toBe(true);
  });
});
