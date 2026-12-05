import { afterAll, describe, expect, test } from "bun:test";
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { parseOptions } from "../../packages/emvb-mcp/src/options.ts";
import { parseWatchOptions } from "../../packages/emvb-mcp/src/watch.ts";

/**
 * W-1187: every code block in docs/guides and the README runs against the real code. TypeScript,
 * JavaScript and Astro blocks are type-checked as files of a host site (the node demo, which
 * depends on the published package names) with `bun --check`: a renamed or removed `emvb()`
 * option, Extensions API field or export fails. Astro templates are checked as TSX, and the props
 * of EmVB's components against their `interface Props`. Shell blocks: `bun run` scripts exist and
 * read the variables set before them, packages exist (at the pinned version for the EmDash the
 * repo develops on), and `emvb-mcp` command lines and client configs go through the bridge's own
 * option parsers. Blocks that quote the emvb-ext-hello sample must still match its files.
 */

const ROOT = join(import.meta.dir, "../..");
const GUIDES = join(ROOT, "docs/guides");
const DOCS = [
  ...readdirSync(GUIDES)
    .filter((f) => f.endsWith(".md"))
    .map((f) => `docs/guides/${f}`),
  "README.md",
];

type Block = { doc: string; line: number; lang: string; code: string };

const blocks: Block[] = DOCS.flatMap((doc) => {
  const text = readFileSync(join(ROOT, doc), "utf8");
  return [...text.matchAll(/^(`{3,})(\w*)[^\n]*\n([\s\S]*?)^\1[ \t]*$/gm)].map((m) => ({
    doc,
    line: text.slice(0, m.index).split("\n").length,
    lang: m[2] ?? "",
    code: m[3] ?? "",
  }));
});
const where = (b: Block) => `${b.doc}:${b.line}`;

const HELLO = join(ROOT, "examples/emvb-ext-hello");
/** A block that quotes a file of the hello sample names it on its first line. */
const quotedFile = (b: Block) =>
  /^(?:\/\/|\/\*)\s*(src\/[\w.-]+\.(?:js|css))\b/.exec(b.code.split("\n", 1)[0] ?? "")?.[1];

const KIND = {
  ts: "code",
  js: "code",
  astro: "code",
  bash: "shell",
  sh: "shell",
  json: "mcp-config",
  css: "quote",
  text: "tree",
} as const;
const kindOf = (b: Block) =>
  quotedFile(b) ? "quote" : (KIND as Record<string, string | undefined>)[b.lang];

// ---------------------------------------------------------------------------------------------
// Code blocks → host-site files, type-checked together.

/** Real exports a block may use without importing them (the guide imported them earlier). */
const IMPORTS: Record<string, string> = {
  emvb: 'import { emvb } from "@perkyzz/emvb";',
  defineExtension: 'import { defineExtension } from "@perkyzz/emvb";',
  newNodeId: 'import { newNodeId } from "@perkyzz/emvb/core";',
  resolveEmVBPage: 'import { resolveEmVBPage } from "@perkyzz/emvb/astro";',
  resolveThemeParts: 'import { resolveThemeParts } from "@perkyzz/emvb/astro";',
  EmVBPage: 'import { EmVBPage } from "@perkyzz/emvb/astro";',
  getImage: 'import { getImage } from "astro:assets";',
  defineConfig: 'import { defineConfig } from "astro/config";',
  emdash: 'import emdash from "emdash/astro";',
  formsPlugin: 'import { formsPlugin } from "@emdash-cms/plugin-forms";',
};

/** What a guide leaves to the reader's own site, typed as EmVB's API takes or gives it. */
const PLACEHOLDERS: Record<string, string> = {
  // The personalization example's user: "however your site knows who is signed in".
  Astro:
    'declare const Astro: import("astro").AstroGlobal & { locals: { user?: { plan?: string } } };',
  ctx: "declare const ctx: Parameters<typeof resolveThemeParts>[1];",
  context: "declare const context: Parameters<typeof resolveThemeParts>[1];",
  theme: "declare const theme: Awaited<ReturnType<typeof resolveThemeParts>>;",
  Base: "declare const Base: (props: { lang?: string | undefined; children?: unknown }) => unknown;",
};

/** Object-literal fragments (`key: …,`): what each key belongs to. */
const FRAGMENT_PARENTS: Record<string, (code: string) => string> = {
  image: (code) => `defineConfig({\n${code}});`,
  sources: (code) => `defineExtension({ id: "emvb-ext-doc", module: import.meta.url,\n${code}});`,
};

/**
 * A block that elides required fields (`// …`) is checked against the same API with every field
 * optional: the names and types it does show still have to exist.
 */
const ELIDED_PRELUDE = `type DeepPartial<T> = T extends (...args: never[]) => unknown ? T
  : T extends object ? { [K in keyof T]?: DeepPartial<T[K]> } : T;
const defineExtension = (m: DeepPartial<Parameters<typeof realDefineExtension>[0]>) => m;`;

/** Used as an identifier: not a property, and not inside a string. */
const uses = (code: string, name: string) =>
  new RegExp(`(?<![\\w.$])${name}\\b`).test(code.replace(/(["'`])(?:\\.|(?!\1).)*\1/g, '""'));
/** Imported (in an import clause, not a module name) or declared by the block itself. */
const declares = (code: string, name: string) =>
  [...code.matchAll(/^import\s+([^;]*?)\s+from\s/gm)].some((m) =>
    new RegExp(`\\b${name}\\b`).test(m[1] ?? ""),
  ) || new RegExp(`\\b(?:const|let|function)\\s+${name}\\b`).test(code);

function prelude(code: string, elided: boolean): string[] {
  const lines: string[] = [];
  for (const [name, line] of Object.entries(IMPORTS)) {
    if (!uses(code, name) || declares(code, name)) continue;
    // `emvb` is also the name the guides give the resolved page.
    if (name === "emvb" && !/\bemvb\(/.test(code)) {
      lines.push("declare const emvb: Awaited<ReturnType<typeof resolveEmVBPage>>;");
      if (!declares(code, "resolveEmVBPage")) lines.push(IMPORTS["resolveEmVBPage"] ?? "");
      continue;
    }
    if (name === "defineExtension" && elided) {
      lines.push(
        'import { defineExtension as realDefineExtension } from "@perkyzz/emvb";',
        ELIDED_PRELUDE,
      );
      continue;
    }
    lines.push(line);
  }
  for (const [name, line] of Object.entries(PLACEHOLDERS)) {
    if (!uses(code, name) || declares(code, name)) continue;
    if (line.includes("resolveThemeParts") && !declares(code, "resolveThemeParts"))
      lines.push(IMPORTS["resolveThemeParts"] ?? "");
    lines.push(line);
  }
  return [...new Set(lines)];
}

/** A TS/JS block as a module; the fragment parent wraps `key: …` blocks. */
function codeModule(b: Block): string {
  let code = b.code;
  const key = /^\s*(?:\/\/[^\n]*\n\s*)*(\w+):\s/.exec(code)?.[1];
  if (key) {
    const parent = FRAGMENT_PARENTS[key];
    if (!parent) throw new Error(`${where(b)}: a \`${key}: …\` fragment of nothing known`);
    code = parent(code);
  }
  const elided = /…/.test(code);
  return [...prelude(code, elided), code, "export {};"].join("\n");
}

/** An Astro block as TSX: the frontmatter as the body of an async function, the template as JSX. */
function astroModule(b: Block): string {
  const m = /^---\n([\s\S]*?)^---\n?([\s\S]*)$/m.exec(b.code);
  const front = m ? (m[1] ?? "") : b.code;
  const template = m ? (m[2] ?? "").trim() : "";
  const imports = front.split("\n").filter((l) => l.startsWith("import "));
  const body = front
    .split("\n")
    .filter((l) => !l.startsWith("import "))
    .join("\n");
  const all = `${front}\n${template}`;
  return [
    ...imports,
    ...prelude(all, /…/.test(all)),
    "export async function block() {",
    body,
    template ? `return (<>\n${template}\n</>);` : "return null;",
    "}",
  ].join("\n");
}

/** `interface Props` keys of every component the astro entry points export. */
function componentProps(): Map<string, Set<string>> {
  const props = new Map<string, Set<string>>();
  const astro = join(ROOT, "packages/emvb/src/astro");
  const entries = [
    "index.ts",
    ...readdirSync(astro).map((d) => `${d}/index.ts`),
    "forms/client.ts",
  ];
  for (const entry of entries) {
    const file = join(astro, entry);
    if (!existsSync(file)) continue;
    const dir = join(file, "..");
    for (const m of readFileSync(file, "utf8").matchAll(
      /export \{ default as (\w+) \} from "\.\/([\w.]+\.astro)"/g,
    )) {
      const source = readFileSync(join(dir, m[2] ?? ""), "utf8");
      const body = /interface Props \{([\s\S]*?)^\}/m.exec(source)?.[1] ?? "";
      props.set(m[1] ?? "", new Set([...body.matchAll(/^ {2}(\w+)\??:/gm)].map((p) => p[1] ?? "")));
    }
  }
  return props;
}

/**
 * The JSX of Astro templates: any element, any child. React's global JSX (EmVB's admin brings its
 * types in) would want React nodes, so the blocks get a JSX runtime of their own.
 */
const JSX_RUNTIME = `export namespace JSX {
  type Element = unknown;
  interface IntrinsicElements { [name: string]: Record<string, unknown> }
  interface ElementChildrenAttribute { children: unknown }
}
export declare function jsx(type: unknown, props: unknown): unknown;
export declare const jsxs: typeof jsx;
export declare const Fragment: unknown;
`;

/** Writes every code block into the node demo's ignored `.verify/` and type-checks them there. */
const BLOCKS_DIR = join(ROOT, "demos/node/.verify/doc-blocks");
function typeCheck(code: Block[], run: string): { output: string; files: Map<string, Block> } {
  const dir = join(BLOCKS_DIR, run);
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(dir, { recursive: true });
  const files = new Map<string, Block>();
  for (const [i, b] of code.entries()) {
    const name = `block-${String(i).padStart(2, "0")}.${b.lang === "astro" ? "tsx" : "ts"}`;
    files.set(name, b);
    writeFileSync(join(dir, name), b.lang === "astro" ? astroModule(b) : codeModule(b));
  }
  writeFileSync(join(dir, "jsx-runtime.d.ts"), JSX_RUNTIME);
  writeFileSync(
    join(dir, "tsconfig.json"),
    JSON.stringify({
      extends: "../../../../../tsconfig.base.json",
      compilerOptions: {
        jsx: "react-jsx",
        jsxImportSource: "doc-jsx",
        paths: { "doc-jsx/jsx-runtime": ["./jsx-runtime.d.ts"] },
        types: ["astro/client"],
        noUnusedLocals: false,
        noUnusedParameters: false,
      },
      include: ["./*.ts", "./*.tsx", "../../../../../packages/emvb/src/astro/env.d.ts"],
    }),
  );
  const checked = Bun.spawnSync(["bun", "--check", "--cwd", dir], {
    stdout: "pipe",
    stderr: "pipe",
  });
  return { output: `${checked.stdout.toString()}${checked.stderr.toString()}`, files };
}

// ---------------------------------------------------------------------------------------------
// Shell blocks and MCP client configs.

const ROOT_PKG = JSON.parse(readFileSync(join(ROOT, "package.json"), "utf8")) as {
  scripts: Record<string, string>;
};
const EMVB_PKG = JSON.parse(readFileSync(join(ROOT, "packages/emvb/package.json"), "utf8")) as {
  devDependencies: Record<string, string>;
};
const workspacePackages = new Set(
  ["packages", "examples"].flatMap((d) =>
    readdirSync(join(ROOT, d))
      .filter((p) => existsSync(join(ROOT, d, p, "package.json")))
      .map(
        (p) =>
          (JSON.parse(readFileSync(join(ROOT, d, p, "package.json"), "utf8")) as { name: string })
            .name,
      ),
  ),
);
const DEV_EMDASH = (EMVB_PKG.devDependencies["emdash"] ?? "").split(".").slice(0, 2).join(".");

/** A shell line's words, double-quoted words kept whole. */
const words = (line: string) =>
  [...line.matchAll(/"([^"]*)"|(\S+)/g)].map((m) => m[1] ?? m[2] ?? "");
/** Placeholder values (`<token>`, `…`) become a plausible token. */
const value = (raw: string) => (/^<.*>$|…/.test(raw) ? "doc-placeholder-token" : raw);

/** Runs the bridge's own parsers on an `emvb-mcp` command line; returns the endpoint path. */
function emvbMcp(args: string[], env: Record<string, string>): string {
  const rest = args[0] === "watch" ? parseWatchOptions(args.slice(1)).rest : args;
  return parseOptions(rest, env, () => "doc-placeholder-token").endpoint.pathname;
}

/** What is wrong with one shell line (empty when it holds). */
function shellProblems(raw: string): string[] {
  const [command = "", comment = ""] = raw.split(/\s+#\s*/, 2);
  if (!command.trim() || command.trim().startsWith("#")) return [];
  const all = words(command.trim());
  const env: Record<string, string> = {};
  while (/^[A-Z_][A-Z0-9_]*=/.test(all[0] ?? "")) {
    const [k = "", v = ""] = (all.shift() ?? "").split(/=(.*)/s);
    env[k] = value(v);
  }
  const [tool, ...args] = all;
  const problems: string[] = [];
  if (tool === "bun" && args[0] === "run") {
    const script = ROOT_PKG.scripts[args[1] ?? ""];
    if (!script) return [`no script ${args[1]}`];
    const file = /bun (scripts\/[\w/.-]+\.ts)/.exec(script)?.[1];
    for (const name of Object.keys(env))
      if (!file || !readFileSync(join(ROOT, file), "utf8").includes(`"${name}"`))
        problems.push(`${args[1]} reads no ${name}`);
  } else if (tool === "bun" && args[0] === "install") {
    // nothing to check
  } else if (tool === "bun" && args[0] === "pm" && args[1] === "pack") {
    const dir = args[args.indexOf("--cwd") + 1] ?? "";
    if (!existsSync(join(ROOT, dir, "package.json"))) problems.push(`no package in ${dir}`);
  } else if ((tool === "npm" && args[0] === "i") || (tool === "bun" && args[0] === "add")) {
    for (const spec of args.slice(1).filter((a) => !a.startsWith("-") && !a.startsWith("/"))) {
      const [, name = "", version] = /^(@?[^@]+)(?:@(.+))?$/.exec(spec) ?? [];
      const pinned = EMVB_PKG.devDependencies[name];
      if (!workspacePackages.has(name) && !pinned) problems.push(`unknown package ${name}`);
      // The line for the EmDash the repo develops on names the version it is tested with.
      const forEmDash = /EmDash (\d+\.\d+)/.exec(comment)?.[1];
      if (version && forEmDash === DEV_EMDASH && version !== pinned)
        problems.push(`${name}@${version} for EmDash ${forEmDash}, but the repo pins ${pinned}`);
    }
  } else if (tool === "npx") {
    const at = args.findIndex((a) => !a.startsWith("-"));
    if (args[at] !== "@perkyzz/emvb-mcp") return [`unknown npx package ${args[at]}`];
    try {
      emvbMcp(args.slice(at + 1), env);
    } catch (error) {
      problems.push(String((error as Error).message).split("\n")[0] ?? "");
    }
  } else problems.push(`no check for \`${tool} ${args[0] ?? ""}\``);
  return problems;
}

type McpConfig = {
  mcpServers: Record<
    string,
    { url?: string; command?: string; args?: string[]; env?: Record<string, string> }
  >;
};

function mcpConfigProblems(code: string): string[] {
  const problems: string[] = [];
  for (const [name, server] of Object.entries((JSON.parse(code) as McpConfig).mcpServers)) {
    try {
      const env = Object.fromEntries(
        Object.entries(server.env ?? {}).map(([k, v]) => [k, value(v)]),
      );
      if (server.url) {
        const url = new URL(server.url);
        const endpoint = emvbMcp(["--site", url.origin], { EMVB_TOKEN: "doc-placeholder-token" });
        if (url.pathname !== endpoint) problems.push(`${name}: ${url.pathname} is not ${endpoint}`);
      } else {
        const args = server.args ?? [];
        const at = args.indexOf("@perkyzz/emvb-mcp");
        if (server.command !== "npx" || at === -1)
          problems.push(`${name}: not the emvb-mcp bridge`);
        emvbMcp(args.slice(at + 1), env);
      }
    } catch (error) {
      problems.push(`${name}: ${String((error as Error).message).split("\n")[0]}`);
    }
  }
  return problems;
}

/** A quoted sample file: every line of the block (bar its naming comment), as rules for CSS. */
function quoteProblems(b: Block): string[] {
  const file = quotedFile(b) ?? "";
  const real = readFileSync(join(HELLO, file), "utf8");
  const lines = b.code
    .split("\n")
    .slice(1)
    .filter((l) => l.trim());
  if (file.endsWith(".css")) {
    const flat = (css: string) => css.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\s+/g, "");
    return lines
      .flatMap((l) => {
        const [, selector = "", decls = ""] = /^(.*?)\{(.*)\}/.exec(l) ?? [];
        return decls
          .split(";")
          .filter((d) => d.trim())
          .map((d) => `${selector.trim()}{…${d.trim()};`);
      })
      .filter((rule) => {
        const [selector = "", decl = ""] = rule.split("{…");
        const block = new RegExp(
          `${flat(selector).replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\{([^}]*)\\}`,
        ).exec(flat(real));
        return !block?.[1]?.includes(flat(decl));
      })
      .map((rule) => `${file} has no ${rule}`);
  }
  return lines.filter((l) => !real.includes(l)).map((l) => `${file} has no line ${l.trim()}`);
}

/** The package tree in the extensions guide: its files exist; its package.json says so. */
function treeProblems(code: string): string[] {
  const problems: string[] = [];
  const pkg = readFileSync(join(HELLO, "package.json"), "utf8");
  for (const line of code.split("\n").slice(1)) {
    const [path = "", note = ""] = line.trim().split(/\s{2,}/, 2);
    if (path && !existsSync(join(HELLO, path))) problems.push(`emvb-ext-hello has no ${path}`);
    for (const pair of note.matchAll(/"(\w+)": "([^"]+)"/g))
      if (!pkg.includes(pair[0])) problems.push(`${path} doesn't say ${pair[0]}`);
  }
  return problems;
}

// ---------------------------------------------------------------------------------------------

describe("code in the guides runs against the code (W-1187)", () => {
  afterAll(() => rmSync(BLOCKS_DIR, { recursive: true, force: true }));

  test("every block is one the test can check, and every fence was read", () => {
    const opened = DOCS.reduce(
      (n, doc) => n + (readFileSync(join(ROOT, doc), "utf8").match(/^`{3,}\w/gm)?.length ?? 0),
      0,
    );
    expect(blocks.length).toBe(opened);
    expect(blocks.filter((b) => !kindOf(b)).map((b) => `${where(b)} (${b.lang})`)).toEqual([]);
    expect(blocks.length).toBeGreaterThan(30);
  });

  test("TypeScript, JavaScript and Astro blocks type-check in a host site", () => {
    const code = blocks.filter((b) => kindOf(b) === "code");
    const { output, files } = typeCheck(code, "guides");
    // Errors outside the generated files would hide the ones in them: report every one.
    const errors = [...output.matchAll(/<error file="([^"]+)" line="(\d+)"[^>]*>\n?([^\n]*)/g)].map(
      (m) => {
        const b = files.get(m[1] ?? "");
        return `${b ? where(b) : m[1]} (generated line ${m[2]}): ${m[3]?.trim()}`;
      },
    );
    expect(errors).toEqual([]);
    expect(output).toMatch(/No type errors in \d+ files/);
  });

  test("EmVB components in Astro blocks get only the props they declare", () => {
    const props = componentProps();
    expect(props.get("EmVBPage")?.has("page")).toBe(true);
    const problems: string[] = [];
    for (const b of blocks.filter((x) => x.lang === "astro"))
      for (const m of b.code.matchAll(/<(EmVB\w+)\b([^>]*?)\/?>/g)) {
        const own = props.get(m[1] ?? "");
        if (!own) {
          problems.push(`${where(b)}: ${m[1]} isn't exported`);
          continue;
        }
        for (const attr of (m[2] ?? "").matchAll(/(\w+)=/g))
          if (!own.has(attr[1] ?? "")) problems.push(`${where(b)}: ${m[1]} has no prop ${attr[1]}`);
      }
    expect(problems).toEqual([]);
  });

  test("shell commands, MCP client configs, quoted files and the package tree hold", () => {
    const problems = blocks.flatMap((b) => {
      const kind = kindOf(b);
      const found =
        kind === "shell"
          ? b.code.split("\n").flatMap(shellProblems)
          : kind === "mcp-config"
            ? mcpConfigProblems(b.code)
            : kind === "quote"
              ? quoteProblems(b)
              : kind === "tree"
                ? treeProblems(b.code)
                : [];
      return found.map((p) => `${where(b)}: ${p}`);
    });
    expect(problems).toEqual([]);
  });

  test("the checks catch a renamed option, a removed export, a bad flag and a wrong pin", () => {
    const b = (lang: string, code: string): Block => ({ doc: "x.md", line: 1, lang, code });
    const { output } = typeCheck(
      [
        b("js", "emvb({ canvasStyle: [] });"),
        b("ts", 'import { emvbOld } from "@perkyzz/emvb";\nemvbOld();'),
      ],
      "self-check",
    );
    expect(output).toContain("canvasStyle");
    expect(output).toContain("emvbOld");
    expect(shellProblems("npx -y @perkyzz/emvb-mcp --sight https://your.site")).toEqual([
      "Unknown option --sight.",
    ]);
    expect(shellProblems("bun run no-such-script")).toEqual(["no script no-such-script"]);
    expect(shellProblems(`npm i @emdash-cms/plugin-forms@0.0.1   # EmDash ${DEV_EMDASH}`)).toEqual([
      `@emdash-cms/plugin-forms@0.0.1 for EmDash ${DEV_EMDASH}, but the repo pins ${EMVB_PKG.devDependencies["@emdash-cms/plugin-forms"]}`,
    ]);
  });
});
