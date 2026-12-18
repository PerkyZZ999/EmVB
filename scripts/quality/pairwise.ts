/**
 * W-1173: the pairwise (all-pairs) test matrix. An IPOG-style generator, deterministic (no random
 * choice: the same factors give the same rows), so every pair of values of any two factors shows
 * up in at least one row, without impossible rows. The rows feed the stock-smoke sites
 * (`stockSites`) and the matrix e2e spec (e2e/matrix.e2e.ts, one smoke per row).
 *
 *   bun scripts/quality/pairwise.ts [--json] [--engine chromium] [--runtime node] [--emdash 1.6]
 *
 * prints the rows (filtered by any factor given), as a table or, with --json, as
 * `{ factors, rows, pairs, uncovered }`; it exits 1 if a valid pair is not covered.
 */

export type Factors = Readonly<Record<string, readonly string[]>>;
export type Row = Record<string, string>;
/**
 * Two values that can't meet in one row: `{ kit: ["bulma", …], extension: ["off"] }` forbids a row
 * with any listed kit and extension off. Exactly two factors (checked): a valid row is then one
 * whose every pair is allowed, and every allowed pair fits some valid row.
 */
export type Constraint = Readonly<Record<string, readonly string[]>>;

const KITS = ["bulma", "carbon", "uikit", "pure", "spectrum"] as const;

/** What EmVB runs on and with, from PLAN_1.7 W-1173. */
export const MATRIX: Factors = {
  engine: ["chromium", "firefox", "webkit"],
  emdash: ["1.4", "1.5", "1.6", "1.7", "1.8"],
  runtime: ["node", "cloudflare"],
  viewport: ["phone", "tablet", "laptop", "desktop"],
  theme: ["light", "dark"],
  // en and fr are the admin's languages; rtl is right-to-left content (Arabic) in an English admin.
  language: ["en", "fr", "rtl"],
  role: ["editor", "admin"],
  kit: ["none", ...KITS],
  extension: ["on", "off"],
  personalization: ["on", "off"],
};

/** A kit is an extension: with extensions off there is no kit. */
export const MATRIX_CONSTRAINTS: readonly Constraint[] = [{ kit: KITS, extension: ["off"] }];

const pairKey = (a: string, va: string, b: string, vb: string) => `${a}=${va}&${b}=${vb}`;

function allowed(row: Readonly<Partial<Row>>, constraints: readonly Constraint[]): boolean {
  return !constraints.some((c) =>
    Object.entries(c).every(([factor, values]) => {
      const value = row[factor];
      return value !== undefined && values.includes(value);
    }),
  );
}

/** Every pair of values two different factors can take together, keyed `a=x&b=y` (a before b). */
export function validPairs(
  factors: Factors,
  constraints: readonly Constraint[] = [],
): Map<string, Row> {
  const names = Object.keys(factors);
  const pairs = new Map<string, Row>();
  names.forEach((a, i) => {
    for (const b of names.slice(i + 1))
      for (const va of factors[a] ?? [])
        for (const vb of factors[b] ?? []) {
          const pair = { [a]: va, [b]: vb };
          if (allowed(pair, constraints)) pairs.set(pairKey(a, va, b, vb), pair);
        }
  });
  return pairs;
}

/** The valid pairs no row covers (empty when the rows are a pairwise matrix). */
export function uncoveredPairs(
  factors: Factors,
  rows: readonly Row[],
  constraints: readonly Constraint[] = [],
): string[] {
  const names = Object.keys(factors);
  const missing = new Set(validPairs(factors, constraints).keys());
  for (const row of rows)
    names.forEach((a, i) => {
      for (const b of names.slice(i + 1)) missing.delete(pairKey(a, row[a] ?? "", b, row[b] ?? ""));
    });
  return [...missing];
}

/**
 * IPOG (Lei et al.): the rows for the first two factors, then each further factor added to the
 * rows (horizontal growth: the value covering most of its missing pairs, first value on a tie),
 * then a row per pair still missing, merged into a row that leaves its factors open where it can
 * (vertical growth). Open cells are finally filled with the first value allowed.
 */
