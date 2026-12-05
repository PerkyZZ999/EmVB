/**
 * W-805, W-1186: EmDash stores revision times as SQLite UTC text ("2026-10-21 03:17:01") with no
 * zone, which `Date` reads as local time. Returns them as ISO 8601 UTC; other text is unchanged.
 */
export const utcIso = (at: string): string =>
  /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}(\.\d+)?$/.test(at) ? `${at.replace(" ", "T")}Z` : at;
