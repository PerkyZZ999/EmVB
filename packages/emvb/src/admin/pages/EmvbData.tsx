import { Banner, Button, Radio } from "@cloudflare/kumo";
import {
  DatabaseIcon,
  DownloadSimpleIcon,
  FileArrowUpIcon,
  WarningCircleIcon,
} from "@phosphor-icons/react";
import * as React from "react";
import type { Fetcher } from "../api.ts";
import {
  EMVB_DATA_STORES,
  MAX_EMVB_DATA_BYTES,
  readEmvbData,
  type EmvbData,
  type EmvbDataStore,
} from "../../core/emvb-data.ts";
import { exportEmvbData, importEmvbData, type ImportCounts } from "../emvb-data-api.ts";
import { downloadBlob } from "../image-editor/flatten.ts";
import { editorMessage, editorText } from "../editor/editor-language.ts";
import { BUTTON, SOLID_PRIMARY } from "../ui.ts";
import { SectionHead } from "./section-head.tsx";

const LABELS: Record<EmvbDataStore, string> = {
  design: "Site styles (published and draft)",
  designhistory: "Site styles history",
  icons: "Uploaded icons",
  fonts: "Font files",
  emvb_saved_sections: "Saved sections",
  versionnames: "Version names",
  undo: "Saved undo steps",
  emvb_proposals: "Agent proposals",
  emvb_requests: "Agent requests",
};

const ADMIN_ROLE = 50;

type Counts = Record<EmvbDataStore, ImportCounts>;
type Pending = { name: string; data: EmvbData; counts: Counts };

const sum = (counts: Counts, key: keyof ImportCounts) =>
  EMVB_DATA_STORES.reduce((n, store) => n + counts[store][key], 0);

/** One collection's line in the import preview, or null when the file has none of it. */
function planLine(c: ImportCounts): string | null {
  const parts = [
    c.new > 0 ? editorText("{n} new", { n: c.new }) : "",
    c.changed > 0 ? editorText("{n} different on this site", { n: c.changed }) : "",
    c.same > 0 ? editorText("{n} already here", { n: c.same }) : "",
    c.refused > 0 ? editorText("{n} can't be used", { n: c.refused }) : "",
  ].filter(Boolean);
  return parts.length > 0 ? parts.join(", ") : null;
}

/**
 * Export / import EmVB data (QA_1.7 D-1), admins only. EmDash's own site export leaves plugin
 * storage out, so Site styles, saved sections, uploaded icons and fonts and the rest move with
 * this file. Import first shows what would change and keeps this site's version of anything
 * different unless the admin picks Replace.
 */
