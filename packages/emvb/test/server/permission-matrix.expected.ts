/**
 * W-1176: who may call what, written from the documented intent, not read off the code.
 *
 * Sources: D-020 (EmVB is for editors and above: every private route needs `content:edit_any`),
 * D-024/W-463 (the AI agents settings are admin-only), D-055 (agent access and agent publishing are
 * off until an admin allows them, separately for pages and site styles), D-061 + S-04 + S-08
 * (layouts in EmVB pages, theme parts and any `emvb:canvas` field change only by editors and above,
 * every co-editor counted), S-01/S-09 (requests are private to their author; cancel and agent
 * withdraw are author or admin), S-12/W-1001 (public routes say nothing private), SECURITY.md
 * ("EmVB routes or saves reachable below the editor role" are vulnerabilities), docs/guides/mcp.md
 * ("Tokens and permissions": scope `mcp:tools:emvb`, editor or above), and EmDash's own route
 * policy (`plugins:manage` when a private route declares nothing; API tokens need the `admin` scope
 * on plugin routes; the `X-EmDash-Request` header on session requests).
 *
 * permission-matrix.test.ts fails when a route, tool or token scope has no row here.
 */

import { EMDASH_DELETE_HOOK_HAS_ACTOR, EMDASH_HAS_EDITED_BY } from "./emdash-version.ts";

/** Who a route is for. */
export type Access = "public" | "editor" | "admin";

/** Every route EmVB declares (`server/plugin.ts`), including the 30 `mcp/<tool>` routes. */
export const ROUTE_ACCESS: Record<string, Access> = {
  // S-12: says the plugin is loaded, not which version.
  health: "public",
  version: "editor",
  "editor/config": "editor",
  "editor/extensions/render": "editor",
  "editor/extensions/sources": "editor",
  "editor/version-names": "editor",
  "editor/version-name": "editor",
  "editor/undo/read": "editor",
  "editor/undo/write": "editor",
  // The published Site styles; public pages render with them (drafts stay private).
  design: "public",
  "design/draft": "editor",
  "design/save": "editor",
  "design/publish": "editor",
  "design/history": "editor",
  "design/history/get": "editor",
  icons: "editor",
  "icons/upload": "editor",
  "icons/rename": "editor",
  "icons/delete": "editor",
  "saved-sections": "editor",
  "saved-sections/get": "editor",
  "saved-sections/save": "editor",
  "saved-sections/rename": "editor",
  "saved-sections/delete": "editor",
  proposals: "editor",
  "proposals/get": "editor",
  "proposals/create": "editor",
  // The reviewer closes a proposal in the editor, whoever proposed it (agents: author or admin).
  "proposals/withdraw": "editor",
  "proposals/accepted": "editor",
  presence: "editor",
  requests: "editor",
  "requests/create": "editor",
  "requests/cancel": "editor",
  // W-1072: pages load the font files from here.
  font: "public",
  fonts: "editor",
  "fonts/upload": "editor",
  "fonts/google": "editor",
  "fonts/delete": "editor",
  // W-463: the AI agents page and its settings are for admins.
  agents: "admin",
  "agents/save": "admin",
  // W-460: the version timeline's Agent badges; carries no settings.
  "agents/page": "editor",
  // QA_1.7 D-1: the whole site's EmVB data (every editor's requests and undo steps among it), and
  // an import that replaces Site styles: admins only.
  "data/export": "admin",
  "data/import": "admin",
  // D-056: the tools are for editors and above, by either door.
  "mcp/list_pages": "editor",
  "mcp/get_layout": "editor",
  "mcp/list_element_types": "editor",
  "mcp/get_site_styles": "editor",
  "mcp/list_section_recipes": "editor",
  "mcp/list_templates": "editor",
  "mcp/describe_page": "editor",
  "mcp/get_accessibility_findings": "editor",
  "mcp/list_versions": "editor",
  "mcp/list_saved_sections": "editor",
  "mcp/create_page": "editor",
  "mcp/add_element": "editor",
  "mcp/move_element": "editor",
  "mcp/update_element": "editor",
  "mcp/remove_element": "editor",
  "mcp/apply_section_recipe": "editor",
  "mcp/insert_template": "editor",
  "mcp/update_site_styles": "editor",
  "mcp/restore_version": "editor",
  "mcp/save_section": "editor",
  "mcp/insert_saved_section": "editor",
  "mcp/delete_saved_section": "editor",
  "mcp/publish_page": "editor",
  "mcp/publish_site_styles": "editor",
  "mcp/list_page_outline": "editor",
  "mcp/propose_changes": "editor",
  "mcp/get_proposal": "editor",
  "mcp/get_requests": "editor",
  "mcp/withdraw_proposal": "editor",
  "mcp/get_page_brief": "editor",
};

