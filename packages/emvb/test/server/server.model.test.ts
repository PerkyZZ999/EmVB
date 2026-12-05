import { afterAll, beforeAll, test } from "bun:test";
import * as fc from "fast-check";
import { fcParams } from "../arbitraries/fc.ts";
import {
  check,
  commandArbs,
  createSite,
  initialModel,
  modelRuns,
  type Site,
} from "../models/server.ts";

// W-1165: random sequences of saves, publishes, schedules, restores, style writes, proposals,
// requests and agent tool calls by two editors, an admin, a contributor and their agents, each
// checked against the reference model in test/models/server.ts. 100 sequences per run (`modelRuns`:
// nightly's EMVB_FC_RUNS=10000 makes 1,000). One runtime serves every sequence; each starts on fresh pages and reads the
// shared state (styles, settings) into its model first.

let site: Site;
beforeAll(async () => {
  site = await createSite();
});
afterAll(async () => {
  await site.t.dispose();
});

test("the server matches its reference model after every step (W-1165)", async () => {
  await fc.assert(
    fc.asyncProperty(
      fc.commands(commandArbs, { maxCommands: 20, size: "+1" }),
      async (commands) => {
        const model = await initialModel(site);
        await check(site, model);
        await fc.asyncModelRun(() => ({ model, real: site }), commands);
      },
    ),
    fcParams({ numRuns: modelRuns() }),
  );
}, 1_800_000);
