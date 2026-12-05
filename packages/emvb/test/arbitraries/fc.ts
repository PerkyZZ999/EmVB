import { relative } from "node:path";
import * as fc from "fast-check";

/**
 * Run settings for every property test (W-1160). Pass them to `fc.assert`:
 *
 *   fc.assert(fc.property(layoutArb(), (layout) => …), fcParams());
 *
 * - `EMVB_FC_RUNS` (default 100): runs per property. verify's nightly profile sets 10,000.
 * - `EMVB_FC_SEED` (default: random): the seed. A failure always prints the seed it used.
 * - `EMVB_FC_PATH`: replays one shrunk counterexample (with its seed), as printed on failure.
 *
 * `overrides` win over the environment, e.g. `fcParams({ numRuns: 20 })` for a slow property.
 */
export function fcParams<T>(overrides: fc.Parameters<T> = {}): fc.Parameters<T> {
  const env = process.env;
  const runs = Number(env["EMVB_FC_RUNS"] ?? "");
  const seed = env["EMVB_FC_SEED"];
  const path = env["EMVB_FC_PATH"];
  const params: fc.Parameters<T> = {
    numRuns: Number.isInteger(runs) && runs > 0 ? runs : 100,
    // bun prints the message, not the cause: put the failed assertion in the message.
    includeErrorInReport: true,
    plugins: [replayReporter(testFile())],
  };
  if (seed !== undefined && seed !== "") params.seed = Number(seed) | 0;
  if (path) params.path = path;
  return { ...params, ...overrides };
}

/** The test file that asked for the settings, from the call stack, relative to the cwd. */
function testFile(): string {
  const stack = new Error("stack").stack ?? "";
  const match = /\(?((?:\/|[A-Za-z]:\\)[^():]+\.test\.tsx?)/.exec(stack);
  return match?.[1] ? relative(process.cwd(), match[1]) || match[1] : "<test file>";
}

/** The command that replays a failure: same seed, straight to the shrunk counterexample. */
export function replayCommand(
  details: { seed: number; counterexamplePath: string | null },
  file: string,
): string {
  const path = details.counterexamplePath ? ` EMVB_FC_PATH=${details.counterexamplePath}` : "";
  return `EMVB_FC_SEED=${details.seed}${path} bun test ${file}`;
}

/** Fails like fast-check's own reporter, plus the replay command on its own line. */
function replayReporter(file: string): fc.UniversalPlugin {
  return () => ({
    onAllRunsComplete: (details) => {
      if (!details.failed) return;
      const message = fc.defaultReportMessage(details) ?? "Property failed";
      throw new Error(`${message}\n\nReplay: ${replayCommand(details, file)}\n`, {
        cause: details.errorInstance,
      });
    },
  });
}
