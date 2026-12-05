import { expect, test, type Browser, type Page } from "@playwright/test";
import { api, createPage, getPage, parsed, setUpEmvbOnce, storedLayout } from "./support/api.ts";
import { loadDraft, saveDesign, type DesignDoc } from "./support/design.ts";
import { faults } from "./support/faults.ts";
import { canvas, openEditor, overlay, saveStatus, unique } from "./support/helpers.ts";
import { useAgentClient, type Outline } from "./support/mcp.ts";
import { signInSecondDevUser } from "./support/roles.ts";

/**
 * W-1168 (browser): sessions racing on one page or on the shared Site styles. Every overlap is
 * made on purpose with held requests (`faults` barriers), never with timing. What must hold: an
 * edit someone was told is saved is stored, or the person who loses it is told (the conflict
 * dialog), and Overwrite stores theirs.
 *
 * Not here: an agent write landing between the server's `_rev` check and its write for an
 * editor's save (W1165-D1). That needs a hook inside the server; it is upstream
 * (emdash-cms/emdash#5277) and reproduced on the test runtime only.
 */

setUpEmvbOnce();
const agent = useAgentClient();

type Stored = { root: { children: { id: string; props: { text?: string } }[] } };
const layoutFor = (text: string) => ({
  schemaVersion: 18,
  root: {
    id: "root0001",
    type: "container",
    props: {},
    children: [{ id: "head0001", type: "heading", props: { text, level: 1 } }],
  },
});
const ENTRY = (id: string) => `**/_emdash/api/content/emvb_pages/${id}`;
const title = (page: Page) => overlay(page).getByLabel("Title", { exact: true });
const conflict = (page: Page) => page.locator('[data-emvb-dialog="conflict"]');

/** A second admin, signed in on their own account in a context of their own. */
async function secondAdmin(browser: Browser) {
  const context = await browser.newContext({ storageState: { cookies: [], origins: [] } });
  await signInSecondDevUser(context, test.info().project.name, unique());
  return context;
}

test("two admins save the same page at once: one is stored, the other is told and Overwrite stores theirs", async ({
  page,
  browser,
  request,
}) => {
  const id = await createPage(request, "Race", layoutFor("Shared"), `race-two-${unique()}`);
  const context = await secondAdmin(browser);
  try {
    const other = await context.newPage();
    await openEditor(page, id, "Shared");
    await openEditor(other, id, "Shared");
    // Both saves reach the server together, each with the revision both editors opened.
    const mine = await faults(page, ENTRY(id), [{ hold: true, reply: "pass" }], { method: "PUT" });
    const theirs = await faults(other, ENTRY(id), [{ hold: true, reply: "pass" }], {
      method: "PUT",
    });
    await title(page).fill("Mine");
    await page.keyboard.press("Control+s");
    await title(other).fill("Theirs");
    await other.keyboard.press("Control+s");
    await Promise.all([mine.arrived(1), theirs.arrived(1)]);
    mine.release();
    theirs.release();

    // One answer is a conflict; the other save is stored.
    await expect
      .poll(async () => (await conflict(page).isVisible()) || (await conflict(other).isVisible()))
      .toBe(true);
    const lost = (await conflict(page).isVisible()) ? page : other;
    const won = lost === page ? other : page;
    await expect(saveStatus(won)).toHaveText("Saved");
    await expect(conflict(won)).toBeHidden();
    const [winner, loser] = won === page ? ["Mine", "Theirs"] : ["Theirs", "Mine"];
    expect((await getPage(request, id)).data["title"]).toBe(winner);

    await conflict(lost).getByRole("button", { name: "Overwrite their version" }).click();
    await expect(saveStatus(lost)).toHaveText("Saved");
    expect((await getPage(request, id)).data["title"]).toBe(loser);
  } finally {
    await context.close();
  }
});

test("an agent writes while the editor is opening the page: the editor's save is refused, not saved over it, and Overwrite stores the editor's", async ({
  page,
  request,
}) => {
  const id = await createPage(request, "Agent race", layoutFor("Start"), `race-agent-${unique()}`);
  // The editor has loaded the page; its "open here" beat hasn't reached the site yet.
  const presence = await faults(page, "**/_emdash/api/plugins/emvb/presence", [
    { hold: true, reply: "pass" },
  ]);
  await openEditor(page, id, "Start");
  await presence.arrived(1);
  agent.ok(
    await agent.call("update_element", {
      pageId: id,
      nodeId: "head0001",
      set: { props: { text: "Agent headline", level: 1 } },
    }),
  );
  presence.release();
  // From now on the agent's direct writes are refused (W-929) and it has to propose.
  await expect
    .poll(
      async () =>
        agent.ok<Outline>(await agent.call("list_page_outline", { pageId: id })).openInEditor,
    )
    .toBe(true);
  const refused = await agent.call("update_element", {
    pageId: id,
    nodeId: "head0001",
    set: { props: { text: "Agent again", level: 1 } },
  });
  expect(refused.isError).toBe(true);
  expect(refused.content[0]?.text).toContain("open in the editor");

  await title(page).fill("Editor title");
  await page.keyboard.press("Control+s");
  await expect(conflict(page)).toBeVisible();
  const afterAgent = await getPage(request, id);
  expect(afterAgent.data["title"]).toBe("Agent race");
  expect((parsed(afterAgent.data["layout"]) as Stored).root.children[0]?.props.text).toBe(
    "Agent headline",
  );

  await conflict(page).getByRole("button", { name: "Overwrite their version" }).click();
  await expect(saveStatus(page)).toHaveText("Saved");
  const after = await getPage(request, id);
  expect(after.data["title"]).toBe("Editor title");
  expect((parsed(after.data["layout"]) as Stored).root.children[0]?.props.text).toBe("Start");
});

