import { describe, expect, test } from "bun:test";
import {
  MATRIX,
  MATRIX_CONSTRAINTS,
  matrixRows,
  pairwise,
  rowsWhere,
  uncoveredPairs,
  validPairs,
  type Constraint,
  type Row,
} from "./pairwise.ts";

/** Every pair the rows hold, counted the slow way (independent of uncoveredPairs). */
function heldPairs(rows: readonly Row[]): Set<string> {
  const held = new Set<string>();
  for (const row of rows)
    for (const [a, va] of Object.entries(row))
      for (const [b, vb] of Object.entries(row)) if (a < b) held.add(`${a}:${va}|${b}:${vb}`);
  return held;
}

/** The matrix's one rule, restated: a kit needs extensions on. */
const kitWithoutExtensions = (pair: Partial<Row>) =>
  pair["kit"] !== undefined && pair["kit"] !== "none" && pair["extension"] === "off";

describe("pairwise matrix (W-1173)", () => {
  test("every valid pair of the EmVB matrix is in some row, and no row is impossible", () => {
    const rows = matrixRows();
    expect(uncoveredPairs(MATRIX, rows, MATRIX_CONSTRAINTS)).toEqual([]);
    const held = heldPairs(rows);
    const names = Object.keys(MATRIX);
    for (const a of names)
      for (const b of names)
        for (const va of MATRIX[a] ?? [])
          for (const vb of MATRIX[b] ?? []) {
            if (a >= b) continue;
            const impossible = kitWithoutExtensions({ [a]: va, [b]: vb });
            expect(held.has(`${a}:${va}|${b}:${vb}`), `${a}=${va} with ${b}=${vb}`).toBe(
              !impossible,
            );
          }
    for (const row of rows) {
      expect(Object.keys(row)).toEqual(names);
      for (const name of names) expect(MATRIX[name]).toContain(row[name]);
    }
    // Far fewer rows than all combinations (3·3·2·4·2·3·2·6·2·2 = 41,472), at least kit × viewport.
    expect(rows.length).toBeGreaterThanOrEqual(24);
    expect(rows.length).toBeLessThanOrEqual(30);
  });

  test("the same factors always give the same rows", () => {
    expect(matrixRows()).toEqual(matrixRows());
    expect(
      rowsWhere(matrixRows(), { engine: "chromium", theme: "dark", language: "rtl" }),
    ).not.toEqual([]);
  });

  test("a dropped row leaves pairs uncovered, and they are reported", () => {
    const rows = matrixRows();
    const missing = uncoveredPairs(MATRIX, rows.slice(1), MATRIX_CONSTRAINTS);
    expect(missing.length).toBeGreaterThan(0);
    for (const key of missing) expect(validPairs(MATRIX, MATRIX_CONSTRAINTS).has(key)).toBe(true);
  });

  test("constraints: small matrices, all pairs, none forbidden; a bad constraint is refused", () => {
    const factors = { a: ["1", "2", "3"], b: ["x", "y"], c: ["p", "q", "r"], d: ["on", "off"] };
    const constraints: Constraint[] = [
      { a: ["3"], d: ["off"] },
      { b: ["y"], c: ["r"] },
    ];
    const rows = pairwise(factors, constraints);
    expect(uncoveredPairs(factors, rows, constraints)).toEqual([]);
    for (const row of rows) {
      expect(row["a"] === "3" && row["d"] === "off").toBe(false);
      expect(row["b"] === "y" && row["c"] === "r").toBe(false);
    }
    expect(pairwise({ a: ["1"], b: ["2"] })).toEqual([{ a: "1", b: "2" }]);
    expect(() => pairwise(factors, [{ a: ["1"] }])).toThrow("two factors");
    expect(() => pairwise({ a: [] })).toThrow("no values");
  });
});
