import {
  clipText,
  entryImageValue,
  loopPermalink,
  mediaUrlOf,
  type ThemePostFields,
} from "../core/index.ts";
import { isRecord } from "../core/record.ts";

/**
 * Pull a sanitized-ready image URL + alt from an EmDash media / image field value. W-1090 (#32):
 * a local upload picked in EmDash's admin has no `src`, only its storage key.
 */
export function mediaFieldsFrom(value: unknown): {
  featuredImageUrl?: string;
  featuredImageAlt?: string;
} {
  if (!value || typeof value !== "object") return {};
  const alt = (value as { alt?: unknown }).alt;
  const featuredImageAlt = typeof alt === "string" && alt.trim() ? alt.trim() : undefined;
  return { featuredImageUrl: mediaUrlOf(value), featuredImageAlt };
}

/**
 * An entry timestamp as an ISO string (W-302). EmDash hands system dates (`updatedAt`,
 * `publishedAt`) to templates as `Date` objects, so `String()` gave "Sun Sep 06 2026 …".
 */
export function entryTimestamp(value: unknown): string | undefined {
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? undefined : value.toISOString();
  return typeof value === "string" && value.trim() ? value.trim() : undefined;
}

/**
 * Normalize an EmDash posts collection entry (or plain data bag) into ThemePostFields.
 * Permalink defaults to `/posts/{slug}` to match the demo routes.
 */
export function themePostFromEntry(
  entry: { id?: string; data?: Record<string, unknown> } | Record<string, unknown>,
  options: {
    permalinkPrefix?: string;
    /** W-330: a Loop's link pattern, e.g. `/team/{slug}`. */
    permalinkPattern?: string;
    /** W-330: the field with the entry's image, instead of the automatic one (W-1090). */
    imageField?: string;
    /** W-330: the field with the entry's excerpt, instead of `excerpt`. */
    excerptField?: string;
  } = {},
): ThemePostFields | null {
  const data =
    "data" in entry && entry.data && typeof entry.data === "object"
      ? (entry.data as Record<string, unknown>)
      : (entry as Record<string, unknown>);
  const id = String(data["id"] ?? ("id" in entry ? entry.id : "") ?? "");
  const slug = typeof data["slug"] === "string" ? data["slug"] : id;
  if (!slug && !id) return null;
  const title = typeof data["title"] === "string" ? data["title"] : "";
  const excerptValue = data[options.excerptField ?? "excerpt"];
  const excerpt = typeof excerptValue === "string" ? excerptValue : "";
  const content = data["content"] ?? "";
  const prefix = options.permalinkPrefix ?? "/posts";
  const permalink = options.permalinkPattern
    ? loopPermalink(options.permalinkPattern, { slug: slug || id, id: id || slug })
    : `${prefix.replace(/\/$/, "")}/${slug || id}`;
  // W-1090 (#32): unset reads featured_image, else the entry's first image field.
  const media = mediaFieldsFrom(entryImageValue(data, options.imageField));
  // W-303: EmDash's own publish date is `data.publishedAt`, a `Date`; a custom field may be text.
  const publishedAt = ["published_at", "publishedAt", "date"]
    .map((key) => entryTimestamp(data[key]))
    .find(Boolean);
  const authorName = authorFrom(data);
  const byline = data["byline"] as Record<string, unknown> | null | undefined;
  const bylineName = byline ? firstString(byline, ["displayName"]) : undefined;
  const matchingByline = byline && authorName && authorName === bylineName ? byline : undefined;
  const authorUrl =
    firstString(data, ["author_url", "authorUrl"]) ??
    (matchingByline ? firstString(matchingByline, ["websiteUrl"]) : undefined);
  const authorBio = matchingByline ? firstString(matchingByline, ["bio"]) : undefined;
  const authorAvatarUrl = matchingByline
    ? mediaUrlOf({
        id: matchingByline["avatarMediaId"],
        meta: { storageKey: matchingByline["avatarStorageKey"] },
      })
    : undefined;
  const fields = plainFieldsOf(data);
  const taxonomyTerms = termsFrom(data["terms"]);
  return {
    id: id || slug,
    slug: slug || id,
    title,
    excerpt,
    content,
    permalink,
    ...(publishedAt ? { publishedAt } : {}),
    ...(authorName ? { authorName } : {}),
    ...(authorUrl ? { authorUrl } : {}),
    ...(authorBio ? { authorBio: clipText(authorBio, 2_000) } : {}),
    ...(authorAvatarUrl ? { authorAvatarUrl } : {}),
    ...(taxonomyTerms ? { taxonomyTerms } : {}),
    ...media,
    ...(Object.keys(fields).length > 0 ? { fields } : {}),
  };
}

