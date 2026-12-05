import { spawn, type ChildProcess } from "node:child_process";
import { cpSync, existsSync, mkdirSync, rmSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import { api, createPage, getPage, setUpEmvbOnce } from "./support/api.ts";
import { DATA_ROOT, demoDatabase } from "./support/demo-data.ts";
import { loadDraft, saveDesign } from "./support/design.ts";
import { busy, faults, type Reply } from "./support/faults.ts";
import { canvas, openEditor, overlay, saveStatus, unique } from "./support/helpers.ts";

/**
 * W-1169 (browser): what the editor does when the network or the server fails under a save,
 * publish, Site styles save, import or export. Every case ends the same way: what the person was
 * told matches what the site stored, and they can finish the job without losing an edit.
 */

setUpEmvbOnce();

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
const retry = (page: Page) =>
  overlay(page).locator(".emvb-save-status").getByRole("button", { name: "Retry" });

async function editTitle(page: Page, request: APIRequestContext, name: string) {
  const id = await createPage(request, "Before", layoutFor(name), `fault-${unique()}`);
  await openEditor(page, id, name);
  await title(page).fill("After");
  return id;
}

test("a save the server refuses (503) says so with Retry, stores nothing, and Retry stores it", async ({
  page,
  request,
}) => {
  const id = await editTitle(page, request, "Refused");
  const before = await getPage(request, id);
  await faults(page, ENTRY(id), [busy()], { method: "PUT" });
  await page.keyboard.press("Control+s");
  await expect(saveStatus(page)).toContainText("Couldn't save");
  await expect(saveStatus(page)).not.toContainText("Saved");
  expect((await getPage(request, id)).rev).toBe(before.rev);
  await retry(page).click();
  await expect(saveStatus(page)).toHaveText("Saved");
  expect((await getPage(request, id)).data["title"]).toBe("After");
});

// The site stores the save; only its answer goes wrong. W1168-U1 (open): Retry may then meet the
// editor's own save as a conflict; Overwrite must still store the edit.
for (const reply of ["lost", "truncated", "twice", { status: 502, stored: true }] as Reply[]) {
  const name = typeof reply === "string" ? reply : "a 502 after the write";
  test(`a save whose answer is ${name}: no false "Saved", and the edit ends up stored`, async ({
    page,
    request,
  }) => {
    const id = await editTitle(page, request, `Answer ${name}`);
    await faults(page, ENTRY(id), [reply], { method: "PUT" });
    await page.keyboard.press("Control+s");
    if (reply === "twice")
      await expect(conflict(page).or(saveStatus(page).getByText("Saved"))).toBeVisible();
    else await expect(saveStatus(page)).toContainText("Couldn't save");
    expect((await getPage(request, id)).data["title"]).toBe("After");

    // Saving again (Retry does the same) ends in Saved, or in the conflict dialog with Overwrite.
    if (!(await conflict(page).isVisible())) await page.keyboard.press("Control+s");
    await expect(saveStatus(page).getByText("Saved").or(conflict(page))).toBeVisible();
    if (await conflict(page).isVisible())
      await conflict(page).getByRole("button", { name: "Overwrite their version" }).click();
    await expect(saveStatus(page)).toHaveText("Saved");
    expect((await getPage(request, id)).data["title"]).toBe("After");
  });
}

test("the session expires mid-edit: save and publish say so, the edit stays, and after signing in Retry stores it", async ({
  page,
  context,
  request,
}) => {
  const id = await editTitle(page, request, "Expiry");
  const cookies = await context.cookies();
  await context.clearCookies();
  await page.keyboard.press("Control+s");
  await expect(saveStatus(page)).toContainText("You're signed out");
  await overlay(page).getByRole("button", { name: "Publish", exact: true }).click();
  await expect(
    overlay(page)
      .getByText(/Couldn't (save|publish)\. You're signed out/)
      .first(),
  ).toBeVisible();
  expect((await getPage(request, id)).data["title"]).toBe("Before");
  await expect(title(page)).toHaveValue("After");

  await context.addCookies(cookies);
  await retry(page).click();
  await expect(saveStatus(page)).toHaveText("Saved");
  expect((await getPage(request, id)).data["title"]).toBe("After");
});

test("offline mid-edit: save says so and keeps the edit; back online, Retry stores it and Publish publishes it", async ({
  page,
  context,
  request,
}) => {
  const id = await editTitle(page, request, "Offline");
  await context.setOffline(true);
  try {
    await page.keyboard.press("Control+s");
    await expect(saveStatus(page)).toContainText("Check your connection");
  } finally {
    await context.setOffline(false);
  }
  await retry(page).click();
  await expect(saveStatus(page)).toHaveText("Saved");
  await overlay(page).getByRole("button", { name: "Publish", exact: true }).click();
  await expect.poll(async () => (await getPage(request, id)).status).toBe("published");
  const live = await getPage(request, id);
  // EmDash leaves out liveData when the draft is the live version.
  expect(live.liveData?.["title"] ?? live.data["title"]).toBe("After");
});

test("a Site styles save the site stored but answered with a 5xx or a cut body keeps the edit, and the next edit saves", async ({
  page,
  request,
}) => {
  const variable = `fv${unique()}`;
  const draft = await loadDraft(request);
  const colors = [
    ...draft.design.variables.colors,
    { id: variable, name: `Fault ${variable}`, value: "#101010" },
  ];
  await saveDesign(
    request,
    { ...draft.design, variables: { ...draft.design.variables, colors } },
    draft.revision,
  );
  const colorOf = async () =>
    (await loadDraft(request)).design.variables.colors.find((c) => c.id === variable)?.value;
  const text = `Styles ${unique()}`;
  const id = await createPage(request, text, layoutFor(text), `fault-styles-${unique()}`);
  try {
    await openEditor(page, id, text);
    const heading = canvas(page).getByRole("heading", { name: text, exact: true });
    await heading.click();
    await overlay(page).getByRole("tab", { name: "Style", exact: true }).click();
    const typography = overlay(page).locator('[data-emvb-section="typography"]');
    if ((await typography.getAttribute("aria-expanded")) !== "true") await typography.click();
    const control = overlay(page).locator('[data-emvb-control="color"]').first();
    await control.getByRole("button", { name: `Fault ${variable} (#101010)`, exact: true }).click();
    const field = control.getByRole("textbox", { name: `Fault ${variable} value`, exact: true });
    const status = control.getByRole("status", { name: "Color variable status", exact: true });
    const saved = "Color variable saved. Publish styles to make it live.";
    // The AGENTS.md flake: a save stored, then answered "Plugin route error" (a 500).
    await faults(page, "**/_emdash/api/plugins/emvb/design/save", [
      { status: 500, code: "INTERNAL_ERROR", message: "Plugin route error", stored: true },
      "truncated",
    ]);
    for (const value of ["#aa0000", "#bb0000", "#cc0000"]) {
      await field.fill(value);
      await field.press("Enter");
      // What the person sees is what the site has: saved and shown, or refused and taken back.
      await expect(status).toHaveText(saved);
      await expect(overlay(page).getByRole("alert")).toHaveCount(0);
      expect(await colorOf()).toBe(value);
      await expect(heading).toHaveCSS(
        "color",
        `rgb(${Number.parseInt(value.slice(1, 3), 16)}, 0, 0)`,
      );
    }
  } finally {
    const now = await loadDraft(request);
    await saveDesign(
      request,
      {
        ...now.design,
        variables: {
          ...now.design.variables,
          colors: now.design.variables.colors.filter((c) => c.id !== variable),
        },
      },
      now.revision,
    );
  }
});

test("an Elementor import whose create is cut off says so, creates nothing, and the next try creates one page", async ({
  page,
  request,
}) => {
  const name = `Interrupted import ${unique()}`;
  await faults(page, "**/_emdash/api/content/emvb_pages", ["abort"], { method: "POST" });
  await page.goto("/_emdash/admin/plugins/emvb/pages");
  await page.getByRole("button", { name: "Import from Elementor", exact: true }).click();
  const dialog = page.locator('[data-emvb-dialog="import-elementor"]');
  await dialog.locator("#emvb-elementor-json").fill(
    JSON.stringify({
      version: "0.4",
      title: name,
      type: "page",
      content: [
        {
          id: "c1",
          elType: "container",
          settings: {},
          elements: [
            { id: "h1", elType: "widget", widgetType: "heading", settings: { title: name } },
          ],
        },
      ],
    }),
  );
  await dialog.getByRole("button", { name: "Import", exact: true }).click();
  await expect(dialog.getByRole("alert").filter({ hasText: "Couldn't create" })).toBeVisible();
  const named = async () => {
    const list = await api(request, "GET", "/_emdash/api/content/emvb_pages?limit=100");
    const items =
      (list.json?.["data"] as { items: { data: { title?: string } }[] } | undefined)?.items ?? [];
    return items.filter((i) => i.data.title === name).length;
  };
  expect(await named()).toBe(0);
  await dialog.getByRole("button", { name: "Import", exact: true }).click();
  await expect(canvas(page).getByRole("heading", { name })).toBeVisible({ timeout: 20_000 });
  expect(await named()).toBe(1);
});

test("copying pages to a collection, cut off half way, names the page that wasn't copied", async ({
  page,
  request,
}) => {
  const word = `cut${unique()}`;
  const titles = [`Copy one ${word}`, `Copy two ${word}`];
  for (const t of titles) {
    // oxlint-disable-next-line no-await-in-loop -- one page after the other, in this order
    const id = await createPage(request, t, layoutFor(t), t.toLowerCase().replaceAll(" ", "-"));
    // oxlint-disable-next-line no-await-in-loop -- one page after the other, in this order
    const { rev } = await getPage(request, id);
    const published = await api(request, "POST", `/_emdash/api/content/emvb_pages/${id}/publish`, {
      _rev: rev,
    });
    expect(published.status).toBe(200);
  }
  // The first copy is created; the connection drops on the second.
  await faults(page, "**/_emdash/api/content/pages", ["pass", "abort"], { method: "POST" });
  await page.goto("/_emdash/admin/plugins/emvb/pages");
  await page.getByRole("searchbox", { name: "Search pages" }).fill(word);
  await expect(page.locator("[data-emvb-row]")).toHaveCount(2);
  await page.getByRole("checkbox", { name: "Select all pages shown" }).click();
  await page.locator("[data-emvb-bulk-bar]").getByRole("button", { name: "Export" }).click();
  const dialog = page.locator('[data-emvb-dialog="export-pages"]');
  await dialog.getByText("Rich text in a collection", { exact: true }).click();
  await dialog.getByRole("combobox", { name: "Collection" }).click();
  await page.getByRole("option", { name: "Pages", exact: true }).click();
  await dialog.getByRole("button", { name: "Copy pages", exact: true }).click();
  const status = dialog.locator("[data-emvb-export-status]");
  await expect(status).toContainText("Created 1 draft in Pages.");
  await expect(status).toContainText("Not copied:");

  const list = await api(request, "GET", "/_emdash/api/content/pages?limit=100");
  const copies = (
    (list.json?.["data"] as { items: { id: string; data: { title?: string } }[] } | undefined)
      ?.items ?? []
  ).filter((i) => titles.includes(i.data.title ?? ""));
  // Whichever page went first is the one copied, and the summary names the other.
  expect(copies).toHaveLength(1);
  const missed = titles.find((t) => t !== copies[0]?.data.title) ?? "";
  await expect(status).toContainText(`Not copied: ${missed}`);
  for (const c of copies) await api(request, "DELETE", `/_emdash/api/content/pages/${c.id}`);
});

/**
 * A node demo of the test's own on a copy of this run's database, so it can be stopped and started
 * mid-test without taking the run's server down. Same host, so the run's sign-in cookie works.
 */
function ownNodeDemo(port: number) {
  const data = join(DATA_ROOT, `restart-${process.pid}-${port}`);
  mkdirSync(data, { recursive: true });
  const db = new DatabaseSync(demoDatabase("node"));
  try {
    db.exec(`VACUUM INTO '${join(data, "data.db")}'`);
  } finally {
    db.close();
  }
  const demo = join(import.meta.dirname, "../demos/node");
  const cache = "node_modules/.vite-restart";
  const warm = join(demo, process.env["EMVB_VITE_CACHE"] ?? "node_modules/.vite");
  if (!existsSync(join(demo, cache)) && existsSync(warm))
    cpSync(warm, join(demo, cache), { recursive: true });
  let child: ChildProcess | undefined;
  const origin = `http://127.0.0.1:${port}`;
  return {
    origin,
    async start() {
      child = spawn(
        "bun",
        ["run", "astro", "dev", "--host", "127.0.0.1", "--port", String(port), "--ignore-lock"],
        {
          cwd: demo,
          detached: true,
          stdio: "ignore",
          env: {
            ...process.env,
            ASTRO_DEV_BACKGROUND: "1",
            EMVB_DEMO_DATA: data,
            EMVB_VITE_CACHE: cache,
          },
        },
      );
      await expect
        .poll(
          () =>
            fetch(`${origin}/`).then(
              (r) => r.status,
              () => 0,
            ),
          { timeout: 180_000 },
        )
        .toBe(200);
    },
    stop() {
      if (child?.pid) process.kill(-child.pid, "SIGKILL");
      child = undefined;
    },
    remove() {
      this.stop();
      rmSync(data, { recursive: true, force: true });
    },
  };
}

test("the node demo restarts during a save and a publish: the editor says so, keeps the edit, and stores and publishes it once the site is back", async ({
  page,
  request,
}) => {
  test.skip(
    test.info().project.name !== "node",
    "Restarts a dev server of its own; the Cloudflare demo's (workerd, local D1 copy) isn't scripted yet",
  );
  test.setTimeout(8 * 60_000);
  const id = await createPage(request, "Before", layoutFor("Restart"), `fault-restart-${unique()}`);
  const demo = ownNodeDemo(Number(new URL(test.info().project.use.baseURL ?? "").port) + 2000);
  try {
    await demo.start();
    const entry = `${demo.origin}/_emdash/api/content/emvb_pages/${id}`;
    const stored = async () => {
      const response = await request.get(entry);
      expect(response.status()).toBe(200);
      return (
        (await response.json()) as { data: { item: { status: string; data: { title: string } } } }
      ).data.item;
    };
    // Vite's dev client reloads the page when its server comes back, which a production site
    // never does (and which drops the unsaved edit): its socket is answered here instead.
    await page.routeWebSocket(/./, () => undefined);
    // The first admin load after a start can fail to hydrate (AGENTS.md); load it again then.
    await expect(async () => {
      await page.goto(`${demo.origin}/_emdash/admin/plugins/emvb/editor?entry=${id}`);
      await expect(overlay(page).locator(".emvb-topbar-title")).toBeVisible({ timeout: 20_000 });
    }).toPass({ timeout: 120_000 });
    await expect(canvas(page).getByRole("heading", { name: "Restart" })).toBeVisible();
    await title(page).fill("After");

    for (const step of ["save", "publish"] as const) {
      const held = await faults(
        page,
        step === "save" ? `${entry}` : `${entry}/publish`,
        [{ hold: true, reply: "pass" }],
        { method: step === "save" ? "PUT" : "POST" },
      );
      if (step === "save") await page.keyboard.press("Control+s");
      else await overlay(page).getByRole("button", { name: "Publish", exact: true }).click();
      await held.arrived(1);
      demo.stop();
      held.release();
      await expect(
        overlay(page).getByText(
          step === "save"
            ? "Couldn't save. Check your connection and try again."
            : "Couldn't publish. Check your connection and try again.",
        ),
      ).toBeVisible();
      await expect(title(page)).toHaveValue("After");
      await held.off();
      await demo.start();
      if (step === "save") {
        await retry(page).click();
        await expect(saveStatus(page)).toHaveText("Saved");
        expect((await stored()).data.title).toBe("After");
      } else {
        await overlay(page).getByRole("button", { name: "Publish", exact: true }).click();
        await expect.poll(async () => (await stored()).status).toBe("published");
      }
    }
  } finally {
    demo.remove();
  }
});
