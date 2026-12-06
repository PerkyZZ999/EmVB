import { describe, expect, test } from "bun:test";
import { buildBrowserShards } from "./e2e-browsers.ts";

describe("parallel cross-browser sharding (W-1172)", () => {
  test("public mode splits node and cloudflare into two parallel shards covering all engines", () => {
    const shards = buildBrowserShards("public", { specs: [], shardsPerEngine: 2 });
    expect(shards.map((s) => s.platform)).toEqual(["node", "cloudflare"]);
    expect(shards.every((s) => s.prod)).toBe(true);
    expect(shards[0]?.projects).toContain("node-public-firefox");
    expect(shards[0]?.projects).toContain("node-public-webkit");
    expect(shards[0]?.projects).toContain("node-public-chromium");
    expect(shards[1]?.projects).toContain("cloudflare-public-firefox");
  });

  test("editor mode gives each browser engine its own parallel shard", () => {
    const shards = buildBrowserShards("editor", { specs: [], shardsPerEngine: 2 });
    expect(shards.map((s) => s.name)).toEqual([
      "editor-firefox",
      "editor-webkit",
      "editor-chromium",
    ]);
    expect(shards.every((s) => s.files.includes("e2e/engines.e2e.ts"))).toBe(true);
    expect(shards.every((s) => s.files.includes("e2e/bombadil.e2e.ts"))).toBe(true);
  });

  test("matrix mode splits all six demo × engine projects into parallel nightly shards", () => {
    const shards = buildBrowserShards("matrix", { specs: [], shardsPerEngine: 2 });
    expect(shards).toHaveLength(6);
    expect(shards.every((s) => s.nightly && s.files.includes("e2e/matrix.e2e.ts"))).toBe(true);
    expect(shards.flatMap((s) => s.projects).toSorted()).toEqual([
      "cloudflare-chromium",
      "cloudflare-firefox",
      "cloudflare-webkit",
      "node-chromium",
      "node-firefox",
      "node-webkit",
    ]);
  });

  test("full mode partitions every spec across shards for both Firefox and WebKit", () => {
    const specs = ["e2e/a.e2e.ts", "e2e/b.e2e.ts", "e2e/c.e2e.ts", "e2e/d.e2e.ts"];
    const shards = buildBrowserShards("full", {
      specs,
      shardsPerEngine: 2,
      timings: { "e2e/a.e2e.ts": 60, "e2e/b.e2e.ts": 50, "e2e/c.e2e.ts": 40, "e2e/d.e2e.ts": 30 },
    });
    expect(shards).toHaveLength(4);
    const ff = shards.filter((s) => s.projects.includes("node-firefox")).flatMap((s) => s.files);
    const wk = shards.filter((s) => s.projects.includes("node-webkit")).flatMap((s) => s.files);
    expect(ff.toSorted()).toEqual(specs);
    expect(wk.toSorted()).toEqual(specs);
  });
});
