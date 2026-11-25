import { describe, expect, test } from "bun:test";
import { mediaFieldsFrom, plainFieldsOf, themePostFromEntry } from "./theme-posts.ts";

describe("themePostFromEntry", () => {
  test("maps EmDash entry data to ThemePostFields", () => {
    const post = themePostFromEntry({
      id: "welcome",
      data: {
        id: "01WELCOME",
        slug: "welcome",
        title: "Welcome",
        excerpt: "Hi",
        content: [{ _type: "block", style: "normal", children: [{ text: "Body" }] }],
        featured_image: { id: "m1", src: "/media/hero.jpg", alt: "Hero" },
      },
    });
    expect(post).toMatchObject({
      id: "01WELCOME",
      slug: "welcome",
      title: "Welcome",
      excerpt: "Hi",
      permalink: "/posts/welcome",
      featuredImageUrl: "/media/hero.jpg",
      featuredImageAlt: "Hero",
    });
  });

  test("W-303: EmDash's publishedAt Date becomes an ISO publish date", () => {
    const post = themePostFromEntry({
      id: "welcome",
      data: { id: "01WELCOME", slug: "welcome", publishedAt: new Date("2026-09-06T12:00:00Z") },
    });
    expect(post?.publishedAt).toBe("2026-09-06T12:00:00.000Z");
    // A text date field still wins, and an invalid Date is no date.
    expect(
      themePostFromEntry({ slug: "a", published_at: "2026-01-02", publishedAt: new Date(0) })
        ?.publishedAt,
    ).toBe("2026-01-02");
    expect(themePostFromEntry({ slug: "a", publishedAt: new Date("nope") })?.publishedAt).toBe(
      undefined,
    );
  });

  test("W-304: the author comes from EmDash's hydrated byline", () => {
    const post = themePostFromEntry({
      id: "welcome",
      data: { id: "01WELCOME", slug: "welcome", byline: { id: "b1", displayName: " Ada " } },
    });
    expect(post?.authorName).toBe("Ada");
    expect(
      themePostFromEntry({ slug: "a", author_name: "Field", byline: { displayName: "Byline" } })
        ?.authorName,
    ).toBe("Field");
  });

  test("W-1121: an author link belongs to the author displayed for the entry", () => {
    const byline = { displayName: "Ada", websiteUrl: "https://example.com/ada" };
    expect(themePostFromEntry({ slug: "a", byline })?.authorUrl).toBe(byline.websiteUrl);
    expect(
      themePostFromEntry({ slug: "a", author_name: "Guest", byline })?.authorUrl,
    ).toBeUndefined();
    expect(
      themePostFromEntry({ slug: "a", author_name: "Guest", author_url: "/guest", byline })
        ?.authorUrl,
    ).toBe("/guest");
  });

  test("a plain data bag with missing fields gets empty text and the given permalink prefix", () => {
    expect(themePostFromEntry({ slug: "hello", title: 5 }, { permalinkPrefix: "/blog/" })).toEqual({
      id: "hello",
      slug: "hello",
      title: "",
      excerpt: "",
      content: "",
      permalink: "/blog/hello",
    });
  });

  test("an entry with neither id nor slug is not a post", () => {
    expect(themePostFromEntry({ data: { title: "Orphan" } })).toBeNull();
  });

  test("mediaFieldsFrom skips blank URLs, trims, and drops a blank alt", () => {
    expect(mediaFieldsFrom({ src: "  ", url: "", previewUrl: " /p.jpg ", alt: "   " })).toEqual({
      featuredImageUrl: "/p.jpg",
      featuredImageAlt: undefined,
    });
    expect(mediaFieldsFrom("/raw.jpg")).toEqual({});
  });

  test("mediaFieldsFrom prefers src then url", () => {
    expect(mediaFieldsFrom({ url: "https://cdn.example/a.jpg" }).featuredImageUrl).toBe(
      "https://cdn.example/a.jpg",
    );
    expect(mediaFieldsFrom({ src: "/a.jpg", url: "/b.jpg" }).featuredImageUrl).toBe("/a.jpg");
  });
});

describe("plain fields for data bindings (W-307)", () => {
  test("keeps text, numbers, booleans, dates and image URLs; drops rich text", () => {
    const fields = plainFieldsOf({
      role: "Engineer",
      years: 4,
      active: true,
      joined: new Date("2026-01-02T00:00:00Z"),
      photo: { src: "/team/ada.jpg" },
      bio: [{ _type: "block" }],
      "1bad": "x",
    });
    expect(fields).toEqual({
      role: "Engineer",
      years: 4,
      active: true,
      joined: "2026-01-02T00:00:00.000Z",
      photo: "/team/ada.jpg",
    });
  });
});

test("a bound text field cut at 2000 keeps a whole emoji (W-557)", () => {
  const fields = plainFieldsOf({ note: `${"a".repeat(1999)}😀 tail` });
  expect(fields["note"]).toBe("a".repeat(1999));
});

describe("W-1090 (#32): Post image reads the image an editor picked", () => {
  /** What EmDash 1.5's admin stores for an uploaded image: no `src`, a storage key. */
  const picked = {
    id: "01JMEDIA",
    provider: "local",
    mimeType: "image/png",
    meta: { storageKey: "01JK.png" },
  };

  test("a local upload from the admin shows by its storage key", () => {
    const post = themePostFromEntry({ id: "a", data: { slug: "a", featured_image: picked } });
    expect(post?.featuredImageUrl).toBe("/_emdash/api/media/file/01JK.png");
  });

  test("with no featured_image, the entry's first image field shows", () => {
    const post = themePostFromEntry({
      id: "a",
      data: { slug: "a", subtitle: "Hi", cover: picked, gallery_hero: { src: "/b.jpg" } },
    });
    expect(post?.featuredImageUrl).toBe("/_emdash/api/media/file/01JK.png");
  });

  test("a Loop's named image field is still read as named", () => {
    const data = { slug: "a", featured_image: picked, photo: { src: "/team/ana.jpg" } };
    expect(themePostFromEntry({ id: "a", data }, { imageField: "photo" })?.featuredImageUrl).toBe(
      "/team/ana.jpg",
    );
    expect(
      themePostFromEntry({ id: "a", data }, { imageField: "missing" })?.featuredImageUrl,
    ).toBeUndefined();
  });
});