export function pairwise(factors: Factors, constraints: readonly Constraint[] = []): Row[] {
  for (const c of constraints) {
    const keys = Object.keys(c);
    if (keys.length !== 2 || keys.some((k) => !(k in factors)))
      throw new Error(`a constraint names two factors of the matrix: ${JSON.stringify(c)}`);
  }
  const names = Object.keys(factors);
  if (names.some((n) => (factors[n] ?? []).length === 0)) throw new Error("a factor has no values");
  const values = (name: string) => factors[name] ?? [];
  const [first, second] = names;
  if (!first) return [];
  let rows: Partial<Row>[] = values(first).map((v) => ({ [first]: v }));
  if (second) {
    rows = [];
    for (const a of values(first))
      for (const b of values(second))
        if (allowed({ [first]: a, [second]: b }, constraints))
          rows.push({ [first]: a, [second]: b });
  }
  names.slice(2).forEach((factor, offset) => {
    const before = names.slice(0, offset + 2);
    const missing = new Set<string>();
    for (const b of before)
      for (const vb of values(b))
        for (const v of values(factor))
          if (allowed({ [b]: vb, [factor]: v }, constraints))
            missing.add(pairKey(b, vb, factor, v));
    const covers = (row: Partial<Row>, v: string) =>
      before.filter((b) => row[b] !== undefined && missing.has(pairKey(b, row[b], factor, v)));
    // Horizontal growth.
    for (const row of rows) {
      let best: string | undefined;
      let bestCount = -1;
      for (const v of values(factor)) {
        if (!allowed({ ...row, [factor]: v }, constraints)) continue;
        const count = covers(row, v).length;
        if (count > bestCount) [best, bestCount] = [v, count];
      }
      if (best === undefined) continue; // left open; vertical growth or the fill sets it
      row[factor] = best;
      for (const b of covers(row, best)) missing.delete(pairKey(b, row[b] ?? "", factor, best));
    }
    // Vertical growth: each pair still missing goes into a row open on its factors, or a new one.
    for (const b of before)
      for (const vb of values(b))
        for (const v of values(factor)) {
          const key = pairKey(b, vb, factor, v);
          if (!missing.has(key)) continue;
          const fits = rows.find(
            (row) =>
              (row[b] === undefined || row[b] === vb) &&
              (row[factor] === undefined || row[factor] === v) &&
              allowed({ ...row, [b]: vb, [factor]: v }, constraints),
          );
          if (fits) Object.assign(fits, { [b]: vb, [factor]: v });
          else rows.push({ [b]: vb, [factor]: v });
          missing.delete(key);
        }
  });
  return rows.map((row) => {
    const full: Row = {};
    for (const name of names) {
      const set = row[name];
      const value =
        set ??
        values(name).find((v) => allowed({ ...full, ...row, [name]: v }, constraints)) ??
        values(name)[0] ??
        "";
      full[name] = value;
    }
    if (!allowed(full, constraints)) throw new Error(`no valid value fills ${JSON.stringify(row)}`);
    return full;
  });
}

/** The rows of the EmVB matrix (W-1173). */
export const matrixRows = (): Row[] => pairwise(MATRIX, MATRIX_CONSTRAINTS);

/** The rows matching every given factor value (unset factors match all). */
export const rowsWhere = (rows: readonly Row[], where: Readonly<Partial<Row>>): Row[] =>
  rows.filter((row) => Object.entries(where).every(([k, v]) => v === undefined || row[k] === v));

if (import.meta.main) {
  const args = process.argv.slice(2);
  const where: Partial<Row> = {};
  for (const factor of Object.keys(MATRIX)) {
    const i = args.indexOf(`--${factor}`);
    if (i !== -1) where[factor] = args[i + 1];
  }
  const rows = matrixRows();
  const uncovered = uncoveredPairs(MATRIX, rows, MATRIX_CONSTRAINTS);
  const shown = rowsWhere(rows, where);
  if (args.includes("--json")) {
    const pairs = validPairs(MATRIX, MATRIX_CONSTRAINTS).size;
    process.stdout.write(
      `${JSON.stringify({ factors: MATRIX, rows: shown, pairs, uncovered }, null, 2)}\n`,
    );
  } else {
    const names = Object.keys(MATRIX);
    process.stdout.write(`${["#", ...names].join("\t")}\n`);
    for (const row of shown)
      process.stdout.write(`${[rows.indexOf(row) + 1, ...names.map((n) => row[n])].join("\t")}\n`);
    process.stdout.write(
      `${shown.length} of ${rows.length} rows; ${uncovered.length} valid pairs uncovered\n`,
    );
  }
  process.exit(uncovered.length === 0 ? 0 : 1);
}
