import { loopCollectionSlugs, setLoopCollections } from "../core/loop-collections.ts";
import { setGeoTrust } from "../core/geo-trust.ts";
import { setVisitorCookie } from "../core/visitor-cookie.ts";
import {
  proposalCreateRoute,
  proposalGetRoute,
  proposalsRoute,
  proposalAcceptedRoute,
  proposalWithdrawRoute,
} from "./proposals.ts";
import { presenceRoute } from "./presence.ts";
import { requestCancelRoute, requestCreateRoute, requestsRoute } from "./requests.ts";
import { definePlugin } from "emdash";
import { ADMIN_ENTRY, PLUGIN_ID, PLUGIN_VERSION } from "../constants.ts";
import {
  designDraftRoute,
  designHistoryGetRoute,
  designHistoryRoute,
  designPublishRoute,
  designRoute,
  designSaveRoute,
} from "./design-routes.ts";
import {
  savedSectionDeleteRoute,
  savedSectionGetRoute,
  savedSectionRenameRoute,
  savedSectionSaveRoute,
  savedSectionsRoute,
} from "./saved-sections.ts";
import { iconDeleteRoute, iconRenameRoute, iconUploadRoute, iconsRoute } from "./icon-routes.ts";
import {
  fontDeleteRoute,
  fontGoogleRoute,
  fontRoute,
  fontsRoute,
  fontUploadRoute,
} from "./font-routes.ts";
import { beforeSave } from "./hooks.ts";
import {
  agentsRoute,
  agentsSaveRoute,
  beforeDelete,
  beforePublish,
  pageAgentVersionsRoute,
} from "./agent-settings.ts";
import { canvasStyleUrls } from "../core/canvas-styles.ts";
import { canvasCollectionSlugs, setCanvasCollections } from "../core/canvas-collections.ts";
import { manifestsFromOptions } from "../core/extensions/index.ts";
import { extensionRenderRoute, extensionSourcesRoute } from "./extension-routes.ts";
import { TOOLS } from "../mcp/tools.ts";
import { mcpRoutes, mcpToolConfig } from "./mcp-routes.ts";
import { versionNameRoute, versionNamesRoute } from "./version-names.ts";
import { undoCheckpointReadRoute, undoCheckpointWriteRoute } from "./undo-checkpoints.ts";
import { forgetDeletedEntry } from "./deleted-entries.ts";
import { dataExportRoute, dataImportRoute } from "./emvb-data.ts";

/** W-1005: the name and description EmDash 1.5 shows for the plugin. */
export const PLUGIN_META = {
  displayName: "EmVB",
  description: "Visual page builder: pages, theme parts and site styles, edited on a live canvas.",
};

