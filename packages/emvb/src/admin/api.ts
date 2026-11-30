import { apiFetch } from "emdash/plugin-utils";
import { editorText } from "./editor/editor-language.ts";

export type Fetcher = (path: string, init?: RequestInit) => Promise<Response>;

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

/** `apiFetch` adds the `X-EmDash-Request` header private EmDash routes require (CSRF guard). */
export const defaultFetcher: Fetcher = (path, init) => apiFetch(path, init);

type Envelope<T> = { data?: T; error?: { code?: string; message?: string } };

/** The JSON envelope of an EmDash API response, or `{}` when the body isn't JSON. */
export async function readEnvelope<T>(response: Response): Promise<Envelope<T>> {
  return (await response.json().catch(() => ({}))) as Envelope<T>;
}

/** The ApiError for a failed response, from its envelope's code and message when present. */
export const envelopeError = (response: Response, envelope: Envelope<unknown>) =>
  new ApiError(
    response.status,
    envelope.error?.code ?? "HTTP_ERROR",
    envelope.error?.message ?? response.statusText,
  );

export async function requestJson<T>(
  fetcher: Fetcher,
  path: string,
  init?: { method?: string; body?: unknown; signal?: AbortSignal },
): Promise<T> {
  const response = await fetcher(path, {
    method: init?.method ?? "GET",
    ...(init?.signal ? { signal: init.signal } : {}),
    ...(init?.body === undefined
      ? {}
      : { headers: { "content-type": "application/json" }, body: JSON.stringify(init.body) }),
  });
  const payload = await readEnvelope<T>(response);
  if (!response.ok) throw envelopeError(response, payload);
  if (payload.data === undefined) {
    throw new ApiError(response.status, "MISSING_DATA", editorText("The response had no data."));
  }
  return payload.data;
}

const LIST_PAGE = 50;
/** Enough for any real site (1000 entries); stops a cursor that never ends. */
const LIST_MAX_PAGES = 20;

/**
 * Every entry of a content list, newest first, page by page (W-204): one request used to stop at
 * the 50 most recently updated, so older pages and parts never showed in the lists.
 */
export async function listAllItems<T>(fetcher: Fetcher, collectionPath: string): Promise<T[]> {
  const items: T[] = [];
  let cursor: string | undefined;
  for (let page = 0; page < LIST_MAX_PAGES; page += 1) {
    const query = `?limit=${LIST_PAGE}&orderBy=updatedAt&order=desc${
      cursor ? `&cursor=${encodeURIComponent(cursor)}` : ""
    }`;
    let body: { items?: T[]; nextCursor?: string };
    try {
      // oxlint-disable-next-line no-await-in-loop -- each page needs the previous page's cursor
      body = await requestJson<{ items?: T[]; nextCursor?: string }>(
        fetcher,
        `${collectionPath}${query}`,
      );
    } catch (error) {
      // A 200 with no body ends the list. It is not a failed load.
      if (error instanceof ApiError && error.code === "MISSING_DATA") break;
      throw error;
    }
    items.push(...(body.items ?? []));
    cursor = body?.nextCursor || undefined;
    if (!cursor) break;
  }
  return items;
}
