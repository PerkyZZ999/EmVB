import { expect, test } from "bun:test";
import { matrixRows, type Row } from "../quality/pairwise.ts";
import {
  STOCK_SITES,
  stockSites,
  astroConfig,
  createCommands,
  route,
  stockDependencyProblem,
  templateKey,
} from "./sites.ts";

// Release smoke on stock Node and Cloudflare sites.

const site = (name: string) => {
  const found = STOCK_SITES.find((s) => s.name === name);
  if (!found) throw new Error(name);
  return found;
};

test("W-1096: all supported EmDash versions, each on Node and Cloudflare", () => {
  expect(STOCK_SITES.map((s) => `${s.emdash} ${s.platform}`).toSorted()).toEqual([
    "1.4.0 cloudflare",
    "1.4.0 node",
    "1.5.0 cloudflare",
    "1.5.0 node",
    "1.6.0 cloudflare",
    "1.6.0 node",
    "1.7.1 cloudflare",
    "1.7.1 node",
    "1.8.0 cloudflare",
    "1.8.0 node",
  ]);
  // Both visitorCookie modes are checked on both platforms.
  expect(new Set(STOCK_SITES.filter((s) => s.platform === "node").map((s) => s.cookie)).size).toBe(
    2,
  );
  expect(
    new Set(STOCK_SITES.filter((s) => s.platform === "cloudflare").map((s) => s.cookie)).size,
  ).toBe(2);
});

test("W-1173: the sites come from the pairwise rows and hold every version and runtime × cookie pair", () => {
  expect(STOCK_SITES).toEqual(stockSites(matrixRows()));
  for (const s of STOCK_SITES) {
    // Each site is one of the rows' EmDash × runtime × personalization combinations.
    const personalization = s.cookie === "always" ? "on" : "off";
    expect(
      matrixRows().some(
        (r) =>
          s.emdash.startsWith(`${r["emdash"]}.`) &&
          r["runtime"] === s.platform &&
          r["personalization"] === personalization,
      ),
    ).toBe(true);
  }
  for (const emdash of ["1.4.0", "1.5.0", "1.6.0", "1.7.1", "1.8.0"])
    expect(new Set(STOCK_SITES.filter((s) => s.emdash === emdash).map((s) => s.cookie)).size).toBe(
      2,
    );
  // Rows that never turn personalization on give their site the "never" cookie.
  const off: Row[] = matrixRows().map((r) => Object.assign(r, { personalization: "off" }));
  expect(stockSites(off).every((s) => s.cookie === "never")).toBe(true);
  expect(() => stockSites(off.filter((r) => r["emdash"] !== "1.5"))).toThrow("EmDash 1.5");
});

test("W-1096: each config adds EmVB with the hello extension, as the install guide says", () => {
  for (const s of STOCK_SITES) {
    const config = astroConfig(s);
    expect(config).toContain('import { emvb } from "@perkyzz/emvb";');
    expect(config).toContain('import hello from "emvb-ext-hello";');
    // W-1155: and the five kits, from their npm package names.
    expect(config).toContain('import uikit from "@perkyzz/emvb-kit-uikit";');
    expect(config).toContain("emvb({ extensions: [hello, bulma, carbon, uikit, pure, spectrum]");
    expect(config.includes('visitorCookie: "never"')).toBe(s.cookie === "never");
    // The forms plugin only on Node (it pins Kumo, which the 1.4 Workers sites don't want).
    expect(config.includes("formsPlugin()")).toBe(s.platform === "node");
    expect(config).toContain(
      s.platform === "node" ? 'sqlite({ url: "file:./data.db" })' : 'd1({ binding: "DB"',
    );
    // The 1.5, 1.6 and 1.7 templates keep light-dark() native.
    expect(config.includes("Features.LightDark")).toBe(s.emdash !== "1.4.0");
  }
});

test("W-1096: the page route renders the page with the runtimes it needs", () => {
  const node = route(site("stock-15"));
  expect(node).toContain("resolveEmVBPage(Astro)");
  expect(node).toContain('return Astro.rewrite("/404")');
  expect(node).toContain("<EmVBFormsRuntime />");
  expect(node).toContain("<EmVBMenuRuntime />");
  expect(route(site("stock-15-cf"))).not.toContain("EmVBFormsRuntime");
});

test("W-1096: the 1.4 sites use the template from before 1.5's and pin emdash 1.4.0", () => {
  const steps = createCommands(site("stock-14-cf")).map((s) => s.command.join(" "));
  expect(steps[0]).toContain("create-emdash@1.4.0 stock-14-cf --template cloudflare:blog");
  expect(steps.join("\n")).toContain("github:emdash-cms/templates/blog-cloudflare#a7bb43df40");
  expect(steps.join("\n")).toContain('j.dependencies.emdash="1.4.0"');
  expect(
    createCommands(site("stock-15"))
      .map((s) => s.command.join(" "))
      .join("\n"),
  ).toContain("@emdash-cms/plugin-forms@0.2.13");
});

test("W-1096: a cached template is named by how it is made", () => {
  const a = site("stock-14");
  expect(templateKey(a)).toBe(templateKey({ ...a }));
  expect(templateKey(a)).not.toBe(templateKey({ ...a, forms: "0.2.13" }));
  expect(templateKey(a).startsWith("stock-14-")).toBe(true);
});

test("W-1098: stock 1.6 uses the exact EmDash version and one Kumo instance", () => {
  const cloudflare = site("stock-16-cf");
  const commands = createCommands(cloudflare)
    .map((step) => step.command.join(" "))
    .join("\n");
  expect(commands).toContain("create-emdash@1.6.0 stock-16-cf --template cloudflare:blog");
  // W-1173: the template synced from 1.5, not the latest (1.7's worker.ts doesn't build on 1.6).
  expect(commands).toContain("github:emdash-cms/templates/blog-cloudflare#e8f59b91e6");
  expect(commands).toContain('j.dependencies.emdash="1.6.0"');
  expect(commands).toContain('j.dependencies["@emdash-cms/cloudflare"]="1.6.0"');
  const packages = {
    "node_modules/emdash": { version: "1.6.0" },
    "node_modules/@emdash-cms/cloudflare": { version: "1.6.0" },
    "node_modules/@cloudflare/kumo": { version: "2.19.0" },
  };
  expect(stockDependencyProblem(cloudflare, packages)).toBeUndefined();
  expect(
    stockDependencyProblem(cloudflare, {
      ...packages,
      "node_modules/@emdash-cms/admin/node_modules/@cloudflare/kumo": { version: "2.15.0" },
    }),
  ).toContain("Expected one Kumo 2.19.0");
});
