import {
  decodeSlug,
  getEmDashCollection,
  getEmDashEntry,
  getI18nConfig,
  getSiteSettings,
  getTaxonomyTermsWithCacheHint,
  getTerm,
  getTranslations,
} from "emdash";
import { getPublicPluginApiRouteHandler } from "emdash/plugin-utils";

/**
 * How the Astro adapter reads EmDash content (W-359). The default calls EmDash.
 * Tests pass a fake. This is not a host export.
 */
export type ContentPort = {
  decodeSlug: typeof decodeSlug;
  getEntry: typeof getEmDashEntry;
  getCollection: typeof getEmDashCollection;
  getTerm: typeof getTerm;
  getTaxonomyTerms?: typeof getTaxonomyTermsWithCacheHint;
  getSiteSettings: typeof getSiteSettings;
  pluginHandler: typeof getPublicPluginApiRouteHandler;
  /** W-937: an entry's languages, for the Language switcher. Optional for older fakes. */
  getTranslations?: typeof getTranslations;
  getI18nConfig?: typeof getI18nConfig;
};

export const emdashContent: ContentPort = {
  decodeSlug,
  getEntry: getEmDashEntry,
  getCollection: getEmDashCollection,
  getTerm,
  getTaxonomyTerms: getTaxonomyTermsWithCacheHint,
  getSiteSettings,
  pluginHandler: getPublicPluginApiRouteHandler,
  getTranslations,
  getI18nConfig,
};
