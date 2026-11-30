import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { createKumoToastManager } from "@cloudflare/kumo";
import { act } from "react";
import {
  CLIP_REASONS,
  emptyDesign,
  REASONS,
  SAVED_SECTION_REASONS,
  type Layout,
} from "../../core/index.ts";
import { ApiError, type Fetcher } from "../api.ts";
import { englishLeaks } from "../../../test/dom/english.ts";
import { cleanup, mount, settle } from "../../../test/dom/mount.ts";
import { describeOp } from "./co-design.ts";
import { CommandPalette } from "./CommandPalette.tsx";
import { ConflictDialog, DeleteSubtreeDialog, LeaveDialog, RevertDialog } from "./dialogs.tsx";
import { Editor } from "./Editor.tsx";
import { EditorToasts } from "./EditorToasts.tsx";
import { editorCommands } from "./editor-commands.ts";
import { editorMessage, editorText } from "./editor-language.ts";
import { FieldPreview } from "./FieldPreview.tsx";
import { IconLibraryDialog } from "./icons/IconLibraryDialog.tsx";
import { paletteItems } from "./palette-items.ts";
import { PerfMeterDialog } from "./PerfMeter.tsx";
import { DeleteSavedSectionDialog, SaveSectionDialog } from "./SavedSectionDialogs.tsx";
import { ScheduleDialog } from "./ScheduleDialog.tsx";
import { ShareLinkDialog } from "./ShareLink.tsx";
import { ShortcutsDialog } from "./ShortcutsDialog.tsx";
import { StyleCompareDialog } from "./StyleCompareDialog.tsx";
import { TimelineDialog } from "./Timeline.tsx";
import { droppedText } from "./useClipboardActions.ts";
import { publishFailureMessage, saveFailure } from "./useSave.ts";

// W-1125: the editor's own chrome, dialogs, toasts and messages in the French admin.
let lang = "";
beforeEach(() => {
  lang = document.documentElement.lang;
  document.documentElement.lang = "fr";
});
afterEach(async () => {
  await cleanup();
  document.documentElement.lang = lang;
});

/** Stored data the fixtures show on purpose: the page title and its text. */
const DATA = ["Tarifs", "Bienvenue à Montréal", "carte"];
const leaks = (root: Element | null = document.body) => (root ? englishLeaks(root, DATA) : ["?"]);

const layout: Layout = {
  schemaVersion: 18,
  root: {
    id: "root0001",
    type: "container",
    props: {},
    children: [
      { id: "head0001", type: "heading", props: { text: "Bienvenue à Montréal", level: 1 } },
    ],
  },
};
const design = { ...emptyDesign(), classes: [{ id: "carte", name: "carte", style: {} }] };
const noop = () => undefined;

async function until(done: () => boolean) {
  for (let i = 0; i < 200 && !done(); i++) {
    // oxlint-disable-next-line no-await-in-loop -- loading takes several ticks
    await settle();
  }
  expect(done()).toBe(true);
}

function server(status = 200): Fetcher {
  return async (path) => {
    if (path.startsWith("/_emdash/api/content/emvb_pages/01PAGE") && !path.includes("/revisions"))
      return status === 200
        ? Response.json({
            data: {
              item: {
                id: "01PAGE",
                slug: "tarifs",
                status: "draft",
                data: { title: "Tarifs", layout },
              },
              _rev: "rev1",
            },
          })
        : Response.json({}, { status });
    if (path === "/_emdash/api/plugins/emvb/design/draft")
      return Response.json({ data: { design, revision: null, status: "empty" } });
    if (path.includes("/revisions"))
      return Response.json({
        data: { items: [{ id: "rev1", createdAt: "2026-11-20T09:00:00Z", data: { layout } }] },
      });
    return Response.json({}, { status: 404 });
  };
}

describe("W-1125: French editor shell", () => {
  test.each([404, 403])("the %d load state is French", async (status) => {
    await mount(<Editor fetcher={server(status)} entryId="01PAGE" />);
    await until(
      () =>
        !!document.querySelector("[data-emvb-editor-state]:not([data-emvb-editor-state=loading])"),
    );
    expect(leaks(document.querySelector("[data-emvb-editor-state]"))).toEqual([]);
  });

  test("the top bar and device bar of an open page are French", async () => {
    await mount(<Editor fetcher={server()} entryId="01PAGE" />);
    await until(() => !!document.querySelector(".emvb-save-status"));
    const bar = document.querySelector(".emvb-topbar")?.cloneNode(true) as Element | undefined;
    // The accessibility score belongs to the checker's own catalog.
    bar?.querySelector(".emvb-a11y-score")?.remove();
    expect(leaks(bar ?? null)).toEqual([]);
    expect(leaks(document.querySelector(".emvb-device-bar"))).toEqual([]);
    expect(document.querySelector("[data-emvb-editor]")?.getAttribute("aria-label")).toBe(
      "Éditeur EmVB : Tarifs",
    );
  });

  test("the command palette and its commands are French", async () => {
    const actions = editorCommands({
      surface: "palette",
      targetId: "head0001",
      isRoot: false,
      isParent: false,
      device: "desktop",
      canDuplicate: true,
      canDelete: true,
      runners: { duplicate: noop, saveSection: noop, editImage: noop, copy: noop },
    });
    const items = paletteItems({
      layout,
      design,
      selected: layout.root.children[0] ?? null,
      formsAvailable: false,
      insert: noop,
      select: noop,
      applyClass: noop,
      actions,
      // Element names are the element catalog's (french/elements.ts), checked there.
    }).filter((item) => !item.id.startsWith("insert:"));
    await mount(<CommandPalette open onOpenChange={noop} items={items} />);
    expect(leaks()).toEqual([]);
  });
});