/** A refusal: the HTTP status and EmDash's or EmVB's error code. */
export type Refusal = { status: number; code: string };
export type Outcome = "ok" | Refusal;

const UNAUTHORIZED: Refusal = { status: 401, code: "UNAUTHORIZED" };
const FORBIDDEN: Refusal = { status: 403, code: "FORBIDDEN" };
const CSRF: Refusal = { status: 403, code: "CSRF_REJECTED" };
const SCOPE: Refusal = { status: 403, code: "INSUFFICIENT_SCOPE" };

/** EmDash roles (`@emdash-cms/auth` `Role`). */
export const ROLE = { subscriber: 10, contributor: 20, author: 30, editor: 40, admin: 50 } as const;
export type RoleName = keyof typeof ROLE;

/**
 * Callers of `/_emdash/api/plugins/emvb/<route>`. A session sends the CSRF header unless the row
 * says otherwise; an API token (Bearer) never needs it but must hold the `admin` scope.
 */
export type HttpActor = {
  role: RoleName | null;
  csrf: boolean;
  token?: string;
  expect: Record<Access, Outcome>;
};

const session = (role: RoleName | null, expect: Record<Access, Outcome>): HttpActor => ({
  role,
  csrf: true,
  expect,
});
const token = (scope: string, role: RoleName, expect: Record<Access, Outcome>): HttpActor => ({
  role,
  csrf: false,
  token: scope,
  expect,
});

/** Below editor: refused everywhere but the public routes. */
const BELOW = { public: "ok", editor: FORBIDDEN, admin: FORBIDDEN } as const;
/** A token without `admin` held by an editor: the role passes editor routes, the scope doesn't. */
const EDITOR_TOKEN = { public: "ok", editor: SCOPE, admin: FORBIDDEN } as const;
/** A token without `admin` held by an admin. */
const ADMIN_TOKEN = { public: "ok", editor: SCOPE, admin: SCOPE } as const;

export const HTTP_ACTORS: Record<string, HttpActor> = {
  anonymous: session(null, { public: "ok", editor: UNAUTHORIZED, admin: UNAUTHORIZED }),
  subscriber: session("subscriber", BELOW),
  contributor: session("contributor", BELOW),
  author: session("author", BELOW),
  editor: session("editor", { public: "ok", editor: "ok", admin: FORBIDDEN }),
  admin: session("admin", { public: "ok", editor: "ok", admin: "ok" }),
  // The permission is checked before the header, so an editor still reads FORBIDDEN on admin routes.
  "editor without the CSRF header": {
    ...session("editor", { public: "ok", editor: CSRF, admin: FORBIDDEN }),
    csrf: false,
  },
  "admin without the CSRF header": {
    ...session("admin", { public: "ok", editor: CSRF, admin: CSRF }),
    csrf: false,
  },
  "author without the CSRF header": { ...session("author", BELOW), csrf: false },
  // One row per EmDash API token scope (VALID_SCOPES) plus EmVB's plugin MCP scope, each held by
  // the highest role below admin that may hold it, else by an admin (SCOPE_MIN_ROLE).
  "token content:read": token("content:read", "editor", EDITOR_TOKEN),
  "token content:write": token("content:write", "editor", EDITOR_TOKEN),
  "token media:read": token("media:read", "editor", EDITOR_TOKEN),
  "token media:write": token("media:write", "editor", EDITOR_TOKEN),
  "token schema:read": token("schema:read", "editor", EDITOR_TOKEN),
  "token schema:write": token("schema:write", "admin", ADMIN_TOKEN),
  "token taxonomies:manage": token("taxonomies:manage", "editor", EDITOR_TOKEN),
  "token menus:manage": token("menus:manage", "editor", EDITOR_TOKEN),
  "token settings:read": token("settings:read", "editor", EDITOR_TOKEN),
  "token settings:manage": token("settings:manage", "admin", ADMIN_TOKEN),
  "token mcp:tools": token("mcp:tools", "admin", ADMIN_TOKEN),
  "token mcp:tools:emvb": token("mcp:tools:emvb", "editor", EDITOR_TOKEN),
  "token transfer:export": token("transfer:export", "admin", ADMIN_TOKEN),
  "token transfer:analyze": token("transfer:analyze", "admin", ADMIN_TOKEN),
  "token transfer:execute": token("transfer:execute", "admin", ADMIN_TOKEN),
  "token admin": token("admin", "admin", { public: "ok", editor: "ok", admin: "ok" }),
  // An author can't be issued `admin`, but a stale or forged grant still meets the role check.
  "token admin held by an author": token("admin", "author", BELOW),
};