function termsFrom(value: unknown): ThemePostFields["taxonomyTerms"] {
  if (!isRecord(value)) return undefined;
  const category = taxonomySlugs(value["category"]);
  const tag = taxonomySlugs(value["tag"]);
  if (category.length === 0 && tag.length === 0) return undefined;
  return { ...(category.length > 0 ? { category } : {}), ...(tag.length > 0 ? { tag } : {}) };
}

function taxonomySlugs(found: unknown): string[] {
  if (!Array.isArray(found)) return [];
  const slugs = new Set<string>();
  for (const term of found) {
    const slug = isRecord(term) ? term["slug"] : undefined;
    if (typeof slug === "string" && slug) slugs.add(slug);
    if (slugs.size === 12) break;
  }
  return [...slugs];
}

/** Field names a binding may read; EmDash's internal fields are left out. */
const FIELD_NAME = /^[A-Za-z][A-Za-z0-9_.-]{0,63}$/;
/** Already on ThemePostFields under their own names. */
const MAPPED = new Set(["id", "slug", "title", "excerpt", "content"]);

/**
 * The entry's plain fields for data bindings (W-307): text, numbers, true/false, and an image
 * field's URL. Rich text and other objects are left out; at most 100 fields, text cut at 2000.
 */
export function plainFieldsOf(
  data: Record<string, unknown>,
): Record<string, string | number | boolean> {
  const fields: Record<string, string | number | boolean> = {};
  for (const [key, value] of Object.entries(data)) {
    if (Object.keys(fields).length >= 100) break;
    if (!FIELD_NAME.test(key) || MAPPED.has(key)) continue;
    if (typeof value === "string") fields[key] = clipText(value, 2000);
    else if (typeof value === "number" && Number.isFinite(value)) fields[key] = value;
    else if (typeof value === "boolean") fields[key] = value;
    else if (value instanceof Date) {
      const iso = entryTimestamp(value);
      if (iso) fields[key] = iso;
    } else if (value && typeof value === "object" && !Array.isArray(value)) {
      const url = mediaFieldsFrom(value).featuredImageUrl;
      if (url) fields[key] = url;
    }
  }
  return fields;
}

function firstString(data: Record<string, unknown>, keys: string[]): string | undefined {
  for (const key of keys) {
    const value = data[key];
    if (typeof value === "string" && value.trim()) return value.trim();
  }
  return undefined;
}

function authorFrom(data: Record<string, unknown>): string | undefined {
  const direct = firstString(data, ["author_name", "authorName"]);
  if (direct) return direct;
  const author = data["author"];
  if (typeof author === "string" && author.trim()) return author.trim();
  if (author && typeof author === "object" && "name" in author) {
    const name = (author as { name?: unknown }).name;
    if (typeof name === "string" && name.trim()) return name.trim();
  }
  // W-304: EmDash hydrates the primary byline onto `data.byline` (a BylineSummary).
  const byline = data["byline"];
  if (byline && typeof byline === "object" && "displayName" in byline) {
    const name = (byline as { displayName?: unknown }).displayName;
    if (typeof name === "string" && name.trim()) return name.trim();
  }
  return undefined;
}
