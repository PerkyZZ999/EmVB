/**
 * Stock EmDash sites for release smoke tests on Node and Cloudflare. Each uses the packed
 * tarballs and the hello extension as described in the install guide.
 */

import { matrixRows, rowsWhere, type Row } from "../quality/pairwise.ts";
import { EMDASH_SETS } from "../use-emdash.ts";

export type StockSite = {
  name: string;
  emdash: "1.4.0" | "1.5.0" | "1.6.0" | "1.7.1" | "1.8.0";
  platform: "node" | "cloudflare";
  /** The visitorCookie the site's config sets ("always" is EmVB's default), which the smoke checks. */
  cookie: "always" | "never";
  /** The forms plugin version the site installs (Node only: it pins Kumo, so 0.2.12 on 1.4). */
  forms?: string;
};

/** The forms plugin each EmDash minor installs (Node only). */
const FORMS: Record<string, string> = {
  "1.4": "0.2.12",
  "1.5": "0.2.13",
  "1.6": "0.2.14",
  "1.7": "0.2.16",
  "1.8": "0.2.17",
};

/**
 * W-1173: one site per EmDash version and runtime of the pairwise rows (scripts/quality/
 * pairwise.ts), its visitorCookie from one of those rows' personalization ("always" when on). Of
 * the choices (at most 2^6), the first that holds the most EmDash × cookie and runtime × cookie
 * pairs, so the six sites hold every such pair the rows can give them.
 */
export function stockSites(rows: readonly Row[]): StockSite[] {
  const slots = (["1.4", "1.5", "1.6", "1.7", "1.8"] as const).flatMap((emdash) =>
    (["node", "cloudflare"] as const).map((runtime) => {
      const cookies = [
        ...new Set(
          rowsWhere(rows, { emdash, runtime }).map((r) =>
            r["personalization"] === "on" ? "always" : "never",
          ),
        ),
      ] as StockSite["cookie"][];
      if (cookies.length === 0)
        throw new Error(`no pairwise row runs EmDash ${emdash} on ${runtime}`);
      return { emdash, runtime, cookies };
    }),
  );
  let best: StockSite["cookie"][] = [];
  let bestHeld = -1;
  const choose = (chosen: StockSite["cookie"][]) => {
    const slot = slots[chosen.length];
    if (!slot) {
      const held = new Set(
        slots.flatMap((s, i) => [`${s.emdash}/${chosen[i]}`, `${s.runtime}/${chosen[i]}`]),
      ).size;
      if (held > bestHeld) [best, bestHeld] = [chosen, held];
      return;
    }
    for (const cookie of slot.cookies) choose([...chosen, cookie]);
  };
  choose([]);
  return slots.map(({ emdash, runtime }, i) => {
    const version = Object.keys(EMDASH_SETS).find((v) =>
      v.startsWith(`${emdash}.`),
    ) as StockSite["emdash"];
    const site: StockSite = {
      name: `stock-${emdash.replace(".", "")}${runtime === "cloudflare" ? "-cf" : ""}`,
      emdash: version,
      platform: runtime,
      cookie: best[i] ?? "always",
    };
    // Node only: it pins Kumo, so 0.2.12 on 1.4.
    if (runtime === "node") site.forms = FORMS[emdash];
    return site;
  });
}

export const STOCK_SITES: readonly StockSite[] = stockSites(matrixRows());

/**
 * create-emdash@1.4.0 downloads templates synced from EmDash 1.5 since 2026-11-17, whose
 * search.astro and worker.ts don't type-check on 1.4: the 1.4 sites use the template it served
 * until then (synced from v1.3.0) with emdash pinned to 1.4.0.
 */
/**
 * create-emdash downloads the templates repository's latest sync, not its own version's: since
 * 2026-12-02 that is EmDash 1.7's, whose worker.ts imports `EmDashWorker`, which
 * @emdash-cms/cloudflare 1.5 and 1.6 don't export (astro check fails). Each version's sites use
 * the template synced from it (1.6 had no sync of its own: the 1.5 one). Since 2026-12-16 the
 * latest is EmDash 1.8's, so 1.7 sites pin the 1.7 sync too.
 */
const TEMPLATES: Record<string, string> = {
  "1.4.0": "a7bb43df40",
  "1.5.0": "e8f59b91e6",
  "1.6.0": "e8f59b91e6",
  "1.7.1": "353d548c1e",
};

