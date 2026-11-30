import { Button, Dialog } from "@cloudflare/kumo";
import * as React from "react";
import {
  designChangeLabel,
  designChanges,
  type DesignSystem,
  type EditorDevice,
} from "../../core/index.ts";
import { PLUGIN_ID } from "../../constants.ts";
import { requestJson, type Fetcher } from "../api.ts";
import { UI_CSS } from "../ui.ts";
import { editorText } from "./editor-language.ts";
import { COMPARE_CSS, StylePreviews } from "./StyleCompareDialog.tsx";

type HistoryItem = {
  id: string;
  at: string;
  kind: "draft" | "publish";
  by: "editor" | "agent";
  userName: string | null;
};

const base = `/_emdash/api/plugins/${PLUGIN_ID}`;

const when = (iso: string) => {
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? iso : date.toLocaleString();
};

const who = (item: HistoryItem) =>
  item.by === "agent"
    ? `${editorText("AI agent")}${item.userName ? ` (${item.userName})` : ""}`
    : (item.userName ?? editorText("Unknown user"));

/**
 * W-1147: the recorded Site styles drafts and publishes (the last 50), each previewed beside the
 * current draft on the open layout. Restoring saves it as the draft; publishing stays a choice.
 */
export function StyleHistoryDialog({
  fetcher,
  device,
  current,
  render,
  onRestore,
  onClose,
}: {
  fetcher: Fetcher;
  device: EditorDevice;
  /** The current style draft. */
  current: DesignSystem;
  /** The open layout previewed with a design, or null when there is no layout. */
  render: (design: DesignSystem) => string | null;
  onRestore: (design: DesignSystem) => Promise<void>;
  onClose: () => void;
}) {
  const [items, setItems] = React.useState<HistoryItem[] | null>(null);
  const [picked, setPicked] = React.useState<string | null>(null);
  const [designs, setDesigns] = React.useState<ReadonlyMap<string, DesignSystem>>(new Map());
  const [message, setMessage] = React.useState<{ error: boolean; text: string } | null>(null);
  const [busy, setBusy] = React.useState(false);
  React.useEffect(() => {
    let cancelled = false;
    requestJson<{ items: HistoryItem[] }>(fetcher, `${base}/design/history`).then(
      (body) => {
        if (cancelled) return;
        setItems(body.items);
        setPicked(body.items[0]?.id ?? null);
      },
      (error: unknown) => {
        if (cancelled) return;
        setItems([]);
        setMessage({ error: true, text: error instanceof Error ? error.message : String(error) });
      },
    );
    return () => {
      cancelled = true;
    };
  }, [fetcher]);
  React.useEffect(() => {
    if (!picked || designs.has(picked)) return;
    let cancelled = false;
    requestJson<{ design: DesignSystem }>(fetcher, `${base}/design/history/get`, {
      method: "POST",
      body: { id: picked },
    }).then(
      (body) => {
        if (!cancelled) setDesigns((map) => new Map(map).set(picked, body.design));
      },
      (error: unknown) => {
        if (cancelled) return;
        setMessage({ error: true, text: error instanceof Error ? error.message : String(error) });
      },
    );
    return () => {
      cancelled = true;
    };
  }, [fetcher, picked, designs]);
  const item = items?.find((entry) => entry.id === picked);
  const design = picked ? designs.get(picked) : undefined;
  const changes = design ? designChanges(current, design) : [];
  const restore = async () => {
    if (!design || busy) return;
    setBusy(true);
    setMessage(null);
    try {
      await onRestore(design);
      setMessage({
        error: false,
        text: editorText("Restored as the style draft. Publish styles when you're ready."),
      });
    } catch (error) {
      setMessage({ error: true, text: error instanceof Error ? error.message : String(error) });
    } finally {
      setBusy(false);
    }
  };
  return (
    <Dialog.Root open onOpenChange={(open) => !open && onClose()}>
      <Dialog size="xl" className="emvb-style-compare p-4" data-emvb-style-history="">
        <style>{UI_CSS}</style>
        <style>{COMPARE_CSS}</style>
        <div className="emvb-style-compare-head">
          <div>
            <Dialog.Title>{editorText("Site styles history")}</Dialog.Title>
            <Dialog.Description>
              {editorText(
                "The last 50 style drafts and publishes. Previews use the layout open in the editor.",
              )}
            </Dialog.Description>
          </div>
          <Button variant="secondary" onClick={onClose}>
            {editorText("Back to editing")}
          </Button>
        </div>
        {items === null && (
          <p className="emvb-helper" role="status" aria-live="polite">
            {editorText("Loading history…")}
          </p>
        )}
        {items?.length === 0 && !message && (
          <p className="emvb-helper" role="status" data-emvb-style-history-empty="">
            {editorText("No Site styles saved yet. Each style save and publish adds one.")}
          </p>
        )}
        {items && items.length > 0 && (
          <div className="emvb-timeline-body">
            <ol className="emvb-timeline-list" aria-label={editorText("Recorded Site styles")}>
              {items.map((entry) => (
                <li key={entry.id}>
                  <button
                    type="button"
                    className="emvb-timeline-version"
                    aria-current={entry.id === picked ? "true" : undefined}
                    data-emvb-style-version={entry.id}
                    onClick={() => {
                      setPicked(entry.id);
                      setMessage(null);
                    }}
                  >
                    <span className="emvb-timeline-when">
                      <strong>
                        {editorText(entry.kind === "publish" ? "Published" : "Draft")}
                      </strong>
                      <span>{when(entry.at)}</span>
                      <span className="emvb-timeline-time">{who(entry)}</span>
                    </span>
                  </button>
                </li>
              ))}
            </ol>
            <div className="emvb-timeline-main">
              {design && item ? (
                <>
                  <StylePreviews
                    device={device}
                    panes={[
                      { label: editorText("Current draft styles"), doc: render(current) },
                      { label: `${when(item.at)} · ${who(item)}`, doc: render(design) },
                    ]}
                  />
                  <ul className="emvb-timeline-changes" data-emvb-style-history-changes="">
                    {changes.length === 0 ? (
                      <li>{editorText("Same as the current draft.")}</li>
                    ) : (
                      changes.map((change) => (
                        <li key={`${change.kind}:${change.what}:${change.name}`}>
                          {designChangeLabel(change)}
                        </li>
                      ))
                    )}
                  </ul>
                  <p className="emvb-helper">
                    {editorText(
                      "Restoring replaces the style draft; the published styles don't change until you publish them. The current draft stays in this history.",
                    )}
                  </p>
                  <Button
                    variant="primary"
                    data-emvb-style-restore=""
                    aria-disabled={busy}
                    onClick={() => void restore()}
                  >
                    {editorText("Restore as draft")}
                  </Button>
                </>
              ) : (
                !message && (
                  <p className="emvb-helper" role="status">
                    {editorText("Loading history…")}
                  </p>
                )
              )}
            </div>
          </div>
        )}
        {/* Kept mounted so screen readers announce the restore. */}
        <p
          className="emvb-helper"
          role="status"
          aria-live="polite"
          data-emvb-style-history-status=""
        >
          {message && !message.error ? message.text : ""}
        </p>
        {message?.error && (
          <p className="emvb-helper" role="alert" data-emvb-style-history-error="">
            {message.text}
          </p>
        )}
      </Dialog>
    </Dialog.Root>
  );
}
