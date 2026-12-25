import { describe, expect, test } from "bun:test";
import * as fc from "fast-check";
import { mediaUrls } from "../core/export/site.ts";
import { renderPage } from "../core/render/index.ts";
import { emptyDesign } from "../core/schema/design.ts";
import { fcParams } from "../../test/arbitraries/fc.ts";
import { layoutArb } from "../../test/arbitraries/layout.ts";
import { hostileUrl } from "../../test/arbitraries/strings.ts";
import { copyableMedia } from "./export-api.ts";

/**
 * W-1177 (S-06 class): whatever URLs a page holds, the static export copies media files only:
 * the media library, EmVB's font route, or a non-EmDash path with a media extension, never an
 * API response that a query string or a link dressed up as an image.
 */
describe("the static export's media copy (W-1177)", () => {
  test("the export copies only media files, never an API response (S-06)", async () => {
    const origin = "https://site.test";
    const apiUrl = fc
      .tuple(
        fc.constantFrom(
          "/_emdash/api/admin/users",
          "/_emdash/api/content/emvb_pages",
          "/_emdash/api/plugins/emvb/version",
          "/_emdash/api/media/file/a.png",
          "/_emdash/api/plugins/emvb/font",
          "/images/a.png",
          "https://site.test/_emdash/api/settings",
          "//evil.example/a.png",
        ),
        fc.constantFrom(
          "",
          "?x=.png",
          "#.jpg",
          "?id=0123456789abcdef",
          "/..%2f..%2fapi?.svg",
          ".png",
        ),
      )
      .map(([path, tail]) => path + tail);
    await fc.assert(
      fc.asyncProperty(layoutArb({ text: fc.oneof(apiUrl, hostileUrl), maxDepth: 3 }), (layout) => {
        const { html, css } = renderPage(layout, emptyDesign(), { scope: "emvb-adv" });
        for (const url of copyableMedia(mediaUrls(html, css), origin)) {
          const { pathname, search } = new URL(url, origin);
          const media =
            pathname.startsWith("/_emdash/api/media/file/") ||
            (pathname === "/_emdash/api/plugins/emvb/font" && /^\?id=[0-9a-f]{16}$/.test(search)) ||
            (!pathname.startsWith("/_emdash/") &&
              /\.(?:avif|webp|png|jpe?g|gif|svg|ico|mp4|webm|ogg|mp3|pdf|woff2?)$/i.test(pathname));
          expect(media ? "" : url).toBe("");
        }
      }),
      fcParams(),
    );
  });
});
