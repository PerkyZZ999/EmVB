# Contributing to EmVB

Thanks for helping. This page covers setup, the checks to run, code style and common problems.

## Set up

You need [Bun](https://bun.sh) 1.4.5 or later and Node 24. End-to-end tests use Chromium at `/usr/bin/chromium`, or the binary in `EMVB_CHROMIUM`.

```bash
bun install
bun run demo:node    # http://127.0.0.1:4411
```

## Before you open a pull request

```bash
bun run check                                   # lint, format, types, dead code, runtime and seed checks, unit and Astro tests
                                              # GitHub CI runs those same checks
bun run e2e e2e/<area>.e2e.ts --project=node    # the e2e specs for what you touched
```

- **Everything at once:** `bun run verify` runs every check above, the whole e2e suite on both demos (split over several parallel runs, each on its own server and data) and the seeded bugs of the files you changed, side by side within a memory budget (`--budget`, 24 GB), and prints how long each part took. `bun run verify:release` adds the production-build e2e, the packed tarballs, a stock EmDash install smoke on six sites and the box round. Linux with systemd: each part runs under its own memory cap.
- **e2e runs on its own data.** Each Playwright run starts the demo servers on a fresh data folder (`e2e/.data/run-…`, removed at the end), never on your `demos/node/data.db` or `demos/cloudflare/.wrangler`, so what you made in the demos can't change a result. `bun run e2e:prod` builds the node demo for that run's folder: run `bun run demo:node:build` again before using `demo:node:prod` yourself.
- **Old pages must look the same (compat look check, W-1075).** If you change the renderer, run `bun run compat:look` (add `--base main` after updating expected files). It renders every page in `packages/emvb/test/compat` twice in one browser, from its stored expected HTML and CSS and from the current renderer, at 1440, 768 and 390 px, and compares the screenshots pixel by pixel (no stored screenshots, so your fonts don't matter). Pages whose output is unchanged byte for byte are skipped unless you pass `--all`. Differences are written to `test-results/compat-look/` (expected, actual and diff PNGs); CI runs it on every pull request against the base branch and uploads them on failure. A visible change is allowed only as a deliberate fix: add the entry the command prints to `packages/emvb/test/compat/look-changes.json` with its work item.
- **The editor must look the same too (W-1174).** If you change the editor, a kit stylesheet or the renderer, run `bun run compat:look --screens` (against main's merge-base, or on main the commit of a day ago; `--base <ref>` for another). It starts a node demo of the base commit (a worktree in `.verify/look-base`) and one of your checkout, opens the same screens on both in one browser (panels, dialogs, toolbars, canvas, drag feedback, devices, kit pages, widget states, light and dark, French, RTL, published pages) and compares them pixel by pixel; only the screens your changed files draw run unless you pass `--all` or `--screen <id>`. Differences go to `test-results/compat-look/`. A deliberate change is approved by adding the entry the command prints to the `screens` list of `packages/emvb/test/compat/look-changes.json` with its work item.
- **Other browsers (W-1172).** The e2e suites run on your system Chromium. `bun run e2e:browsers [files]` runs the dev-server specs, and `bun run e2e:browsers:prod` the production-page specs, in Firefox, WebKit and Playwright's own Chromium (projects `node-firefox`, `node-webkit`, `node-chromium`, `cloudflare-…`, and `node-public-…` for production), plus touch phones (`…-webkit-iphone`, `…-chromium-pixel`, `…-firefox-phone`) that run the tests tagged `@touch`. The browsers run in the official Playwright image (`mcr.microsoft.com/playwright:v<installed @playwright/test version>-noble`, about 2.6 GB, pulled once) under Podman, memory-capped at 8 GB, on an internal network with no route out; the demos and the test runner stay on your machine, and the browsers reach the demos through Playwright's `exposeNetwork` tunnel. Projects are picked by prefix (`--project=node-*` starts only the node demo). Where the engines can be installed natively (CI on Ubuntu, `bunx playwright install --with-deps firefox webkit chromium`), set `EMVB_BROWSERS_LOCAL=1` to skip the container. `bun run verify:nightly` runs the production pages, the editor smoke (`e2e/engines.e2e.ts`), the touch checks and `e2e/bombadil.e2e.ts` in every engine. What this does **not** cover: Microsoft Edge itself (there is no Edge for Linux in the image; the `chromium` project is the Chromium-engine stand-in), real Safari (Playwright's WebKit is not Safari: no Apple frameworks, fonts or ITP), and real phones and tablets (touch is emulated: `hasTouch` and `isMobile` change events, viewport and media queries, not a real touch screen, on-screen keyboard or iOS scrolling; Firefox has no mobile emulation at all). Check a change that depends on those on a real device. A stale container from an interrupted run keeps its port: `podman rm -f emvb-browsers-3555`. WebKit runs no event listeners in a frame that may not run scripts, and the canvas is `sandbox="allow-same-origin"`, so the canvas takes its pointer, drag and keyboard events on a layer over the frame in the editor's document and hit-tests into the page (`canvas-events.ts`); never add a listener inside the canvas document, since WebKit ignores it. Playwright's own checks still see the page's elements, so `canvas(page).getByRole(…).click()` works where the canvas is scaled; at 100 % the layer covers the element and Playwright reports it intercepts the click.
- **The same page everywhere (differential, W-1171).** `e2e/parity.e2e.ts` renders generated layouts (`layoutArb`, `EMVB_DIFF_SEED`, `EMVB_DIFF_LAYOUTS`, default 4; 40 at night) in the editor canvas, the preview, the published page and the static HTML export, and compares every element's tag, attributes, own text, a fixed list of computed styles and its box. Differences that are meant to be there (editor-only attributes, content that depends on the site) are listed with their reason in `e2e/support/differential-allowlist.ts`; anything else fails with the seed and the layout to replay it. Differences reported as defects and not fixed yet are listed under `KNOWN_DEFECTS` there; delete the entry with the fix.
- **Pairwise matrix (W-1173).** `bun run pairwise [--json] [--engine webkit …]` prints the rows of `scripts/quality/pairwise.ts`: every pair of engine, EmDash version, runtime, viewport, theme, language/RTL, role, kit, extension and personalization values in one of 26 rows, without impossible ones (a kit needs extensions on). The stock-smoke sites come from those rows, and `e2e/matrix.e2e.ts` runs one smoke per row in its engine and runtime (`EMVB_E2E_NIGHTLY=1`; weekly in all three engines). Add a factor or a constraint there, never a hand-picked row.
- **Exploratory runs (W-1184).** `bun run explore run --persona <name> --seconds 120` lets [Bombadil](https://github.com/antithesishq/bombadil) explore as one of eight personas (`scripts/explore/campaigns.ts`: first-time user, designer, frontend developer, accessibility tester, adversarial QA, extension developer, MCP agent, visitor), each checking its own properties, on a node demo of its own. It writes `result.json`, and on a violation `findings.json`/`findings.md` (steps, expected and actual, screenshot, console, failed requests, state, environment) in `.verify/explore/`. A finding is unverified until `bun run explore replay <run folder>` shows it again on a fresh demo; `reduce` drops steps while it still fails; then write a regression test that fails on it. `--json` (or `--input request.json`) makes it scriptable. At night four personas run 10 minutes each, rotating.
- **Tests prove themselves.** Every new or changed test needs a seeded bug in `scripts/seeded-bugs.json` that makes it fail. Run it with `bun run seeded-bugs --only <id>`.

### Running seeded bugs fast

```bash
bun run seeded-bugs --only <id>                  # one seed (or every id containing the text)
bun run seeded-bugs --changed-since <git ref>    # every seed that edits a file changed since the ref
bun run seeded-bugs --changed-since <ref> --list # just list them
bun run seeded-bugs                              # all of them
```

- Unit seeds run in parallel git worktrees (a quarter of the cores, at most 4; `--jobs <n>` to change). Each seed is still applied alone and must make its test fail. A seed whose command runs a whole folder of tests (`bun test ./packages/emvb/src/admin`) runs alone, with light seeds around it, split over bun's own `--parallel` processes (`--heavy-parallel <n>`, default 4); if it isn't caught that way it runs again exactly as written.
- e2e seeds run in parallel lanes (`--e2e-lanes <n>`, default a quarter of the cores, at most 4), each with its own worktree and demo ports (4411/4412, then 4511/4512, 4611/4612…; production servers 10 above). Each lane keeps one Node dev server up and signs in once. A seed's test runs only once a dev-only probe (`scripts/seed-probe.ts`, copied into the lane's worktree, never into the demo) shows the server has the mutation, and the next seed waits until it shows the restore. After each test file's seeds, the tests that caught them run again on the clean code; a catch counts only if its own test passes there (seeds whose test passed are accepted even if another seed's test failed). A restarted warm server signs in and warms up again before its next seed. Anything not proven that way, and every `e2e:prod` seed, runs on a fresh server. `--port-base <p>` moves the lanes' ports (lane n on p + 100n). `--cold-e2e` gives every e2e seed its own fresh server (the 1.1.0 release gate's mode); `--one-lane-e2e` runs them one at a time in the repo itself.
- Benchmark seeds run alone at the end. Every run starts with a self-check: a known seed must be caught and a no-op seed must escape.
- `--cache` skips seeds already caught with the same seed, edited files and test files. Use it while iterating, not for a release.
- Stop your own demo servers on those ports first; the runner refuses to start on a busy port.
- Never weaken, skip or delete a failing test. Fix the code, or explain why the test is wrong.
- `packages/emvb/src/core` stays free of React, Astro, EmDash, Cloudflare and `node:*` imports. Oxlint and Fallow check this.
- Every string in a layout is untrusted. Output goes through the core serializer and the CSS sanitizers.

### Property tests (fast-check)

Property, model and fuzz tests generate their inputs with [fast-check](https://fast-check.dev) and sit next to the code they test as `*.property.test.ts`, `*.model.test.ts` and `*.fuzz.test.ts`; `bun run check` runs them at 100 cases each. Build inputs from the arbitraries in `packages/emvb/test/arbitraries/`, which follow EmVB's own schemas and rules, and pass `fcParams()` to `fc.assert`:

```ts
import * as fc from "fast-check";
import { fcParams } from "../../../test/arbitraries/fc.ts"; // from src/core/render/
import { layoutArb } from "../../../test/arbitraries/layout.ts";

test("renders every valid layout", () => {
  fc.assert(
    fc.property(layoutArb(), (layout) => {
      expect(() => renderPage(layout, emptyDesign())).not.toThrow();
    }),
    fcParams(),
  );
});
```

| Module        | Gives                                                                                                                                                                                                                                                                                                                                              |
| ------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `layout.ts`   | `layoutArb()`: valid layouts with every registered element type, nested as the editor allows, with props, styles, states, devices, classes and bindings (`maxDepth`, `maxChildren`, `keysPerObject`, `text` options); `nodeArb(type)`; `invalidLayoutArb()`: one controlled defect per layout (`mutation` and the issue `code` that must catch it) |
| `design.ts`   | `designArb()`, `invalidDesignArb()`                                                                                                                                                                                                                                                                                                                |
| `theme.ts`    | `conditionsArb`, `triggersArb`, `themePartArb()` and their `invalid…` variants                                                                                                                                                                                                                                                                     |
| `manifest.ts` | `extensionArb`, `extensionMutationArb` (refused, or the one bad element dropped)                                                                                                                                                                                                                                                                   |
| `mcp.ts`      | `mcpRequestArb(names?)`, `invalidMcpRequestArb(names?)` from each MCP tool's input schema                                                                                                                                                                                                                                                          |
| `strings.ts`  | `hostileText`, `hostileUrl`, `hostileCss`: XSS and mXSS payloads, URL schemes, CSS breakouts, bidi and invisible characters, very long strings                                                                                                                                                                                                     |
| `zod.ts`      | `zodArb(schema)`: values any EmVB zod schema accepts                                                                                                                                                                                                                                                                                               |

- `EMVB_FC_RUNS` sets the cases per property (default 100); `EMVB_FC_SEED` the seed (default random). A failure prints the seed, the shrunk counterexample and a command that replays exactly that case, such as `Replay: EMVB_FC_SEED=1234 EMVB_FC_PATH=12:0:3 bun test packages/emvb/src/core/render/render.property.test.ts`. Add `-t "<test name>"` to run only that property.
- fast-check reuses generated values while it shrinks: copy a value before you change it (`structuredClone`), never mutate it in place.
- A property needs a seeded bug like any other test.
- **Fuzzing (W-1166).** Each importer, sanitizer and validator that reads untrusted input is a target in `packages/emvb/test/fuzz/targets.ts`: an input generator (grammar-built SVG, HTML and Gutenberg markup, structural JSON mutations with prototype keys, deep and wide values, from `test/arbitraries/untrusted.ts`) and its oracles (no throw, output validates and renders inert, sanitizers idempotent, time per input and per input repeated to the request's size limit for ReDoS, issue and heap caps for oversized input, no prototype pollution). `*.fuzz.test.ts` files run them with `fuzz(target, import.meta.path)`; `EMVB_FUZZ_SECONDS=n` makes each a time box instead of `EMVB_FC_RUNS` cases. A failure is shrunk and saved as `packages/emvb/test/corpus/<target>/<hash>.json` (`EMVB_FUZZ_SAVE=0` turns that off); fix the code and commit the file, and `corpus-replay.test.ts` replays it on every run. `bun run fuzz:greybox --target <name> --seconds 60` (or `--all`) runs the same targets under a coverage-guided fuzzer (W-1166b, `scripts/quality/greybox.ts`, block coverage from `node:inspector`; it also runs with `node`), and `--compare` measures it against plain fast-check.
- `bun run verify:quality` runs only these tests; `bun run verify --profile pr` adds them to `verify`. `bun run verify:nightly` runs `verify` plus these at 10,000 cases with the date as seed (logged in `summary.json`, so a night replays from it) and a `fuzz` job (every fuzz target 180 s, then the grey-box fuzzer 120 s per target), `bun run verify:weekly` one part of the weekly jobs (`--part n`, default by weekday), and `bun run verify:battle` everything, `verify:release` included. Each run writes `summary.txt` and `summary.json` (profile, commit, and per job its result, minutes, peak memory and seeds) to `.verify/<time>/`.

### Races and faults

- `e2e/support/faults.ts` routes a request through a plan: pass, fail with a status, drop the connection before or after the server handled it, cut the answer off, deliver it twice, or hold it until `release()`. Use holds as barriers between sessions; never wait on a timer.
- `e2e/races.e2e.ts` and `e2e/faults.e2e.ts` run at night only: `bun run verify:nightly`, or `EMVB_E2E_NIGHTLY=1 bun run e2e e2e/races.e2e.ts --project=node`. On the server side, `createTestRuntime().failQueries(writeFault({ code: "SQLITE_BUSY", skip: 1 }))` fails a request's second database write.

## Commits

Keep commits small, one change each, in the form `feat(scope): …`, `fix(scope): …`, `test(scope): …`, `docs: …` or `chore: …`.

## Troubleshooting

- **The Node demo exits with `null is not an object (evaluating 'server.address.port')` or `transport was disconnected`.** Use `bun run demo:node`, which runs Astro on Node. Forcing Bun with `bun --bun astro dev` can trigger a restart during Astro's first update check on macOS. Bun still handles installs, tests and the Node demo's build and production server.
- **The first admin load after a dev-server start shows "Loading EmDash..." or a hydration error.** Reload; `e2e/auth.setup.ts` retries until two clean loads.
- **Don't run `astro build` for a demo while its dev server is running.** It can leave the dev admin unable to hydrate; restart the dev server.
- **Port already in use** (4411, 4412, 4421, 4422): a demo is still running. Stop it, or give the e2e servers other ports (`EMVB_E2E_NODE_PORT`, `EMVB_E2E_CF_PORT`). Playwright no longer reuses a running demo, because it has your data.
- **A failing `bun test` prints megabytes of object dump:** an assertion was given a DOM element. Assert on its markup or on a boolean instead.
- **workerd crashes with `SIGXFSZ`:** a file-size limit (`ulimit -f`) is set in your shell. Don't limit file size or address space when running the demos or e2e; cap memory instead if you need to.
- **Playwright failures** keep a trace in `test-results/<test>/trace.zip`.

## Security

Please report vulnerabilities privately, as [SECURITY.md](SECURITY.md) describes.
