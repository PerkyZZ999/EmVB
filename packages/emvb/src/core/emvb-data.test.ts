import { expect, test } from "bun:test";
import { EMVB_DATA_STORES, MAX_EMVB_DATA_ROWS, readEmvbData } from "./emvb-data.ts";

const file = (patch: Record<string, unknown> = {}) =>
  JSON.stringify({
    format: "emvb-data",
    version: 1,
    emvbVersion: "1.7.0",
    exportedAt: "2026-12-05T00:00:00.000Z",
    stores: { icons: [{ id: "00000000000000a1", data: { name: "x" } }] },
    ...patch,
  });

test("D-1: an EmVB data file reads back with every collection, missing ones empty", () => {
  const read = readEmvbData(file());
  if (!read.ok) throw new Error(read.reason);
  expect(Object.keys(read.data.stores)).toEqual([...EMVB_DATA_STORES]);
  expect(read.data.stores.icons).toEqual([{ id: "00000000000000a1", data: { name: "x" } }]);
  expect(read.data.stores.fonts).toEqual([]);
  expect(read.data.emvbVersion).toBe("1.7.0");
});

test("D-1: other files, newer formats and malformed rows are refused before anything is sent", () => {
  const reason = (text: string) => {
    const read = readEmvbData(text);
    return read.ok ? "read" : read.reason;
  };
  expect(reason("not json")).toContain("isn't an EmVB data export");
  expect(reason(JSON.stringify({ schemaVersion: 17, variables: {} }))).toContain("isn't");
  expect(reason(file({ version: 2 }))).toContain("newer EmVB");
  expect(reason(file({ version: "1" }))).toContain("isn't");
  expect(reason(file({ stores: { agentlog: [] } }))).toContain("isn't");
  expect(reason('{"format":"emvb-data","version":1,"stores":{"__proto__":[]}}')).toContain("isn't");
  expect(reason(file({ stores: { icons: [{ id: "", data: 1 }] } }))).toContain("isn't");
  expect(reason(file({ stores: { icons: [{ id: "x".repeat(601), data: 1 }] } }))).toContain(
    "isn't",
  );
  expect(reason(file({ stores: { icons: [{ id: "a" }] } }))).toContain("isn't");
  const many = Array.from({ length: MAX_EMVB_DATA_ROWS + 1 }, (_, n) => ({ id: `${n}`, data: 0 }));
  expect(reason(file({ stores: { undo: many } }))).toContain("isn't");
});