/** Callers of EmDash's MCP endpoint (`/_emdash/api/mcp`), with agent access fully allowed. */
export type McpActor = {
  role: RoleName | null;
  /** Token scopes; absent for a signed-in session (OAuth in the admin's MCP client). */
  scopes?: string[];
  expect: "ok" | { http: 401 } | { code: string };
};

const NO_PERMISSION = { code: "INSUFFICIENT_PERMISSIONS" };
const NO_SCOPE = { code: "INSUFFICIENT_SCOPE" };

export const MCP_ACTORS: Record<string, McpActor> = {
  "editor, token mcp:tools:emvb": { role: "editor", scopes: ["mcp:tools:emvb"], expect: "ok" },
  "editor, token mcp:tools": { role: "editor", scopes: ["mcp:tools"], expect: "ok" },
  "editor, signed in": { role: "editor", expect: "ok" },
  // Discouraged by the guide, not refused.
  "admin, token mcp:tools:emvb": { role: "admin", scopes: ["mcp:tools:emvb"], expect: "ok" },
  anonymous: { role: null, expect: { http: 401 } },
  "subscriber, token mcp:tools:emvb": {
    role: "subscriber",
    scopes: ["mcp:tools:emvb"],
    expect: NO_PERMISSION,
  },
  "contributor, token mcp:tools:emvb": {
    role: "contributor",
    scopes: ["mcp:tools:emvb"],
    expect: NO_PERMISSION,
  },
  "author, token mcp:tools:emvb": {
    role: "author",
    scopes: ["mcp:tools:emvb"],
    expect: NO_PERMISSION,
  },
  "author, signed in": { role: "author", expect: NO_PERMISSION },
  "editor, token content:write": { role: "editor", scopes: ["content:write"], expect: NO_SCOPE },
  "editor, token mcp:tools:forms": {
    role: "editor",
    scopes: ["mcp:tools:forms"],
    expect: NO_SCOPE,
  },
  // `admin` does not stand in for the MCP scopes.
  "admin, token admin": { role: "admin", scopes: ["admin"], expect: NO_SCOPE },
};

/**
 * D-055: the admin setting each tool needs besides agent access. `access` tools run whenever
 * agents are on; publish tools also need their own switch.
 */
export type ToolGate = "access" | "publishPages" | "publishStyles";
export const TOOL_GATE: Record<string, ToolGate> = {
  list_pages: "access",
  get_layout: "access",
  list_element_types: "access",
  get_site_styles: "access",
  list_section_recipes: "access",
  list_templates: "access",
  describe_page: "access",
  get_accessibility_findings: "access",
  list_versions: "access",
  list_saved_sections: "access",
  create_page: "access",
  add_element: "access",
  move_element: "access",
  update_element: "access",
  remove_element: "access",
  apply_section_recipe: "access",
  insert_template: "access",
  update_site_styles: "access",
  restore_version: "access",
  save_section: "access",
  insert_saved_section: "access",
  delete_saved_section: "access",
  publish_page: "publishPages",
  publish_site_styles: "publishStyles",
  list_page_outline: "access",
  propose_changes: "access",
  get_proposal: "access",
  get_requests: "access",
  withdraw_proposal: "access",
  get_page_brief: "access",
};

export type AgentSettings = { mcpEnabled: boolean; publishPages: boolean; publishStyles: boolean };