describe("W-1125: French editor dialogs", () => {
  test("confirmations, shortcuts and scheduling are French", async () => {
    for (const dialog of [
      <ConflictDialog key="1" open onOpenChange={noop} onReload={noop} onOverwrite={noop} />,
      <RevertDialog key="2" open onOpenChange={noop} onRevert={noop} />,
      <LeaveDialog key="3" open onOpenChange={noop} onDiscard={noop} onSaveAndLeave={noop} />,
      <DeleteSubtreeDialog
        key="4"
        open
        onOpenChange={noop}
        label="Titre"
        count={3}
        onConfirm={noop}
      />,
      <ShortcutsDialog key="5" open onOpenChange={noop} />,
      <ScheduleDialog
        key="6"
        open
        onOpenChange={noop}
        scheduledAt={null}
        onSchedule={async () => null}
      />,
      <ScheduleDialog
        key="7"
        open
        onOpenChange={noop}
        scheduledAt="2026-12-01T09:00:00Z"
        onSchedule={async () => null}
      />,
      <SaveSectionDialog
        key="8"
        open
        onOpenChange={noop}
        defaultName="Héros"
        onSave={async () => null}
      />,
      <DeleteSavedSectionDialog
        key="9"
        name="Héros"
        onOpenChange={noop}
        onDelete={noop}
        onClosed={noop}
      />,
      <FieldPreview key="10" open onOpenChange={noop} device="desktop" render={() => null} />,
      <StyleCompareDialog key="11" device="desktop" onClose={noop} published={null} draft={null} />,
    ]) {
      // oxlint-disable-next-line no-await-in-loop -- one dialog at a time
      await mount(dialog);
      // oxlint-disable-next-line no-await-in-loop -- one dialog at a time
      await settle();
      expect(leaks()).toEqual([]);
    }
  });

  test("the page weight, share link and version timeline are French", async () => {
    await mount(
      <PerfMeterDialog open onOpenChange={noop} layout={layout} design={design} onSelect={noop} />,
    );
    expect(leaks()).toEqual([]);
    await mount(
      <ShareLinkDialog open onOpenChange={noop} layout={layout} design={design} title="Tarifs" />,
    );
    await until(() => !!document.querySelector("[data-emvb-share-size]"));
    expect(leaks()).toEqual([]);
    await mount(
      <TimelineDialog
        open
        onOpenChange={noop}
        fetcher={server()}
        collection="emvb_pages"
        entryId="01PAGE"
        current={layout}
        design={design}
        onApply={noop}
      />,
    );
    await until(() => !!document.querySelector("[data-emvb-version]"));
    expect(leaks()).toEqual([]);
  });

  test("the icon library and its failures are French", async () => {
    await mount(
      <IconLibraryDialog
        open
        onOpenChange={noop}
        currentId={undefined}
        loadSet={() => Promise.reject(new Error("réseau"))}
        onInsert={noop}
      />,
    );
    await until(() => document.body.textContent?.includes("Réessayer") === true);
    // The licence names (ISC, CC BY 4.0…) are the sets' own.
    const library = document.querySelector('[data-emvb-dialog="icon-library"]');
    expect(library ? englishLeaks(library, ["CC BY 4.0"]) : ["?"]).toEqual([]);
  });
});

describe("W-1125: French editor messages", () => {
  test("a toast with its action is French", async () => {
    const manager = createKumoToastManager();
    await mount(
      <EditorToasts toastManager={manager}>
        <span />
      </EditorToasts>,
    );
    await act(async () => {
      manager.add({
        title: editorText("{name} deleted", { name: editorText("Heading") }),
        description: editorText("Undo takes it back."),
        actions: [{ children: editorText("Restore"), onClick: noop }],
        timeout: 0,
      });
    });
    expect(leaks(document.querySelector("[data-emvb-toasts]"))).toEqual([]);
    expect(document.querySelector("[data-emvb-toasts]")?.textContent).toContain("Supprimé : Titre");
  });

  test("refusals from the core arrange, clipboard and saved-section rules are French", () => {
    for (const reason of [
      ...Object.values(REASONS),
      ...Object.values(CLIP_REASONS),
      ...Object.values(SAVED_SECTION_REASONS),
    ])
      expect(editorMessage(reason) === reason ? reason : "").toBe("");
  });

  test("a message no template fits stays whole instead of half translated", () => {
    // "{list} and {last}" is all slots at its ends, so it never stands for a finished sentence.
    const message = "Headings and a widget were left out.";
    expect(editorMessage(message)).toBe(message);
    expect(editorMessage("Tag: news")).toBe("Étiquette : news");
  });

  test("save, publish, paste and co-design messages are French", async () => {
    const page = { slug: "tarifs", layout };
    const messages = [
      ...[401, 404, 409, 422, 500].map(
        (status) => saveFailure(new ApiError(status, "X", "détail"), page).status,
      ),
      ...[401, 403, 404, 409, 500].map((status) =>
        publishFailureMessage(new ApiError(status, "X", "détail")),
      ),
      droppedText({ classes: 2, variables: 1, htmlIds: 1, unsafe: 1, images: 1 }),
      describeOp({ kind: "delete", id: "head0001" }, layout),
      describeOp({ kind: "class", id: "carte", value: null }, layout),
    ].map((m) => (typeof m === "string" ? m : m && "message" in m ? m.message : ""));
    document.body.textContent = messages.join("\n");
    expect(leaks()).toEqual([]);
    expect(editorText("Shift key")).toBe("Maj");
  });
});
