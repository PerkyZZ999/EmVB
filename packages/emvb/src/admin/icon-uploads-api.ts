import { PLUGIN_ID } from "../constants.ts";
import { prepareUploadedSvg, UPLOAD_SVG_MAX_BYTES, type UploadedIconItem } from "../core/index.ts";
import { requestJson, type Fetcher } from "./api.ts";
import { editorMessage, editorText } from "./editor/editor-language.ts";

export type { UploadedIconItem };

const BASE = `/_emdash/api/plugins/${PLUGIN_ID}`;

/** EmVB's uploaded SVG icons, newest first (W-239). */
export async function listUploadedIcons(fetcher: Fetcher): Promise<UploadedIconItem[]> {
  const data = await requestJson<{ items?: UploadedIconItem[] }>(fetcher, `${BASE}/icons`);
  return data?.items ?? [];
}

/** A new upload, or the id of an upload that already has this SVG (W-243). */
type IconUpload = { item: UploadedIconItem; imagesLeftOut: number } | { existingId: string };

/**
 * Uploads an .svg file. It is checked here first, so a refused file says why at once; the server
 * sanitizes it again whatever the browser sent. `existing` names an upload that already has the
 * cleaned SVG; then nothing is sent, so picking the same file twice doesn't store it twice.
 */
export async function uploadIconFile(
  fetcher: Fetcher,
  file: File,
  existing?: (svg: string) => string | undefined,
): Promise<IconUpload> {
  if (!/\.svg$/i.test(file.name) && file.type !== "image/svg+xml")
    throw new Error(editorText("Choose an .svg file."));
  if (file.size > UPLOAD_SVG_MAX_BYTES)
    throw new Error(
      editorText("This file is {size} KB. Upload an SVG up to {max} KB.", {
        size: Math.ceil(file.size / 1024),
        max: UPLOAD_SVG_MAX_BYTES / 1024,
      }),
    );
  const svg = await file.text();
  const local = prepareUploadedSvg(svg);
  if (!local.ok) throw new Error(editorMessage(local.message));
  const existingId = existing?.(local.svg);
  if (existingId) return { existingId };
  return requestJson<{ item: UploadedIconItem; imagesLeftOut: number }>(
    fetcher,
    `${BASE}/icons/upload`,
    { method: "POST", body: { name: file.name, svg } },
  );
}

/** Renames an upload in My uploads. Icons already on a page keep the SVG they stored. */
export async function renameUploadedIcon(
  fetcher: Fetcher,
  id: string,
  name: string,
): Promise<UploadedIconItem> {
  const data = await requestJson<{ item: UploadedIconItem }>(fetcher, `${BASE}/icons/rename`, {
    method: "POST",
    body: { id, name },
  });
  return data.item;
}

/** Removes an upload from My uploads. Placed icons are unchanged. */
export async function deleteUploadedIcon(fetcher: Fetcher, id: string): Promise<void> {
  await requestJson(fetcher, `${BASE}/icons/delete`, { method: "POST", body: { id } });
}
