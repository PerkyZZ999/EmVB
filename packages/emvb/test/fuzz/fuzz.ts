import { test } from "bun:test";
import { relative } from "node:path";
import * as fc from "fast-check";
import { fcParams, replayCommand, reportMessage } from "../arbitraries/fc.ts";
import { saveCorpusEntry } from "./corpus.ts";
import type { FuzzTarget } from "./targets.ts";

/**
 * A fuzz target as a bun test (W-1166): fast-check on fresh inputs (`corpus-replay.test.ts`
 * replays the saved ones).
 * `EMVB_FC_RUNS` (default 100) and `EMVB_FC_SEED` as for properties; `EMVB_FUZZ_SECONDS` turns
 * the run into a time box (nightly). A failure is shrunk, saved to `test/corpus/<target>/` and
 * printed with its replay command.
 */
/** `file`: the calling test file (`import.meta.path`), for the replay command. */
export function fuzz(target: FuzzTarget, file: string): void {
  const seconds = Number(process.env["EMVB_FUZZ_SECONDS"] ?? "");
  const box = Number.isFinite(seconds) && seconds > 0 ? seconds : 60;
  const boxed = Number.isFinite(seconds) && seconds > 0;

  test(
    `${target.name}: every input passes its oracles (W-1166)`,
    async () => {
      let details: fc.RunDetails<[unknown]> | undefined;
      await fc.assert(
        fc.asyncProperty(target.arb, (input) => target.run(input)),
        fcParams<[unknown]>({
          noDefaultPlugins: true,
          plugins: [
            () => ({
              onAllRunsComplete: (result) => {
                details = result;
              },
            }),
            fc.interruptAfterTimeLimit(box * 1000),
          ],
          ...(boxed ? { numRuns: Number.MAX_SAFE_INTEGER } : {}),
        }),
      );
      if (!details) throw new Error("fast-check reported no result");
      if (!details.failed) return;
      const report = await reportMessage(details);
      const error = details.errorInstance as Error | undefined;
      const saved = details.counterexample
        ? saveCorpusEntry({
            target: target.name,
            found: `${String(error?.message).slice(0, 160)} (seed ${details.seed})`,
            input: details.counterexample[0],
          })
        : undefined;
      throw new Error(
        `${report}\n\n${saved ? `Saved to ${saved}: fix the code, then commit it.\n` : ""}Replay: ${replayCommand(details, relative(process.cwd(), file))}\n`,
        { cause: error },
      );
    },
    (box + 180) * 1000,
  );
}