test("an agent's proposal built before the editor saved: the person is told or its change lands on top, and both are stored", async ({
  page,
  request,
}) => {
  const id = await createPage(
    request,
    "Proposal race",
    layoutFor("Start"),
    `race-prop-${unique()}`,
  );
  await openEditor(page, id, "Start");
  const outline = agent.ok<Outline>(await agent.call("list_page_outline", { pageId: id }));
  await title(page).fill("Editor title");
  await page.keyboard.press("Control+s");
  await expect(saveStatus(page)).toHaveText("Saved");
  const proposed = await agent.call("propose_changes", {
    pageId: id,
    baseRevision: outline.baseRevision,
    baseDesignRevision: outline.baseDesignRevision,
    ops: [{ kind: "update", id: "head0001", set: { props: { text: "Agent headline" } } }],
  });
  // A stale proposal is either refused (the agent is told) or offered for review.
  if (proposed.isError) {
    expect(proposed.content[0]?.text).toMatch(/changed|revision/i);
    return;
  }
  const tab = overlay(page).getByRole("tab", { name: "Agent (1)" });
  await expect(tab).toBeVisible({ timeout: 15_000 });
  await tab.click();
  await overlay(page)
    .locator("[data-emvb-proposal]")
    .getByRole("button", { name: /^Accept all/ })
    .click();
  await expect(canvas(page).getByRole("heading", { name: "Agent headline" })).toBeVisible();
  await page.keyboard.press("Control+s");
  await expect(saveStatus(page)).toHaveText("Saved");
  await expect(conflict(page)).toBeHidden();
  const stored = await getPage(request, id);
  expect(stored.data["title"]).toBe("Editor title");
  expect((parsed(stored.data["layout"]) as Stored).root.children[0]?.props.text).toBe(
    "Agent headline",
  );
});

test("Save, an edit and Publish while the first save is on its way run in order, without a conflict, and publish the last edit", async ({
  page,
  request,
}) => {
  const id = await createPage(request, "Queue", layoutFor("Queued"), `race-queue-${unique()}`);
  await openEditor(page, id, "Queued");
  const saves = await faults(page, ENTRY(id), [{ hold: true, reply: "pass" }], { method: "PUT" });
  const publishes = await faults(page, `${ENTRY(id)}/publish`, []);
  await title(page).fill("First");
  await overlay(page)
    .getByRole("button", { name: /^Save draft/ })
    .click();
  await saves.arrived(1);
  // The buttons wait while a save runs; Ctrl+S and the command palette still ask for more.
  await title(page).fill("Second");
  await page.keyboard.press("Control+s");
  await page.keyboard.press("Control+k");
  await page.keyboard.type("Publish");
  await page
    .getByRole("dialog", { name: "Command palette" })
    .getByRole("option", { name: /^Publish/ })
    .first()
    .click();
  saves.release();

  // W-199, W-1052: the queued save and the publish each waited for the write before them.
  await expect.poll(async () => (await getPage(request, id)).status).toBe("published");
  await expect(saveStatus(page)).toHaveText("Saved");
  await expect(conflict(page)).toBeHidden();
  expect(saves.requests).toHaveLength(2);
  expect(publishes.requests).toHaveLength(1);
  const stored = await getPage(request, id);
  expect(stored.status).toBe("published");
  expect(stored.data["title"]).toBe("Second");
  expect(stored.liveData?.["title"] ?? stored.data["title"]).toBe("Second");
});