/** D-055: what a tool call gets under these settings. */
export function toolOutcome(gate: ToolGate, s: AgentSettings): "ok" | { code: string } {
  if (!s.mcpEnabled) return { code: "FORBIDDEN" };
  if (gate !== "access" && !s[gate]) return { code: "PUBLISH_DISABLED" };
  return "ok";
}

/**
 * Content saves through EmDash that EmVB's `content:beforeSave` gates (D-020, D-061, S-04, S-08).
 * `editedBy` lists the room's other co-editors (EmDash 1.5 co-editing).
 */
export type SaveCase = {
  collection: "emvb_pages" | "emvb_theme_parts" | "listed" | "unlisted";
  role: RoleName;
  editedBy?: ("editor-2" | "contributor-2" | "missing-user")[];
  /** What the save changes: the layout (or canvas field) or only the title. */
  changes: "layout" | "title";
  expect: "saved" | "rejected";
};

/** A lower-role co-editor in the room: rejected where EmDash has co-editing; 1.4 lists no room. */
const roomed: SaveCase["expect"] = EMDASH_HAS_EDITED_BY ? "rejected" : "saved";

const layoutSaves = (collection: SaveCase["collection"]): SaveCase[] => [
  { collection, role: "contributor", changes: "layout", expect: "rejected" },
  { collection, role: "author", changes: "layout", expect: "rejected" },
  { collection, role: "editor", changes: "layout", expect: "saved" },
  { collection, role: "admin", changes: "layout", expect: "saved" },
  // S-04: a lower-role co-editor makes the whole room's save a lower-role save.
  {
    collection,
    role: "editor",
    editedBy: ["contributor-2"],
    changes: "layout",
    expect: roomed,
  },
  { collection, role: "admin", editedBy: ["editor-2"], changes: "layout", expect: "saved" },
  // Fail closed: a co-editor EmVB can't look up counts as lower-role.
  { collection, role: "editor", editedBy: ["missing-user"], changes: "layout", expect: roomed },
];

export const SAVES: SaveCase[] = [
  ...layoutSaves("emvb_pages"),
  ...layoutSaves("emvb_theme_parts"),
  // D-020: EmVB pages and theme parts are editor-only as a whole, title included.
  { collection: "emvb_pages", role: "author", changes: "title", expect: "rejected" },
  // W-898 / D-061: a host collection listed in `canvasCollections`.
  ...layoutSaves("listed"),
  // D-061: lower roles still edit the rest of a host entry.
  { collection: "listed", role: "author", changes: "title", expect: "saved" },
  {
    collection: "listed",
    role: "editor",
    editedBy: ["contributor-2"],
    changes: "title",
    expect: "saved",
  },
  // S-08: a collection with an `emvb:canvas` field that the site forgot to list.
  ...layoutSaves("unlisted"),
  { collection: "unlisted", role: "author", changes: "title", expect: "saved" },
];

/**
 * D-055: EmDash's own MCP tools (`content_publish`) publishing an entry that holds an EmVB layout.
 * People publishing from the admin are never held back by the agent settings.
 */
export type PublishCase = {
  collection: "emvb_pages" | "emvb_theme_parts" | "listed" | "unlisted";
  via: "mcp" | "admin";
  /** The agent settings that let it through; any other combination refuses it. */
  allowedWhen: "always" | "agents may publish pages";
  /** Set when behaviour knowingly differs from the documented intent; see the report. */
  knownDeviation?: string;
};

export const PUBLISHES: PublishCase[] = [
  { collection: "emvb_pages", via: "mcp", allowedWhen: "agents may publish pages" },
  { collection: "emvb_theme_parts", via: "mcp", allowedWhen: "agents may publish pages" },
  { collection: "listed", via: "mcp", allowedWhen: "agents may publish pages" },
  // S17-03 (W-1176 PM-1): unlisted collections are gated too, as the save check is since S-08.
  { collection: "unlisted", via: "mcp", allowedWhen: "agents may publish pages" },
  { collection: "emvb_pages", via: "admin", allowedWhen: "always" },
  { collection: "listed", via: "admin", allowedWhen: "always" },
];

/**
 * Things that belong to one person (S-01, S-09, W-1109): what another editor and an admin get
 * when they reach for someone else's. `hidden` means the call succeeds without showing it.
 */
