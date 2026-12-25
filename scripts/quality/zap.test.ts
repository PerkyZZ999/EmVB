import { describe, expect, test } from "bun:test";
import { createPlugin } from "../../packages/emvb/src/server/plugin.ts";
import triageFile from "./zap-triage.json";
import {
  containerCommand,
  DISABLED_RULES,
  plan,
  type Report,
  routeInventory,
  SCAN_EXCLUDES,
  triage,
} from "./zap.ts";

const BASE = "http://127.0.0.1:6812";
const alert = (pluginid: string, riskcode: string, ...paths: string[]) => ({
  pluginid,
  name: `alert ${pluginid}`,
  riskcode,
  confidence: "2",
  instances: paths.map((p) => ({ uri: `${BASE}${p}`, method: "GET" })),
});
const report = (...alerts: ReturnType<typeof alert>[]): Report => ({
  site: [
    { "@name": BASE, alerts },
    // ZAP's own API calls show up as a site too: never the demo's findings.
    { "@name": "http://zap", alerts: [alert("10021", "1", "/JSON/core/view/urls/")] },
  ],
});

describe("ZAP job (W-1178)", () => {
  test("the container reaches only the demo's port, is capped and removed", () => {
    const cmd = containerCommand({ name: "z", demoPort: 6812, zapPort: 6813, wrk: "/w" });
    const at = (flag: string) => cmd[cmd.indexOf(flag) + 1];
    // pasta without a tap device: loopback only, and of that only the demo's port.
    expect(at("--network")).toBe("pasta:--splice-only,-T,6812");
    expect(cmd).toContain("--rm");
    expect(at("--pull")).toBe("never");
    expect([at("--memory"), at("--memory-swap")]).toEqual(["4g", "4g"]);
    // The proxy and API are published on the host's loopback only.
    expect(at("-p")).toBe("127.0.0.1:6813:8090");
    expect(cmd.join(" ")).toMatch(/ghcr\.io\/zaproxy\/zaproxy@sha256:[0-9a-f]{64} zap\.sh -daemon/);
    expect(cmd).toContain("-silent");
  });

  test("the plan scans the demo, actively only in a full run, never its sign-out", () => {
    const quick = plan({ base: BASE, quick: true, minutes: 40 });
    const full = plan({ base: BASE, quick: false, minutes: 40 });
    const types = (p: typeof full) => p.jobs.map((j) => j.type);
    expect(types(quick)).not.toContain("activeScan");
    expect(types(full)).toContain("activeScan");
    expect(full.jobs.find((j) => j.type === "activeScan")?.parameters).toMatchObject({
      maxScanDurationInMins: 40,
    });
    expect(full.env.contexts[0]?.urls).toEqual([`${BASE}/`]);
    expect(SCAN_EXCLUDES.some((x) => new RegExp(x).test(`${BASE}/_emdash/api/auth/logout`))).toBe(
      true,
    );
    expect(DISABLED_RULES.map((r) => r.id)).toEqual([40026]);
    expect(types(full).at(-1)).toBe("report");
  });

  test("an alert fails unless a rule accepts every instance; informational ones never fail", () => {
    const rules = [
      {
        pluginId: "10021",
        alert: "",
        where: "^/_astro/",
        class: "host configuration",
        reason: "x",
      },
    ];
    const t = triage(
      report(
        alert("10021", "1", "/_astro/a.js", "/about"),
        alert("10038", "2", "/"),
        alert("10109", "0", "/"),
      ),
      rules,
      BASE,
    );
    expect(t.failing.map((f) => [f.pluginId, f.risk, f.instances.map((i) => i.uri)])).toEqual([
      ["10021", "Low", [`${BASE}/about`]],
      ["10038", "Medium", [`${BASE}/`]],
    ]);
    expect(t.informational.map((f) => f.pluginId)).toEqual(["10109"]);
    const accepted = triage(report(alert("10021", "1", "/_astro/a.js")), rules, BASE);
    expect([accepted.failing.length, accepted.accepted.length, accepted.unused.length]).toEqual([
      0, 1, 0,
    ]);
    expect(triage(report(), rules, BASE).unused).toEqual(rules);
  });

  test("the committed triage rules each have a class, a reason and a valid path pattern", () => {
    expect(triageFile.accepted.length).toBeGreaterThan(0);
    for (const rule of triageFile.accepted) {
      expect(rule.pluginId).toMatch(/^\d+$/);
      expect(["host configuration", "false positive", "accepted risk"]).toContain(rule.class);
      expect(rule.reason.length).toBeGreaterThan(40);
      expect(() => new RegExp(rule.where)).not.toThrow();
    }
    // Pages and API routes keep nosniff: the static-file rule must not cover them.
    const nosniff = triageFile.accepted.find((r) => r.pluginId === "10021");
    for (const path of ["/zap-marketing", "/_emdash/api/plugins/emvb/health", "/"])
      expect(new RegExp(nosniff?.where ?? "^").test(path)).toBe(false);
  });

  test("the API inventory calls every EmVB route, with a body its input accepts", async () => {
    const routes = (
      createPlugin() as unknown as {
        routes: Record<string, { input?: { safeParse(v: unknown): { success: boolean } } }>;
      }
    ).routes;
    const inventory = await routeInventory("01M93BZ2ZMRTZMQF6RHH3TGRBB");
    expect(inventory.map(([r]) => r).toSorted()).toEqual(Object.keys(routes).toSorted());
    for (const [route, body] of inventory) {
      const input = routes[route]?.input;
      expect({ route, ok: input ? input.safeParse(body).success : body === undefined }).toEqual({
        route,
        ok: true,
      });
    }
  });
});
