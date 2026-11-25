import { expect, test, type APIRequestContext } from "@playwright/test";
import { api, createThemePart, publishThemePart, setUpEmvbOnce } from "./support/api.ts";
import { unique } from "./support/helpers.ts";
import { uploadEmvbPixel } from "./support/media.ts";

setUpEmvbOnce();

async function publishPost(
  request: APIRequestContext,
  slug: string,
  title: string,
  category: string,
  bylineId?: string,
) {
  const created = await api(request, "POST", "/_emdash/api/content/posts", {
    slug,
    data: { title },
    taxonomies: { category: [category] },
    ...(bylineId ? { bylines: [{ bylineId }] } : {}),
  });
  expect(created.status).toBe(201);
  const body = created.json?.["data"] as { item?: { id?: string } } | undefined;
  const id = body?.item?.id;
  if (!id) throw new Error("No id returned for the test post.");
  const path = `/_emdash/api/content/posts/${id}`;
  const current = await api(request, "GET", path);
  const revision = (current.json?.["data"] as Record<string, unknown> | undefined)?.["_rev"];
  expect((await api(request, "POST", `${path}/publish`, { _rev: revision })).status).toBe(200);
  return id;
}

test("W-1112: Single Post shows byline details and related posts by category", async ({
  page,
  request,
}) => {
  const slug = `related-${unique()}`;
  const media = await uploadEmvbPixel(request);
  const author = await api(request, "POST", "/_emdash/api/admin/bylines", {
    slug,
    isGuest: true,
    displayName: "A guest author",
    bio: "Writes about local history.",
    avatarMediaId: media.id,
  });
  expect(author.status).toBe(201);
  const byline = author.json?.["data"] as { id?: string } | undefined;
  expect(byline?.id).toBeTruthy();
  const currentId = await publishPost(request, slug, "Main article", "general", byline?.id);
  await publishPost(request, `${slug}-shared`, "A related article", "general");
  await publishPost(request, `${slug}-different`, "A different article", "updates");
  const part = await createThemePart(request, {
    title: "Related posts and author",
    partType: "single_post",
    slug: `part-${slug}`,
    conditions: {
      schemaVersion: 1,
      rules: [
        {
          id: "one-entry",
          op: "include",
          group: "singular",
          name: "entry",
          args: { collection: "posts", id: currentId },
        },
      ],
    },
    layout: {
      schemaVersion: 18,
      root: {
        id: "root0001",
        type: "container",
        props: {},
        children: [
          {
            id: "author01",
            type: "post-author",
            props: { showBio: true, showAvatar: true },
          },
          {
            id: "related1",
            type: "loop",
            props: { relatedBy: "category", limit: 5 },
            children: [{ id: "postlink", type: "post-link", props: {} }],
          },
        ],
      },
    },
  });
  await publishThemePart(request, part);
  await page.goto(`/posts/${slug}`);

  const details = page.locator("[data-emvb-author-details]");
  await expect(details.getByText("A guest author", { exact: true })).toBeVisible();
  await expect(details.getByText("Writes about local history.")).toBeVisible();
  await expect(details.locator("img")).toHaveAttribute("alt", "");
  await expect
    .poll(() => details.locator("img").evaluate((img) => (img as HTMLImageElement).naturalWidth))
    .toBe(1);
  const list = page.locator(".emvb-loop");
  await expect(list.getByRole("link", { name: "A related article" })).toHaveAttribute(
    "href",
    `/posts/${slug}-shared`,
  );
  await expect(list.getByRole("link", { name: "Main article" })).toHaveCount(0);
  await expect(list.getByRole("link", { name: "A different article" })).toHaveCount(0);
});