export type Owned = "ok" | "hidden" | { code: string };
export const OWNED: Record<string, { "another editor": Owned; admin: Owned }> = {
  // co-design.md: "Cancel removes one; an admin can also cancel anyone's."
  "requests/cancel": { "another editor": { code: "NOT_FOUND" }, admin: "ok" },
  // co-design.md: "the tab lists only your requests".
  requests: { "another editor": "hidden", admin: "hidden" },
  // S-01: `get_requests` never returns anyone else's, admins' agents included.
  "mcp get_requests": { "another editor": "hidden", admin: "hidden" },
  // S-01: a proposal answers only the caller's own request.
  "mcp propose_changes with someone else's requestId": {
    "another editor": { code: "NOT_FOUND" },
    admin: { code: "NOT_FOUND" },
  },
  // S-09: "an agent withdraws its own person's proposals; an admin's agent, any".
  "mcp withdraw_proposal": { "another editor": { code: "FORBIDDEN" }, admin: "ok" },
  // W-1109: undo history is kept per person.
  "editor/undo/read": { "another editor": "hidden", admin: "hidden" },
};

/**
 * Layout writes through EmDash's own MCP content tools (`content_create`, `content_update`), which
 * reach EmVB pages without EmVB's tools. The AI agents master switch reads "Let AI agents edit
 * EmVB pages" (off by default): W-1175 (PM-2, Charles 2026-12-04) refuses them while it is off.
 * `changes: "title"` sends the stored layout unchanged with a new title. The cases send the actor
 * with `source: "mcp"`; EmDash 1.4–1.8's MCP tools don't set it on saves yet, so on a real site
 * these still go through (pinned in agent-gates.test.ts).
 */
export type McpSaveCase = {
  collection: "emvb_pages" | "emvb_theme_parts" | "listed" | "unlisted";
  changes?: "layout" | "title";
  allowedWhen: "always" | "agent access on";
  knownDeviation?: string;
};
export const MCP_SAVES: McpSaveCase[] = [
  { collection: "emvb_pages", allowedWhen: "agent access on" },
  { collection: "emvb_theme_parts", allowedWhen: "agent access on" },
  { collection: "listed", allowedWhen: "agent access on" },
  // S-08: listed in `canvasCollections` or not.
  { collection: "unlisted", allowedWhen: "agent access on" },
  // A host entry's other fields stay the agent's to edit; an EmVB page is EmVB's throughout.
  { collection: "listed", changes: "title", allowedWhen: "always" },
  { collection: "emvb_pages", changes: "title", allowedWhen: "agent access on" },
];

/**
 * W-1175: unpublishing or deleting an entry that holds an EmVB layout through EmDash's MCP needs
 * what publishing needs (agent access and "Agents may publish pages"). People are never held back.
 */
export type McpRemoveCase = {
  collection: "emvb_pages" | "emvb_theme_parts" | "listed" | "unlisted";
  action: "unpublish" | "delete";
  via: "mcp" | "admin";
  allowedWhen: "always" | "agents may publish pages";
  knownDeviation?: string;
};
const REMOVED = ["emvb_pages", "emvb_theme_parts", "listed", "unlisted"] as const;
export const MCP_REMOVES: McpRemoveCase[] = [
  ...REMOVED.map((collection): McpRemoveCase => ({
    collection,
    action: "unpublish",
    via: "mcp",
    allowedWhen: "agents may publish pages",
  })),
  // EmDash 1.4–1.7 run `content:beforeDelete` without the actor or origin, so EmVB can't tell an
  // agent's delete from a person's (see `beforeDelete` in agent-settings.ts); 1.8 passes it (W-1191).
  ...REMOVED.map((collection): McpRemoveCase =>
    EMDASH_DELETE_HOOK_HAS_ACTOR
      ? { collection, action: "delete", via: "mcp", allowedWhen: "agents may publish pages" }
      : {
          collection,
          action: "delete",
          via: "mcp",
          allowedWhen: "always",
          knownDeviation: "EmDash's delete hook gets no actor",
        },
  ),
  { collection: "emvb_pages", action: "unpublish", via: "admin", allowedWhen: "always" },
  { collection: "emvb_pages", action: "delete", via: "admin", allowedWhen: "always" },
];
