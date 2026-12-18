import { readFileSync } from "node:fs";

/** The installed EmDash's version: 1.8 on main, 1.4 in CI's `emdash-1-4` job (scripts/use-emdash.ts). */
export const EMDASH_VERSION = (
  JSON.parse(readFileSync(Bun.resolveSync("emdash/package.json", import.meta.dir), "utf8")) as {
    version: string;
  }
).version;

/**
 * EmDash 1.5 added real-time co-editing, whose saves list the room in `editedBy` (S-04, W-991).
 * EmDash 1.4 has no co-editing: it drops `editedBy` before `content:beforeSave`, so only the actor
 * counts there.
 */
export const EMDASH_HAS_EDITED_BY = Bun.semver.satisfies(EMDASH_VERSION, ">=1.5.0");

/**
 * W-1191: EmDash 1.8 gives `content:beforeDelete` the actor, with `source: "mcp"` for its MCP
 * tools, so EmVB's agent settings hold `content_delete` there. 1.4–1.7 send no actor.
 */
export const EMDASH_DELETE_HOOK_HAS_ACTOR = Bun.semver.satisfies(EMDASH_VERSION, ">=1.8.0");
