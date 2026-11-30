import { PLUGIN_ID } from "../constants.ts";
import { bytesToBase64, fontFileProblem, type FontFace, type FontFileUse } from "../core/index.ts";
import { requestJson, type Fetcher } from "./api.ts";
import { editorMessage, editorText } from "./editor/editor-language.ts";

const BASE = `/_emdash/api/plugins/${PLUGIN_ID}`;

/**
 * Uploads a WOFF2 file (W-1072). It is checked here first, so a refused file says why at once;
 * the server checks it again. Answers the URL the font is served from.
 */
export async function uploadFontFile(fetcher: Fetcher, file: File): Promise<{ url: string }> {
  if (!/\.woff2$/i.test(file.name)) throw new Error(editorText("Choose a .woff2 font file."));
  const bytes = new Uint8Array(await file.arrayBuffer());
  const problem = fontFileProblem(bytes);
  if (problem) throw new Error(editorMessage(problem));
  const data = await requestJson<{ file: { url: string } }>(fetcher, `${BASE}/fonts/upload`, {
    method: "POST",
    body: { name: file.name, data: bytesToBase64(bytes) },
  });
  return { url: data.file.url };
}

/** Self-hosts one weight and style of a Google font; answers its faces (W-1072). */
export async function importGoogleFont(
  fetcher: Fetcher,
  request: {
    family: string;
    weight: number;
    style: "normal" | "italic";
    subsets: readonly string[];
  },
): Promise<FontFace[]> {
  const data = await requestJson<{ faces: FontFace[] }>(fetcher, `${BASE}/fonts/google`, {
    method: "POST",
    body: request,
  });
  return data.faces;
}

/** W-1126: a stored font file, and the font variables' faces that use it. */
export type StoredFontFile = {
  id: string;
  name: string;
  size: number;
  uploadedAt: string;
  source: "upload" | "google";
  published: FontFileUse[];
  draft: FontFileUse[];
};

/** W-1126: the font files stored on this site, newest first. */
export async function listFontFiles(
  fetcher: Fetcher,
): Promise<{ files: StoredFontFile[]; limit: number; checked: boolean }> {
  return requestJson(fetcher, `${BASE}/fonts`);
}

/** W-1126: deletes a stored font file; the server refuses one a font variable still uses. */
export async function deleteFontFile(fetcher: Fetcher, id: string): Promise<void> {
  await requestJson(fetcher, `${BASE}/fonts/delete`, { method: "POST", body: { id } });
}