export function createPlugin(
  options: {
    canvasStyles?: unknown;
    canvasCollections?: unknown;
    extensions?: unknown;
    trustGeoHeaders?: unknown;
    loopCollections?: unknown;
    visitorCookie?: unknown;
    visitorCookieConsent?: unknown;
  } = {},
) {
  setGeoTrust(options.trustGeoHeaders);
  setVisitorCookie(options.visitorCookie, options.visitorCookieConsent);
  setLoopCollections(options.loopCollections);
  setCanvasCollections(options.canvasCollections);
  const canvasStyles = canvasStyleUrls(options.canvasStyles);
  const canvasCollections = canvasCollectionSlugs(options.canvasCollections);
  // W-1138: the editor's Collection picker lists only these when the host set them.
  const loopCollections = loopCollectionSlugs(options.loopCollections);
  const extensions = manifestsFromOptions(options.extensions);
  return definePlugin({
    // W-1005: EmDash 1.5 shows these on its plugins screen; 1.4 ignores them. Spread from a
    // constant because 1.4's types don't list them.
    ...PLUGIN_META,
    id: PLUGIN_ID,
    version: PLUGIN_VERSION,
    capabilities: [
      "content:read",
      // W-898: find host fields that use the emvb:canvas widget.
      "schema:read",
      "content:write",
      "content:publish",
      "content:revisions:read",
      "hooks.content-policy:register",
      // W-991 (S-04): check every co-editor EmDash 1.5 lists in a save's `editedBy`.
      "users:read",
    ],
    // W-239: uploaded SVG icons (EmDash's media library refuses SVG by default).
    storage: {
      design: { indexes: [] },
      icons: { indexes: ["uploadedAt"] },
      // W-1072: custom font files (EmDash's media library refuses font/woff2).
      fonts: { indexes: ["uploadedAt"] },
      // D-057: agent changes and the site styles history.
      agentlog: { indexes: ["at", "pageId"] },
      designhistory: { indexes: ["at"] },
      // W-1128: `entry` finds an entry's rows when it is deleted for good.
      versionnames: { indexes: ["entry"] },
      undo: { indexes: ["entry"] },
      // W-875 (D-060): saved sections, by name, per site.
      emvb_saved_sections: { indexes: ["updatedAt"] },
      emvb_proposals: { indexes: ["createdAt"] },
      // W-931: prompt relay requests for bring-your-own agents.
      emvb_requests: { indexes: ["createdAt"] },
    },
    hooks: {
      "content:beforeSave": {
        handler: (event, ctx) => beforeSave(event, ctx, canvasCollections),
        errorPolicy: "abort",
      },
      "content:afterDelete": { handler: forgetDeletedEntry },
      // D-055: EmDash's own MCP tools can't publish EmVB pages unless the admin allowed it.
      "content:beforePublish": {
        handler: (event, ctx) => beforePublish(event, ctx),
      },
      // W-1175 (S17-02): the scheduler publishes with its own origin, so an agent's schedule is
      // checked when it is made.
      "content:beforeSchedule": {
        handler: (event, ctx) => beforePublish(event, ctx),
      },
      // W-1175: an agent's unpublish or delete needs what publishing needs.
      "content:beforeUnpublish": {
        handler: (event, ctx) => beforePublish(event, ctx, "unpublish"),
      },
      "content:beforeDelete": { handler: beforeDelete },
    },
    admin: {
      entry: ADMIN_ENTRY,
      pages: [
        { path: "/pages", label: "Pages VisualBuilder", icon: "layout" },
        { path: "/theme", label: "Theme Builder", icon: "layout" },
        { path: "/agents", label: "AI agents", icon: "layout" },
        { path: "/collections", label: "Host collections", icon: "layout" },
      ],
      fieldWidgets: [
        { name: "layout", label: "EmVB page (read-only)", fieldTypes: ["json"] },
        { name: "canvas", label: "Edit with EmVB", fieldTypes: ["json"] },
      ],
    },
    routes: {
      // S-12 (W-1001): the public check says the plugin is loaded, not which version (a version
      // tells an attacker which advisories apply); editors read it from `version`.
      health: {
        public: true,
        handler: async () => ({ ok: true, plugin: PLUGIN_ID }),
      },
      version: {
        permission: "content:edit_any",
        handler: async () => ({ plugin: PLUGIN_ID, version: PLUGIN_VERSION }),
      },
      // W-327: what the editor needs from the host's `emvb()` options. S-12 (W-1001): without a
      // permission the route was admin-only, so an editor's canvas lacked the site's styles.
      "editor/config": {
        permission: "content:edit_any",
        handler: async () => ({
          canvasStyles,
          canvasCollections,
          extensions,
          ...(loopCollections ? { loopCollections } : {}),
        }),
      },
      "editor/extensions/render": extensionRenderRoute,
      // W-1088 (#36): the values of the sources the extension panels name.
      "editor/extensions/sources": extensionSourcesRoute(extensions),
      "editor/version-names": versionNamesRoute,
      "editor/version-name": versionNameRoute,
      "editor/undo/read": undoCheckpointReadRoute,
      "editor/undo/write": undoCheckpointWriteRoute,
      design: designRoute,
      "design/draft": designDraftRoute,
      "design/save": designSaveRoute,
      "design/publish": designPublishRoute,
      // W-1147: the Site styles history; restoring saves through design/save as a draft.
      "design/history": designHistoryRoute,
      "design/history/get": designHistoryGetRoute,
      icons: iconsRoute,
      "saved-sections": savedSectionsRoute,
      proposals: proposalsRoute,
      "proposals/get": proposalGetRoute,
      "proposals/create": proposalCreateRoute,
      "proposals/withdraw": proposalWithdrawRoute,
      "proposals/accepted": proposalAcceptedRoute,
      presence: presenceRoute,
      requests: requestsRoute,
      "requests/create": requestCreateRoute,
      "requests/cancel": requestCancelRoute,
      "saved-sections/get": savedSectionGetRoute,
      "saved-sections/save": savedSectionSaveRoute,
      "saved-sections/rename": savedSectionRenameRoute,
      "saved-sections/delete": savedSectionDeleteRoute,
      "icons/upload": iconUploadRoute,
      "icons/rename": iconRenameRoute,
      "icons/delete": iconDeleteRoute,
      // W-1072: custom fonts. `font` is public: pages load the files from it.
      font: fontRoute,
      "fonts/upload": fontUploadRoute,
      "fonts/google": fontGoogleRoute,
      // W-1126: list stored font files and delete unused ones.
      fonts: fontsRoute,
      "fonts/delete": fontDeleteRoute,
      // W-463: the Agents tab (admins only).
      agents: agentsRoute,
      "agents/save": agentsSaveRoute,
      "agents/page": pageAgentVersionsRoute,
      // QA_1.7 D-1: EmDash's site export leaves plugin storage out; admins move it with these.
      "data/export": dataExportRoute,
      "data/import": dataImportRoute,
      // R1 D-054: EmDash's /_emdash/api/mcp lists these as emvb__<tool> (EmDash 1.2+, mcp: true).
      ...mcpRoutes(TOOLS),
    },
    mcp: mcpToolConfig(TOOLS),
  });
}