/**
 * The commands that create the site in `dir`'s parent, before EmVB: they need the network, so
 * stock-smoke.ts keeps the result as a template and copies it for each run.
 */
export function createCommands(site: StockSite): { cwd: "parent" | "site"; command: string[] }[] {
  const template = site.platform === "node" ? "node:blog" : "cloudflare:blog";
  const create = (version: string, install: string) => ({
    cwd: "parent" as const,
    command: [
      "npx",
      "-y",
      `create-emdash@${version}`,
      site.name,
      "--template",
      template,
      "--pm",
      "npm",
      install,
      "--yes",
    ],
  });
  const forms = site.forms
    ? [
        {
          cwd: "site" as const,
          command: [
            "npm",
            "i",
            "--no-audit",
            "--no-fund",
            "--save-exact",
            `@emdash-cms/plugin-forms@${site.forms}`,
          ],
        },
      ]
    : [];
  const pinned = TEMPLATES[site.emdash];
  if (!pinned) {
    return [
      create(site.emdash, "--no-install"),
      {
        cwd: "site",
        command: [
          "npm",
          "install",
          "--no-audit",
          "--no-fund",
          "--save-exact",
          `emdash@${site.emdash}`,
          ...(site.platform === "cloudflare" ? [`@emdash-cms/cloudflare@${site.emdash}`] : []),
        ],
      },
      ...forms,
    ];
  }
  const repo = site.platform === "node" ? "blog" : "blog-cloudflare";
  return [
    // For its .env (the site's secrets); the template itself comes from the pinned commit.
    create(site.emdash, "--no-install"),
    {
      cwd: "parent",
      command: [
        "sh",
        "-c",
        `{ cp ${site.name}/.env ${site.name}.env 2>/dev/null || true; } && rm -rf ${site.name} && npx -y giget@latest github:emdash-cms/templates/${repo}#${pinned} ${site.name} && { [ ! -f ${site.name}.env ] || mv ${site.name}.env ${site.name}/.env; }`,
      ],
    },
    {
      cwd: "site",
      command: [
        "node",
        "-e",
        `const f="./package.json",j=require(f);j.name=${JSON.stringify(site.name)};j.dependencies.emdash=${JSON.stringify(site.emdash)};if(j.dependencies["@emdash-cms/cloudflare"])j.dependencies["@emdash-cms/cloudflare"]=${JSON.stringify(site.emdash)};require("fs").writeFileSync(f,JSON.stringify(j,null,2))`,
      ],
    },
    { cwd: "site", command: ["npm", "install", "--no-audit", "--no-fund"] },
    ...forms,
  ];
}

export function stockDependencyProblem(
  site: StockSite,
  packages: Record<string, { version?: string }>,
): string | undefined {
  for (const [name, expected] of [
    ["emdash", site.emdash],
    ["@emdash-cms/cloudflare", site.platform === "cloudflare" ? site.emdash : undefined],
    ["@emdash-cms/plugin-forms", site.forms],
  ]) {
    if (!expected) continue;
    const installed = packages[`node_modules/${name}`]?.version;
    if (installed !== expected) return `Expected ${name} ${expected}, found ${installed ?? "none"}`;
  }
  const expectedKumo = EMDASH_SETS[site.emdash]?.["@cloudflare/kumo"];
  const kumo = Object.entries(packages).filter(([path]) =>
    path.endsWith("node_modules/@cloudflare/kumo"),
  );
  if (kumo.length !== 1 || kumo[0]?.[1].version !== expectedKumo) {
    return `Expected one Kumo ${expectedKumo}, found ${kumo.map(([path, pin]) => `${pin.version} at ${path}`).join(", ") || "none"}`;
  }
}

const FONTS = `	fonts: [
		{
			provider: fontProviders.google(),
			name: "Inter",
			cssVariable: "--font-body",
			weights: [400, 500, 600, 700],
			fallbacks: ["sans-serif"],
		},
		{
			provider: fontProviders.google(),
			name: "JetBrains Mono",
			cssVariable: "--font-mono",
			weights: [400, 500],
			fallbacks: ["monospace"],
		},
	],`;

const LIGHT_DARK = `	vite: {
		css: {
			// The template's own: keep light-dark() native for its footer theme switcher.
			lightningcss: { exclude: Features.LightDark },
		},
	},
`;

