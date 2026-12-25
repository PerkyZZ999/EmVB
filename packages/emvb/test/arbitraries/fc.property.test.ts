import { afterEach, describe, expect, test } from "bun:test";
import * as fc from "fast-check";
import { fcParams, replayCommand } from "./fc.ts";

/** W-1160: fast-check works under `bun test`, and the run settings and failure report do what they say. */

const saved = { ...process.env };
afterEach(() => {
  for (const key of ["EMVB_FC_SEED", "EMVB_FC_RUNS", "EMVB_FC_PATH"]) {
    if (saved[key] === undefined) delete process.env[key];
    else process.env[key] = saved[key];
  }
});

/** The error `fc.assert` throws for a property that fails on any integer above 1000. */
async function failure(): Promise<Error> {
  try {
    await fc.assert(
      fc.property(fc.integer(), (n) => n <= 1000),
      fcParams({ numRuns: 1000 }),
    );
  } catch (error) {
    return error as Error;
  }
  throw new Error("the property did not fail");
}

describe("fcParams (W-1160)", () => {
  test("runs EMVB_FC_RUNS times, 100 by default", async () => {
    delete process.env["EMVB_FC_RUNS"];
    expect(fcParams().numRuns).toBe(100);
    process.env["EMVB_FC_RUNS"] = "250";
    let runs = 0;
    await fc.assert(
      fc.asyncProperty(fc.nat(), () => {
        runs++;
      }),
      fcParams(),
    );
    expect(runs).toBe(250);
    expect(fcParams({ numRuns: 7 }).numRuns).toBe(7);
  });

  test("EMVB_FC_SEED makes a run repeat exactly", async () => {
    process.env["EMVB_FC_SEED"] = "-123456";
    const first = await fc.sample(fc.integer(), { ...fcParams(), numRuns: 20 });
    const again = await fc.sample(fc.integer(), { ...fcParams(), numRuns: 20 });
    expect(fcParams().seed).toBe(-123456);
    expect(again).toEqual(first);
  });

  test("a failure prints seed, path, the shrunk counterexample and a replay command", async () => {
    process.env["EMVB_FC_SEED"] = "42";
    const error = await failure();
    // Shrinking works under bun: the smallest failing integer.
    expect(error.message).toContain("Counterexample: [1001]");
    expect(error.message).toContain("seed: 42");
    const replay = /Replay: (EMVB_FC_SEED=(-?\d+) EMVB_FC_PATH=(\S+) bun test (\S+))/.exec(
      error.message,
    );
    expect(replay?.[2]).toBe("42");
    expect(replay?.[4]?.endsWith("fc.property.test.ts")).toBe(true);

    // The printed seed and path replay the shrunk counterexample on the first run.
    process.env["EMVB_FC_PATH"] = replay?.[3] ?? "";
    const seen: number[] = [];
    try {
      await fc.assert(
        fc.asyncProperty(fc.integer(), (n) => {
          seen.push(n);
          return n <= 1000;
        }),
        fcParams({ numRuns: 1000 }),
      );
    } catch {
      // expected
    }
    expect(seen[0]).toBe(1001);
  });

  test("without EMVB_FC_SEED the seed is random, and still printed", async () => {
    delete process.env["EMVB_FC_SEED"];
    expect(fcParams().seed).toBeUndefined();
    expect((await failure()).message).toMatch(
      /Replay: EMVB_FC_SEED=-?\d+ EMVB_FC_PATH=\S+ bun test /,
    );
  });

  test("replayCommand leaves the path out when there is none", () => {
    expect(replayCommand({ seed: 5, counterexamplePath: null }, "a.test.ts")).toBe(
      "EMVB_FC_SEED=5 bun test a.test.ts",
    );
  });
});

describe("fast-check under bun test (W-1160)", () => {
  test("async properties run and their failures are reported", async () => {
    let error: Error | undefined;
    try {
      await fc.assert(
        fc.asyncProperty(fc.integer({ min: 0, max: 100 }), async (n) => {
          await Promise.resolve();
          return n < 50;
        }),
        fcParams({ seed: 1 }),
      );
    } catch (e) {
      error = e as Error;
    }
    expect(error?.message).toContain("Counterexample: [50]");
    expect(error?.message).toContain("Replay: EMVB_FC_SEED=1 ");
  });

  test("fc.scheduler finds the interleaving that loses an update", async () => {
    // Two read-modify-write increments of one counter; some orders lose one.
    let error: Error | undefined;
    try {
      await fc.assert(
        fc.asyncProperty(fc.scheduler(), async (s) => {
          let stored = 0;
          const read = s.scheduleFunction(async () => stored);
          const write = s.scheduleFunction(async (v: number) => {
            stored = v;
          });
          const increment = async () => write((await read()) + 1);
          const both = Promise.all([increment(), increment()]);
          await s.waitIdle();
          await both;
          return stored === 2;
        }),
        fcParams({ seed: 7 }),
      );
    } catch (e) {
      error = e as Error;
    }
    expect(error?.message).toContain("Property failed");
    expect(error?.message).toContain("Replay:");
  });

  test("fc.commands with modelRun finds a model mismatch and shrinks the sequence", async () => {
    // A stack that silently drops a push once it holds 3 items.
    class Push implements fc.Command<{ n: number }, { items: number[] }> {
      constructor(readonly v: number) {}
      check = () => true;
      run(m: { n: number }, r: { items: number[] }) {
        m.n++;
        if (r.items.length < 3) r.items.push(this.v);
        expect(r.items.length).toBe(m.n);
      }
      toString = () => `push(${this.v})`;
    }
    class Pop implements fc.Command<{ n: number }, { items: number[] }> {
      check = (m: Readonly<{ n: number }>) => m.n > 0;
      run(m: { n: number }, r: { items: number[] }) {
        m.n--;
        r.items.pop();
        expect(r.items.length).toBe(m.n);
      }
      toString = () => "pop";
    }
    let error: Error | undefined;
    try {
      await fc.assert(
        fc.asyncProperty(
          fc.commands([fc.nat(9).map((v) => new Push(v)), fc.constant(new Pop())]),
          (cmds) => {
            fc.modelRun(() => ({ model: { n: 0 }, real: { items: [] as number[] } }), cmds);
          },
        ),
        fcParams({ seed: 3 }),
      );
    } catch (e) {
      error = e as Error;
    }
    // Shrunk to the shortest sequence: four pushes.
    expect(error?.message).toContain("Counterexample: [push(0),push(0),push(0),push(0) ");
  });
});
