import { Button, Checkbox, Dialog, Loader, Radio, Select } from "@cloudflare/kumo";
import { CopySimpleIcon, DownloadSimpleIcon } from "@phosphor-icons/react";
import * as React from "react";
import type { Fetcher } from "../api.ts";
import type { PageSummary } from "../content-api.ts";
import { DialogCloseButton } from "../editor/DialogCloseButton.tsx";
import { useMediaQuery } from "../editor/useMediaQuery.ts";
import {
  copyPagesAsRichText,
  richTextTargets,
  type CopyResult,
  type RichTextTarget,
} from "../copy-rich-text.ts";
import {
  canvasSources,
  exportableEntries,
  exportSite,
  type CanvasSource,
  type ExportResult,
} from "../export-api.ts";
import { downloadBlob } from "../image-editor/flatten.ts";
import { leftOutText } from "../widgets/ConvertToRichText.tsx";
import { BUTTON, FIELD, SOLID_PRIMARY, UI_CSS } from "../ui.ts";
import { editorMessage, editorText } from "../editor/editor-language.ts";

const ALL = "__all__";
/** The "Export from" value for EmVB pages; a collection's slug otherwise (W-977). */
const PAGES = "__pages__";
/** W-978: the pages ticked in the list. */
const SELECTED = "__selected__";

/** Opens Export pages (W-963), next to Import on the Pages list. */
export function ExportButton({ onClick }: { onClick: () => void }) {
  return (
    <Button
      variant="secondary"
      className={BUTTON}
      icon={<DownloadSimpleIcon aria-hidden="true" />}
      onClick={onClick}
      data-emvb-export-pages=""
    >
      {editorText("Export pages")}
    </Button>
  );
}

/** `one` and `many` are catalogue keys with an `{n}` slot. */
const plural = (n: number, one: string, many: string) => editorText(n === 1 ? one : many, { n });

/** What the finished export holds, in a sentence or two. */
function exportSummary(result: ExportResult, noun = "page"): string {
  const { report } = result.site;
  const parts = [
    noun === "entry"
      ? plural(report.pages.length, "Downloaded {n} entry.", "Downloaded {n} entries.")
      : plural(report.pages.length, "Downloaded {n} page.", "Downloaded {n} pages."),
  ];
  if (report.skipped.length > 0)
    parts.push(
      plural(
        report.skipped.length,
        "{n} page couldn't be read and is left out.",
        "{n} pages couldn't be read and are left out.",
      ),
    );
  const snapshotPages = new Set(report.snapshots.map((s) => s.path)).size;
  if (snapshotPages > 0)
    parts.push(
      plural(
        snapshotPages,
        "{n} page has parts that need the live site, such as loops or forms.",
        "{n} pages have parts that need the live site, such as loops or forms.",
      ),
    );
  if (result.copied > 0)
    parts.push(plural(result.copied, "{n} media file copied.", "{n} media files copied."));
  if (result.failed > 0)
    parts.push(
      plural(
        result.failed,
        "{n} media file couldn't be copied and stays linked.",
        "{n} media files couldn't be copied and stay linked.",
      ),
    );
  parts.push(editorText("EXPORT-REPORT.md in the zip has the details."));
  return parts.join(" ");
}

/** What copying as rich text did, in a sentence or two. */
function copySummary(result: CopyResult, target: RichTextTarget): string {
  const parts = [
    editorText(
      result.created.length === 1
        ? "Created {n} draft in {target}."
        : "Created {n} drafts in {target}.",
      { n: result.created.length, target: target.label },
    ),
  ];
  if (result.failed.length > 0)
    parts.push(
      editorText("Not copied: {list}.", {
        list: result.failed.map((f) => `${f.title} (${editorMessage(f.message)})`).join("; "),
      }),
    );
  const left = leftOutText(result.skipped);
  if (left)
    parts.push(editorText("Left out, as rich text can't hold them: {list}.", { list: left }));
  return parts.join(" ");
}

