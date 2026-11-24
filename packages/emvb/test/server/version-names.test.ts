import { expect, test } from "bun:test";
import { versionNameRoute, versionNamesRoute } from "../../src/server/version-names.ts";
import { createTestRuntime, ROLES, userWithRole } from "./runtime.ts";

const target = { collection: "emvb_pages", id: "page1" };

test("W-1109: a saved name can be read and cleared, and a conflicting write fails", async () => {
  let value: unknown;
  let revision: string | null = null;
  let conflict = false;
  const store = {
    getMany: async (keys: string[]) => new Map(keys.map((key) => [key, value])),
    getVersioned: async () => (revision ? { value, revision } : null),
    compareAndSet: async (_key: string, expected: string | null, next: unknown) => {
      if (conflict || expected !== revision) return { applied: false };
      revision = "next";
      value = next;
      return { applied: true, revision };
    },
    compareAndDelete: async (_key: string, expected: string) => {
      if (expected !== revision) return { applied: false };
      revision = null;
      value = undefined;
      return { applied: true };
    },
  };
  const storage = { versionnames: store };
  const content = { get: async () => ({ id: target.id }), getRevision: async () => ({ id: "r1" }) };
  const write = (name: string) =>
    versionNameRoute.handler({
      input: { target, revisionId: "r1", name },
      content,
      storage,
    } as never);
  const read = () =>
    versionNamesRoute.handler({
      input: { target, revisionIds: ["r1"] },
      content,
      storage,
    } as never);
  expect(await write("  Before\u202e\nredesign  ")).toEqual({ name: "Before redesign" });
  expect(await read()).toEqual({ names: [{ revisionId: "r1", name: "Before redesign" }] });
  conflict = true;
  await expect(write("Concurrent edit")).rejects.toThrow("Version names changed elsewhere.");
  expect(await read()).toEqual({ names: [{ revisionId: "r1", name: "Before redesign" }] });
  conflict = false;
  expect(await write("")).toEqual({ name: "" });
  expect(await read()).toEqual({ names: [] });
});

test("W-1109: a revision outside the target entry is refused before touching storage", async () => {
  let written = false;
  const content = { get: async () => ({ id: target.id }), getRevision: async () => null };
  const store = {
    getVersioned: async () => null,
    compareAndSet: async () => {
      written = true;
      return { applied: true };
    },
  };
  await expect(
    versionNameRoute.handler({
      input: { target, revisionId: "another-entry", name: "Name" },
      content,
      storage: { versionnames: store },
    } as never),
  ).rejects.toThrow("No such saved version of this entry.");
  expect(written).toBe(false);
});

test("W-1109: only editors can read or write a version name", async () => {
  const { route } = await createTestRuntime();
  const author = userWithRole(ROLES.author);
  expect(
    (await route("editor/version-names", { user: author, body: { target, revisionIds: ["r1"] } }))
      .status,
  ).toBe(403);
  const write = { target, revisionId: "r1", name: "Before redesign" };
  expect((await route("editor/version-name", { user: author, body: write })).status).toBe(403);
});