/** W-1155: the official UI kits, installed from their packed tarballs like any npm package. */
const KITS = ["bulma", "carbon", "uikit", "pure", "spectrum"];
const extensionImport = (name: string) =>
  `import ${name} from "${name === "hello" ? "emvb-ext-hello" : `@perkyzz/emvb-kit-${name}`}";\n`;

/**
 * The site's astro.config.mjs: its template's, with EmVB and the extensions added as the guides
 * say. W-1170: a site of an older EmVB passes the extensions it has (none before 1.4, no kits
 * before 1.6).
 */
export function astroConfig(
  site: StockSite,
  extensions: readonly string[] = ["hello", ...KITS],
): string {
  const kitImports = extensions.map(extensionImport).join("");
  const options = `{ extensions: [${extensions.join(", ")}]${site.cookie === "never" ? ', visitorCookie: "never"' : ""} }`;
  const lightDark = site.emdash !== "1.4.0";
  const head =
    site.platform === "node"
      ? `import node from "@astrojs/node";
import react from "@astrojs/react";
import { defineConfig, fontProviders } from "astro/config";
import { emvb } from "@perkyzz/emvb";
${kitImports}import { formsPlugin } from "@emdash-cms/plugin-forms";
import emdash, { local } from "emdash/astro";
import { sqlite } from "emdash/db";
`
      : `import cloudflare from "@astrojs/cloudflare";
import react from "@astrojs/react";
import { d1, r2 } from "@emdash-cms/cloudflare";
import { defineConfig, fontProviders } from "astro/config";
import { emvb } from "@perkyzz/emvb";
${kitImports}import emdash from "emdash/astro";
`;
  const emdash =
    site.platform === "node"
      ? `		emdash({
			database: sqlite({ url: "file:./data.db" }),
			storage: local({
				directory: "./uploads",
				baseUrl: "/_emdash/api/media/file",
			}),
			plugins: [formsPlugin(), emvb(${options})],
		}),`
      : `		emdash({
			database: d1({ binding: "DB", session: "auto", coalesce: true }),
			storage: r2({ binding: "MEDIA" }),
			plugins: [emvb(${options})],
		}),`;
  return `${head}${lightDark ? 'import { Features } from "lightningcss";\n' : ""}
export default defineConfig({
	output: "server",
	adapter: ${site.platform === "node" ? 'node({\n\t\tmode: "standalone",\n\t})' : "cloudflare()"},
	image: {
		layout: "constrained",
		responsiveStyles: true,
	},
${lightDark ? LIGHT_DARK : ""}	integrations: [
		react(),
${emdash}
	],
${FONTS}
	devToolbar: { enabled: false },
});
`;
}

/** The bare page route the install guide shows (`src/pages/v/[slug].astro`). */
export function route(site: StockSite): string {
  const forms = site.platform === "node";
  return `---
import { EmVBPage, resolveEmVBPage } from "@perkyzz/emvb/astro";
${forms ? 'import { EmVBFormsRuntime } from "@perkyzz/emvb/astro/forms/client";\n' : ""}import { EmVBMenuRuntime } from "@perkyzz/emvb/astro/menu";
import { EmVBTabsRuntime } from "@perkyzz/emvb/astro/tabs";

const emvb = await resolveEmVBPage(Astro);
if (!emvb) return Astro.rewrite("/404");
---

<html lang="en">
	<head>
		<meta charset="utf-8" />
		<meta name="viewport" content="width=device-width, initial-scale=1" />
		<title>EmVB page</title>
	</head>
	<body>
		<EmVBPage page={emvb}>
${forms ? "\t\t\t{emvb.needsFormsRuntime && <EmVBFormsRuntime />}\n" : ""}			{emvb.needsTabsRuntime && <EmVBTabsRuntime />}
			{emvb.needsMenuRuntime && <EmVBMenuRuntime />}
		</EmVBPage>
	</body>
</html>
`;
}

/** What names a cached template: the site and how it is made. A change makes a new template. */
export function templateKey(site: StockSite): string {
  const hash = new Bun.CryptoHasher("sha256")
    .update(JSON.stringify([site, createCommands(site)]))
    .digest("hex");
  return `${site.name}-${hash.slice(0, 12)}`;
}