export function ExportDialog({
  fetcher,
  open,
  onOpenChange,
  pages,
  selectedIds = [],
}: {
  fetcher: Fetcher;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  pages: readonly PageSummary[];
  /** W-978: pages ticked in the list; the dialog starts with them. */
  selectedIds?: readonly string[];
}) {
  const published = pages.filter(
    (page) => page.status === "published" || page.status === "changed",
  );
  const [pageId, setPageId] = React.useState(ALL);
  // W-977: EmVB pages, or one of your collections with a canvas field.
  const [from, setFrom] = React.useState(PAGES);
  const [sources, setSources] = React.useState<CanvasSource[]>([]);
  const [entries, setEntries] = React.useState<{ id: string; title: string }[] | null>(null);
  const source = sources.find((s) => s.collection === from);
  const [copyMedia, setCopyMedia] = React.useState(true);
  const [format, setFormat] = React.useState<"html" | "rich">("html");
  const [targets, setTargets] = React.useState<RichTextTarget[] | null>(null);
  const [targetSlug, setTargetSlug] = React.useState("");
  const target = targets?.find((t) => t.slug === targetSlug);
  const [state, setState] = React.useState<
    | { kind: "idle" }
    | { kind: "busy" }
    | { kind: "done"; text: string }
    | { kind: "error"; text: string }
  >({ kind: "idle" });
  const reducedMotion = useMediaQuery("(prefers-reduced-motion: reduce)");
  const busy = state.kind === "busy";

  React.useEffect(() => {
    if (open) setState({ kind: "idle" });
  }, [open]);
  const selectedKey = selectedIds.join(" ");
  React.useEffect(() => {
    if (open && selectedKey) {
      setFrom(PAGES);
      setPageId(SELECTED);
    }
  }, [open, selectedKey]);

  React.useEffect(() => {
    if (!open) return;
    let active = true;
    canvasSources(fetcher).then(
      (found) => active && setSources(found),
      () => active && setSources([]),
    );
    return () => {
      active = false;
    };
  }, [open, fetcher]);

  React.useEffect(() => {
    setEntries(null);
    setPageId((current) => (current === SELECTED && !source ? current : ALL));
    if (!source) return;
    let active = true;
    exportableEntries(fetcher, source).then(
      (found) => active && setEntries(found),
      () => active && setEntries([]),
    );
    return () => {
      active = false;
    };
  }, [source, fetcher]);

  React.useEffect(() => {
    if (!open || format !== "rich" || targets) return;
    let active = true;
    richTextTargets(fetcher).then(
      (found) => {
        if (!active) return;
        setTargets(found);
        setTargetSlug((current) => current || found[0]?.slug || "");
      },
      () => active && setTargets([]),
    );
    return () => {
      active = false;
    };
  }, [open, format, targets, fetcher]);

  const copy = async () => {
    if (busy || !target) return;
    setState({ kind: "busy" });
    try {
      const result = await copyPagesAsRichText(
        fetcher,
        target,
        pageId === ALL ? undefined : pageId === SELECTED ? selectedIds : pageId,
      );
      setState({
        kind: result.created.length > 0 ? "done" : "error",
        text: copySummary(result, target),
      });
    } catch (error) {
      setState({
        kind: "error",
        text: editorText("Copying didn't finish: {reason}. Try again.", {
          reason: editorMessage(error instanceof Error ? error.message : String(error)),
        }),
      });
    }
  };
  // Entries of your own collections already have Convert to rich text on their Canvas card.
  const rich = format === "rich" && !source;
  const choices = source ? (entries ?? []) : published;
  const noun = source ? "entry" : "page";
  const allLabel = editorText(
    source ? "All published entries ({n})" : "All published pages ({n})",
    { n: choices.length },
  );
  const unavailable = choices.length === 0 || (rich && !target);

  const run = async () => {
    if (busy) return;
    setState({ kind: "busy" });
    try {
      const date = new Date().toISOString().slice(0, 10);
      const result = await exportSite(fetcher, {
        ...(pageId === ALL ? {} : { onlyPageId: pageId === SELECTED ? selectedIds : pageId }),
        ...(source ? { source } : {}),
        copyMedia,
        origin: window.location.origin,
        date,
      });
      if (result.site.report.pages.length === 0) {
        setState({ kind: "error", text: editorText("There's nothing published to export yet.") });
        return;
      }
      const name =
        pageId === ALL || pageId === SELECTED
          ? `emvb-export-${source ? `${source.collection}-` : ""}${date}.zip`
          : `emvb-export-${result.site.report.pages[0]?.path.replace("/", "") ?? "page"}-${date}.zip`;
      downloadBlob(
        new Blob([result.zip as Uint8Array<ArrayBuffer>], { type: "application/zip" }),
        name,
      );
      setState({ kind: "done", text: exportSummary(result, noun) });
    } catch (error) {
      setState({
        kind: "error",
        text: editorText("The export didn't finish: {reason}. Try again.", {
          reason: editorMessage(error instanceof Error ? error.message : String(error)),
        }),
      });
    }
  };

  return (
    <Dialog.Root
      open={open}
      onOpenChange={(next) => {
        if (!next && busy) return;
        onOpenChange(next);
      }}
    >
      <Dialog size="base" className="p-6">
        <style>{UI_CSS}</style>
        <div data-emvb-dialog="export-pages" className="emvb-dialog">
          <Dialog.Title>{editorText("Export pages")}</Dialog.Title>
          <Dialog.Description>
            {editorText(
              "Take your published pages elsewhere. Drafts and unpublished changes aren't included, and your EmVB pages aren't changed.",
            )}
          </Dialog.Description>
          <div className="emvb-export-fields">
            {sources.length > 0 && (
              <Select
                label={editorText("Export from")}
                className={FIELD}
                value={from}
                onValueChange={(value) => {
                  setFrom(typeof value === "string" ? value : PAGES);
                  setState({ kind: "idle" });
                }}
                renderValue={(value: unknown) =>
                  sources.find((s) => s.collection === value)?.label ?? editorText("EmVB pages")
                }
                data-emvb-export-from=""
              >
                <Select.Option value={PAGES}>{editorText("EmVB pages")}</Select.Option>
                {sources.map((s) => (
                  <Select.Option key={s.collection} value={s.collection}>
                    {s.label}
                  </Select.Option>
                ))}
              </Select>
            )}
            {source && (
              <p className="emvb-helper" data-emvb-export-entries-note="">
                {editorText(
                  "Published entries with an EmVB layout, as HTML and CSS. Entries without a layout use your site's own template, so they aren't included.",
                )}
              </p>
            )}
            {!source && (
              <Radio.Group
                legend={editorText("Export as")}
                appearance="card"
                value={format}
                onValueChange={(value) => {
                  setFormat(value === "rich" ? "rich" : "html");
                  setState({ kind: "idle" });
                }}
                disabled={busy}
              >
                <Radio.Item
                  value="html"
                  label={editorText("HTML and CSS files")}
                  description={editorText(
                    "A zip you can host anywhere, with the header, footer and popups each page shows.",
                  )}
                />
                <Radio.Item
                  value="rich"
                  label={editorText("Rich text in a collection")}
                  description={editorText(
                    "A draft entry per page in one of your collections, with its words, headings, lists, links and images. The design doesn't come across.",
                  )}
                />
              </Radio.Group>
            )}
            {source && entries === null && (
              <p className="emvb-helper">{editorText("Finding entries…")}</p>
            )}
            <Select
              label={editorText(source ? "Entries" : "Pages")}
              className={FIELD}
              value={pageId}
              onValueChange={(value) => setPageId(typeof value === "string" ? value : ALL)}
              renderValue={(value: unknown) =>
                value === SELECTED
                  ? editorText("Selected pages ({n})", { n: selectedIds.length })
                  : value === ALL || !value
                    ? allLabel
                    : (choices.find((page) => page.id === value)?.title ??
                      editorText(source ? "Entry" : "Page"))
              }
            >
              <Select.Option value={ALL}>{allLabel}</Select.Option>
              {!source && selectedIds.length > 0 && (
                <Select.Option value={SELECTED}>
                  {editorText("Selected pages ({n})", { n: selectedIds.length })}
                </Select.Option>
              )}
              {choices.map((page) => (
                <Select.Option key={page.id} value={page.id}>
                  {page.title}
                </Select.Option>
              ))}
            </Select>
            {!rich && (
              <Checkbox
                label={editorText("Copy this site's images and files into the export")}
                checked={copyMedia}
                onCheckedChange={(checked: boolean) => setCopyMedia(checked)}
              />
            )}
            {rich && targets === null && (
              <p className="emvb-helper">{editorText("Finding collections…")}</p>
            )}
            {rich && targets?.length === 0 && (
              <p className="emvb-helper" data-emvb-no-targets="">
                {editorText("None of your collections has a rich-text field to copy into.")}
              </p>
            )}
            {rich && targets && targets.length > 0 && (
              <Select
                label={editorText("Collection")}
                className={FIELD}
                value={targetSlug}
                onValueChange={(value) => setTargetSlug(typeof value === "string" ? value : "")}
                renderValue={(value: unknown) =>
                  targets.find((t) => t.slug === value)?.label ?? editorText("Choose a collection")
                }
              >
                {targets.map((t) => (
                  <Select.Option key={t.slug} value={t.slug}>
                    {t.label}
                  </Select.Option>
                ))}
              </Select>
            )}
          </div>
          <p
            className={state.kind === "error" ? "emvb-helper emvb-danger-text" : "emvb-helper"}
            role="status"
            data-emvb-export-status=""
          >
            {state.kind === "busy" && editorText(rich ? "Copying…" : "Exporting…")}
            {(state.kind === "done" || state.kind === "error") && state.text}
          </p>
          <div className="emvb-dialog-actions">
            <DialogCloseButton>
              {editorText(state.kind === "done" ? "Close" : "Cancel")}
            </DialogCloseButton>
            <Button
              variant="primary"
              className={BUTTON}
              style={SOLID_PRIMARY}
              icon={
                busy && !reducedMotion ? (
                  <Loader size={14} />
                ) : rich ? (
                  <CopySimpleIcon aria-hidden="true" />
                ) : (
                  <DownloadSimpleIcon aria-hidden="true" />
                )
              }
              aria-disabled={busy || unavailable}
              aria-busy={busy}
              onClick={() => {
                if (unavailable) return;
                void (rich ? copy() : run());
              }}
            >
              {editorText(
                busy ? (rich ? "Copying…" : "Exporting…") : rich ? "Copy pages" : "Export",
              )}
            </Button>
          </div>
        </div>
      </Dialog>
    </Dialog.Root>
  );
}