test("restoring a version while another session saved: the restore is not saved over theirs silently, Overwrite stores it", async ({
  page,
  browser,
  request,
}) => {
  const id = await createPage(
    request,
    "Restore race",
    layoutFor("Version one"),
    `race-rev-${unique()}`,
  );
  const entry = `/_emdash/api/content/emvb_pages/${id}`;
  const { rev } = await getPage(request, id);
  expect(
    (await api(request, "PUT", entry, { _rev: rev, data: { layout: layoutFor("Version two") } }))
      .status,
  ).toBe(200);
  const history = await api(request, "GET", `${entry}/revisions?limit=50`);
  const items =
    (history.json?.["data"] as { items: { id: string; data?: { layout?: unknown } }[] } | undefined)
      ?.items ?? [];
  const first = items.find((i) => JSON.stringify(i.data?.layout).includes("Version one"))?.id;
  expect(first).toBeTruthy();

  await openEditor(page, id, "Version two");
  const context = await secondAdmin(browser);
  try {
    const other = await context.newPage();
    await openEditor(other, id, "Version two");
    await canvas(other).getByRole("heading", { name: "Version two" }).click();
    await overlay(other).getByLabel("Text", { exact: true }).fill("Their edit");
    await other.keyboard.press("Control+s");
    await expect(saveStatus(other)).toHaveText("Saved");
  } finally {
    await context.close();
  }

  await overlay(page).getByRole("button", { name: "Version timeline", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Version timeline", exact: true });
  await dialog.locator(`[data-emvb-version="${first}"]`).click();
  await dialog.getByRole("button", { name: "Restore this whole version" }).click();
  await expect(canvas(page).getByRole("heading", { name: "Version one" })).toBeVisible();
  await page.keyboard.press("Control+s");
  await expect(conflict(page)).toBeVisible();
  expect((await storedLayout<Stored>(request, id)).root.children[0]?.props.text).toBe("Their edit");

  await conflict(page).getByRole("button", { name: "Overwrite their version" }).click();
  await expect(saveStatus(page)).toHaveText("Saved");
  expect((await storedLayout<Stored>(request, id)).root.children[0]?.props.text).toBe(
    "Version one",
  );
});

/** Opens `id`, selects its heading and returns the colour variable's value field (W-734 path). */
async function variableField(page: Page, id: string, text: string, name: string, value: string) {
  await openEditor(page, id, text);
  await canvas(page).getByRole("heading", { name: text, exact: true }).click();
  await overlay(page).getByRole("tab", { name: "Style", exact: true }).click();
  const typography = overlay(page).locator('[data-emvb-section="typography"]');
  if ((await typography.getAttribute("aria-expanded")) !== "true") await typography.click();
  const control = overlay(page).locator('[data-emvb-control="color"]').first();
  await control.getByRole("button", { name: `${name} (${value})`, exact: true }).click();
  return { control, field: control.getByRole("textbox", { name: `${name} value`, exact: true }) };
}

const colorOf = async (request: Parameters<typeof loadDraft>[0], id: string) =>
  (await loadDraft(request)).design.variables.colors.find((c) => c.id === id)?.value;

test("design saves from two editors at once: both edits are stored, neither editor shows an error", async ({
  page,
  browser,
  request,
}) => {
  const a = `ra${unique()}`;
  const b = `rb${unique()}`;
  const draft = await loadDraft(request);
  const design: DesignDoc = {
    ...draft.design,
    variables: {
      ...draft.design.variables,
      colors: [
        ...draft.design.variables.colors,
        { id: a, name: `Race ${a}`, value: "#111111" },
        { id: b, name: `Race ${b}`, value: "#222222" },
      ],
    },
  };
  await saveDesign(request, design, draft.revision);
  const pageA = await createPage(request, "Design A", layoutFor("Design A"), `race-da-${unique()}`);
  const pageB = await createPage(request, "Design B", layoutFor("Design B"), `race-db-${unique()}`);
  const context = await secondAdmin(browser);
  try {
    const other = await context.newPage();
    const mine = await variableField(page, pageA, "Design A", `Race ${a}`, "#111111");
    const theirs = await variableField(other, pageB, "Design B", `Race ${b}`, "#222222");
    const DESIGN = "**/_emdash/api/plugins/emvb/design/save";
    const held = { hold: true, reply: "pass" } as const;
    const mySaves = await faults(page, DESIGN, [held]);
    const theirSaves = await faults(other, DESIGN, [held]);
    await mine.field.fill("#aa0000");
    await mine.field.press("Enter");
    await theirs.field.fill("#00bb00");
    await theirs.field.press("Enter");
    await Promise.all([mySaves.arrived(1), theirSaves.arrived(1)]);
    mySaves.release();
    theirSaves.release();

    const saved = "Color variable saved. Publish styles to make it live.";
    const status = (c: typeof mine.control) =>
      c.getByRole("status", { name: "Color variable status", exact: true });
    await expect(status(mine.control)).toHaveText(saved);
    await expect(status(theirs.control)).toHaveText(saved);
    await expect(overlay(page).getByRole("alert")).toHaveCount(0);
    await expect(overlay(other).getByRole("alert")).toHaveCount(0);
    expect(await colorOf(request, a)).toBe("#aa0000");
    expect(await colorOf(request, b)).toBe("#00bb00");
  } finally {
    await context.close();
    const now = await loadDraft(request);
    await saveDesign(
      request,
      {
        ...now.design,
        variables: {
          ...now.design.variables,
          colors: now.design.variables.colors.filter((c) => c.id !== a && c.id !== b),
        },
      },
      now.revision,
    );
  }
});
