export const PLUGIN_ID = "emvb";
export const PLUGIN_VERSION = "1.4.2";
export const PACKAGE_NAME = "@perkyzz/emvb";
export const ADMIN_ENTRY = `${PACKAGE_NAME}/admin`;
export const PAGES_COLLECTION = "emvb_pages";
/** Hidden collection for Header/Footer theme parts (D-TB-03). Not public URLs. */
export const THEME_PARTS_COLLECTION = "emvb_theme_parts";
/** EDITOR in EmDash's RBAC (`packages/auth/src/rbac.ts`); EmVB is for editors and above (D-020). */
export const EDITOR_ROLE = 40;
export const DESIGN_KEY = "system";
/** Editor working copy. The public route keeps reading `DESIGN_KEY` (W-100). */
export const DESIGN_DRAFT_KEY = "draft";
export const MAX_VERSION_NAME_LENGTH = 80;

/** Leaves room for JSON escaping in a D1 plugin-storage row. */
export const MAX_UNDO_CHECKPOINT_BYTES = 600 * 1024;