export function EmvbDataCard({ fetcher, role }: { fetcher: Fetcher; role: number }) {
  const [busy, setBusy] = React.useState<"export" | "check" | "import" | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [pending, setPending] = React.useState<Pending | null>(null);
  const [replace, setReplace] = React.useState(false);
  const [done, setDone] = React.useState<string | null>(null);
  const fileRef = React.useRef<HTMLInputElement>(null);
  const cancelRef = React.useRef<HTMLButtonElement>(null);
  const importRef = React.useRef<HTMLButtonElement>(null);

  React.useEffect(() => {
    if (pending) cancelRef.current?.focus();
  }, [pending]);

  const fail = (e: unknown) => setError(editorMessage(e instanceof Error ? e.message : String(e)));

  const exportData = async () => {
    setBusy("export");
    setError(null);
    setDone(null);
    try {
      const data = await exportEmvbData(fetcher);
      const day = data.exportedAt.slice(0, 10);
      downloadBlob(
        new Blob([JSON.stringify(data)], { type: "application/json" }),
        `emvb-data-${day}.json`,
      );
      setDone(editorText("Downloaded the EmVB data."));
    } catch (e) {
      fail(e);
    } finally {
      setBusy(null);
    }
  };

  const check = async (file: File) => {
    setError(null);
    setDone(null);
    setPending(null);
    if (file.size > MAX_EMVB_DATA_BYTES) {
      setError(editorText("This file is too large to be an EmVB data export."));
      return;
    }
    setBusy("check");
    try {
      const read = readEmvbData(await file.text());
      if (!read.ok) {
        setError(editorText(read.reason));
        return;
      }
      const counts = await importEmvbData(fetcher, read.data, { write: false, replace: false });
      setReplace(false);
      setPending({ name: file.name, data: read.data, counts });
    } catch (e) {
      fail(e);
    } finally {
      setBusy(null);
    }
  };

  const runImport = async () => {
    if (!pending) return;
    setBusy("import");
    setError(null);
    try {
      const counts = await importEmvbData(fetcher, pending.data, { write: true, replace });
      setPending(null);
      const refused = sum(counts, "refused");
      setDone(
        [
          editorText("Imported {n} items.", { n: sum(counts, "written") }),
          refused > 0 ? editorText("{n} couldn't be used and were left out.", { n: refused }) : "",
          editorText("Reload the editor to see them."),
        ]
          .filter(Boolean)
          .join(" "),
      );
      importRef.current?.focus();
    } catch (e) {
      fail(e);
    } finally {
      setBusy(null);
    }
  };

  // The routes are admin-only too (plugins:manage); editors don't see a card they can't use.
  if (role < ADMIN_ROLE) return null;
  const changed = pending ? sum(pending.counts, "changed") : 0;
  const nothing =
    pending !== null && sum(pending.counts, "new") === 0 && (changed === 0 || !replace);

  return (
    <section
      className="emvb-surface-card emvb-agents-section"
      aria-labelledby="emvb-data-title"
      data-emvb-data=""
    >
      <SectionHead id="emvb-data-title" icon={DatabaseIcon} title={editorText("EmVB data")}>
        {editorText(
          "EmDash's site export doesn't include EmVB data: Site styles and their history, saved sections, uploaded icons and fonts, version names, undo steps, agent requests and proposals. Export it here too, and import it after moving or restoring the site.",
        )}
      </SectionHead>
      <div className="emvb-list-actions">
        <Button
          variant="secondary"
          className={BUTTON}
          icon={<DownloadSimpleIcon aria-hidden="true" />}
          onClick={() => void exportData()}
          disabled={busy !== null}
          data-emvb-data-export=""
        >
          {editorText(busy === "export" ? "Exporting…" : "Export EmVB data")}
        </Button>
        <Button
          ref={importRef}
          variant="secondary"
          className={BUTTON}
          icon={<FileArrowUpIcon aria-hidden="true" />}
          onClick={() => fileRef.current?.click()}
          disabled={busy !== null}
        >
          {editorText(busy === "check" ? "Reading the file…" : "Import EmVB data")}
        </Button>
        <input
          ref={fileRef}
          type="file"
          accept="application/json,.json"
          hidden
          data-emvb-data-file=""
          aria-label={editorText("Import EmVB data")}
          onChange={(event) => {
            const file = event.currentTarget.files?.[0];
            event.currentTarget.value = "";
            if (file) void check(file);
          }}
        />
      </div>
      <output className="emvb-helper" data-emvb-data-status="">
        {done ?? ""}
      </output>
      {error && (
        <Banner
          variant="error"
          icon={<WarningCircleIcon aria-hidden="true" />}
          title={editorText("Couldn't move the EmVB data")}
          description={error}
        />
      )}
      {pending && (
        <div
          className="emvb-data-confirm"
          role="alertdialog"
          aria-labelledby="emvb-data-confirm-title"
          data-emvb-data-confirm=""
        >
          <p className="emvb-field-label" id="emvb-data-confirm-title">
            {editorText("Import {name}?", { name: pending.name })}
          </p>
          {pending.data.emvbVersion && (
            <p className="emvb-helper">
              {editorText("Exported from EmVB {version} on {date}.", {
                version: pending.data.emvbVersion,
                date: pending.data.exportedAt.slice(0, 10),
              })}
            </p>
          )}
          <ul className="emvb-helper" data-emvb-data-plan="">
            {EMVB_DATA_STORES.map((store) => {
              const line = planLine(pending.counts[store]);
              return line ? (
                <li key={store} data-emvb-data-store={store}>
                  {`${editorText(LABELS[store])}: ${line}`}
                </li>
              ) : null;
            })}
          </ul>
          {changed > 0 && (
            <Radio.Group
              legend={editorText("Items that are different on this site")}
              value={replace ? "replace" : "keep"}
              onValueChange={(value) => setReplace(value === "replace")}
            >
              <Radio.Item value="keep" label={editorText("Keep this site's version")} />
              <Radio.Item value="replace" label={editorText("Replace them with the file's")} />
            </Radio.Group>
          )}
          <div className="emvb-dialog-actions">
            <Button
              ref={cancelRef}
              type="button"
              variant="secondary"
              className={BUTTON}
              onClick={() => {
                setPending(null);
                importRef.current?.focus();
              }}
            >
              {editorText("Cancel")}
            </Button>
            <Button
              type="button"
              variant="primary"
              className={BUTTON}
              style={SOLID_PRIMARY}
              disabled={busy !== null || nothing}
              onClick={() => void runImport()}
              data-emvb-data-run=""
            >
              {editorText(busy === "import" ? "Importing…" : "Import")}
            </Button>
          </div>
        </div>
      )}
    </section>
  );
}
