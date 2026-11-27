import { visitorText } from "../visitor-text.ts";

/** A parent page with a published route, in navigation order. */
export type BreadcrumbParent = { label: string; href: string };
export type BreadcrumbTrail = { parents: readonly BreadcrumbParent[]; current: string };

export function breadcrumbsForPage(
  path: string,
  title: string,
  collection: string | undefined,
  parents?: readonly BreadcrumbParent[],
  /** W-1128: the page's language, for the stock "Home" and "Posts" labels. */
  lang?: string,
): BreadcrumbTrail | undefined {
  if (/^\/+$/u.test(path) || !title.trim()) return undefined;
  // Stock posts have an archive. Routes under custom collections come from the host.
  const stock: BreadcrumbParent[] = [{ label: visitorText("Home", lang), href: "/" }];
  if (collection === "posts" && path.startsWith("/posts/")) {
    stock.push({ label: visitorText("Posts", lang), href: "/posts" });
  }
  return { parents: parents ?? stock, current: title };
}
