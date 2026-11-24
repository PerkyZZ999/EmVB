import { expect, test } from "bun:test";
import {
  undoCheckpointReadRoute,
  undoCheckpointWriteRoute,
} from "../../src/server/undo-checkpoints.ts";
import { createTestRuntime, ROLES, userWithRole } from "./runtime.ts";

const target = { collection: "emvb_pages", id: "page1" };
const first = { target, revision: "r1", checkpoint: '{"version":1}' };

test("W-1109: a newer revision refuses old checkpoints and accepts only its own", async () => {
  let revision = "r1";
  let stored: unknown;
  const storage = {
    undo: {
      get: async () => stored,
      getVersioned: async () => (stored ? { value: stored, revision: "storage1" } : null),
      compareAndSet: async (_key: string, _rev: unknown, next: unknown) => {
        stored = next;
        return { applied: true };
      },
    },
  };
  const content = { getVersioned: async () => ({ _rev: revision }) };
  const call = { content, storage, user: { id: "editor1" } };
  expect(await undoCheckpointWriteRoute.handler({ ...call, input: first } as never)).toEqual({
    saved: true,
  });
  revision = "r2";
  await expect(
    undoCheckpointWriteRoute.handler({ ...call, input: first } as never),
  ).rejects.toThrow("The saved page has moved to another revision.");
  const read = (rev: string) =>
    undoCheckpointReadRoute.handler({ ...call, input: { target, revision: rev } } as never);
  expect(await read("r1")).toEqual({ checkpoint: null });
  expect(await read("r2")).toEqual({ checkpoint: null });
  await undoCheckpointWriteRoute.handler({ ...call, input: { ...first, revision: "r2" } } as never);
  expect(await read("r2")).toEqual({ checkpoint: first.checkpoint });
});

test("W-1109: content authors cannot access saved undo", async () => {
  const { route } = await createTestRuntime();
  const user = userWithRole(ROLES.author);
  const body = { target, revision: first.revision };
  expect((await route("editor/undo/read", { user, body })).status).toBe(403);
  expect((await route("editor/undo/write", { user, body: first })).status).toBe(403);
});
