/* oxlint-disable no-await-in-loop -- one request at a time against one runtime */
import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { emptyDesign } from "../../src/core/schema/design.ts";
import { createTestRuntime, ROLES, userWithRole } from "./runtime.ts";

/**
 * W-1178: what the ZAP active scan of the node production demo found on EmVB's own routes. Each
 * input below answered 500 (an unhandled error, logged with a stack) instead of a client error.
 */

let t: Awaited<ReturnType<typeof createTestRuntime>>;
beforeEach(async () => {
  t = await createTestRuntime();
});
afterEach(async () => {
  await t.dispose();
});

const admin = userWithRole(ROLES.admin);
const editor = userWithRole(ROLES.editor);
// EmDash's storage takes revisions of 1 to 128 characters and throws a TypeError otherwise.
const BAD_REVISIONS = ["", "r".repeat(129)];

describe("DAST findings (W-1178)", () => {
  test("agents/save refuses a revision EmDash's storage can't take with a 400", async () => {
    const settings = { mcpEnabled: false, publishPages: false, publishStyles: false };
    for (const revision of BAD_REVISIONS) {
      const r = await t.route("agents/save", { user: admin, body: { settings, revision } });
      expect({ revision, status: r.status }).toEqual({ revision, status: 400 });
    }
  });

  test("design/save and design/publish refuse such a revision with a 400", async () => {
    const saved = await t.route("design/save", {
      user: editor,
      body: { design: emptyDesign(), revision: null },
    });
    expect(saved.status).toBe(200);
    for (const revision of BAD_REVISIONS) {
      const save = await t.route("design/save", {
        user: editor,
        body: { design: emptyDesign(), revision },
      });
      const publish = await t.route("design/publish", {
        user: editor,
        body: { publishedRevision: revision },
      });
      expect({ revision, save: save.status, publish: publish.status }).toEqual({
        revision,
        save: 400,
        publish: 400,
      });
    }
  });

  test("proposals/accepted answers 404 for an entry outside EmVB's collections", async () => {
    for (const collection of ["d", "posts"]) {
      const r = await t.route("proposals/accepted", {
        user: editor,
        body: { target: { collection, id: "x-1" }, accepted: 1 },
      });
      expect({ collection, status: r.status }).toEqual({ collection, status: 404 });
    }
  });

  test("data/export refuses a cursor EmDash's storage can't read with a 400 (ZAP-3)", async () => {
    for (const cursor of ["x", "!!!", "e30", "a".repeat(1000)]) {
      const r = await t.route("data/export", { user: admin, body: { store: "design", cursor } });
      expect({ cursor: cursor.slice(0, 8), status: r.status }).toEqual({
        cursor: cursor.slice(0, 8),
        status: 400,
      });
    }
  });
});
