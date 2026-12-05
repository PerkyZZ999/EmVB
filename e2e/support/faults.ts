import type { BrowserContext, Page, Request, Route } from "@playwright/test";

/**
 * W-1169: network faults for e2e specs, on top of Playwright routing. Every fault is deterministic:
 * a held request waits for `release()` (a barrier), never for a timer.
 *
 * What a request gets:
 * - `"pass"`: the real server answers.
 * - `"abort"`: the connection fails before the server sees it (offline, DNS, refused).
 * - `"lost"`: the server handles it, then the connection drops before the answer arrives.
 * - `"truncated"`: the server handles it; its answer stops halfway through the body.
 * - `"twice"`: delivered twice (a proxy or browser retry); the second answer arrives.
 * - `{ status }`: an error answer; with `stored: true` the server handled the request first (a
 *   5xx from a step after the write, or a proxy that timed out on a slow answer).
 * - `{ json }`: a stand-in answer the server never sees.
 */
export type Reply =
  | "pass"
  | "abort"
  | "lost"
  | "truncated"
  | "twice"
  | { status: number; message?: string; code?: string; stored?: boolean }
  | { json: unknown; status?: number };

/** A reply, optionally held until `release()` lets it go. */
export type Step = Reply | { hold: true; reply: Reply };

export type Faults = {
  /** The requests seen so far, in order. */
  readonly requests: Request[];
  /** Resolves once the `n`th request (1-based, default the next one) has arrived. */
  arrived(n?: number): Promise<Request>;
  /** Lets the next held request (or the `n`th held one, 1-based) go on to its reply. */
  release(n?: number): void;
  /** Removes the route; held requests are released first. */
  off(): Promise<void>;
};

type Resolvers<T> = ReturnType<typeof Promise.withResolvers<T>>;

export const busy = (message = "Try saving again.") =>
  ({ status: 503, code: "BUSY", message }) as const;

async function answer(route: Route, reply: Reply) {
  if (reply === "pass") return route.fallback();
  if (reply === "abort") return route.abort("internetdisconnected");
  if (reply === "lost") {
    await route.fetch();
    return route.abort("connectionreset");
  }
  if (reply === "truncated") {
    const response = await route.fetch();
    const body = await response.body();
    return route.fulfill({ response, body: body.subarray(0, Math.floor(body.length / 2)) });
  }
  if (reply === "twice") {
    await route.fetch();
    return route.fulfill({ response: await route.fetch() });
  }
  if ("json" in reply) return route.fulfill({ status: reply.status ?? 200, json: reply.json });
  if (reply.stored) await route.fetch();
  return route.fulfill({
    status: reply.status,
    json: { error: { code: reply.code ?? "FAULT", message: reply.message ?? "Injected fault" } },
  });
}

/**
 * Routes `url` on `target` through `plan`: the nth matching request takes `plan[n - 1]` (or
 * `plan(n, request)`); requests past the end of a list pass. `method` limits it to one method.
 */
export async function faults(
  target: Page | BrowserContext,
  url: string,
  plan: readonly Step[] | ((n: number, request: Request) => Step),
  options: { method?: string } = {},
): Promise<Faults> {
  const requests: Request[] = [];
  const waiting = new Map<number, Resolvers<Request>>();
  const gates: Resolvers<void>[] = [];
  const gate = (i: number) => (gates[i] ??= Promise.withResolvers<void>());
  let held = 0;
  let released = 0;
  const handler = async (route: Route) => {
    const request = route.request();
    if (options.method && request.method() !== options.method) return route.fallback();
    requests.push(request);
    const n = requests.length;
    waiting.get(n)?.resolve(request);
    const step = typeof plan === "function" ? plan(n, request) : (plan[n - 1] ?? "pass");
    if (typeof step === "object" && "hold" in step) {
      await gate(held++).promise;
      return answer(route, step.reply);
    }
    return answer(route, step);
  };
  await target.route(url, handler);
  return {
    requests,
    arrived(n = requests.length + 1) {
      const request = requests[n - 1];
      if (request) return Promise.resolve(request);
      const wait = waiting.get(n) ?? Promise.withResolvers<Request>();
      waiting.set(n, wait);
      return wait.promise;
    },
    release(n) {
      gate(n === undefined ? released++ : n - 1).resolve();
    },
    async off() {
      for (let i = 0; i < Math.max(held, gates.length); i++) gate(i).resolve();
      await target.unroute(url, handler);
    },
  };
}
