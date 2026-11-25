/** A parent page with a published route, in navigation order. */
export type BreadcrumbParent = { label: string; href: string };
export type BreadcrumbTrail = { parents: readonly BreadcrumbParent[]; current: string };

export function breadcrumbsForPage(
  path: string,
  title: string,
  collection: string | undefined,
  parents?: readonly BreadcrumbParent[],
): BreadcrumbTrail | undefined {
  if (/^\/+$/u.test(path) || !title.trim()) return undefined;
  // Stock posts have an archive. Routes under custom collections come from the host.
  const stock: BreadcrumbParent[] = [{ label: "Home", href: "/" }];
  if (collection === "posts" && path.startsWith("/posts/")) {
    stock.push({ label: "Posts", href: "/posts" });
  }
  return { parents: parents ?? stock, current: title };
}
