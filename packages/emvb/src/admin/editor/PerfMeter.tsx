import { editorLocale, editorMessage, editorText } from "./editor-language.ts";
import { Dialog } from "@cloudflare/kumo";
import * as React from "react";
import {
  measurePage,
  PERF_BUDGETS,
  SCRIPT_LABELS,
  type DesignSystem,
  type Layout,
  type PerfKind,
  type ThemeDynamicData,
} from "../../core/index.ts";
import { elementName } from "./element-chrome.ts";
import { useEditedNoun } from "./edited-noun.ts";
import { DialogCloseButton } from "./DialogCloseButton.tsx";

const KINDS: { kind: PerfKind; label: string }[] = [
  { kind: "html", label: "HTML" },
  { kind: "css", label: "CSS" },
  { kind: "js", label: "JavaScript" },
  { kind: "images", label: "Images" },
];

/** UX-083: "1.4 KB", "100 KB", "1.5 MB": one decimal only where it says something. */
export const kb = (bytes: number) => {
  if (bytes < 1000) return editorText("{n} B", { n: bytes });
  // W-771: round before choosing the form, so 1999 B is "2 KB", not "2.0 KB", and 999.6 KB is "1 MB".
  const inMb = Math.round(bytes / 1000) >= 1000;
  const raw = inMb ? bytes / 1_000_000 : bytes / 1000;
  const value = raw >= 100 ? Math.round(raw) : Math.round(raw * 10) / 10;
  return editorText(inMb ? "{n} MB" : "{n} KB", { n: value.toLocaleString(editorLocale()) });
};

/**
 * The page's weight against its budget (W-310): one bar per kind, the scripts it loads (zero
 * by default, W-311), warnings, and the heaviest sections, each a click away on the canvas.
 */
export function PerfMeterDialog({
  open,
  onOpenChange,
  layout,
  design,
  parts,
  onSelect,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  layout: Layout | null;
  design: DesignSystem;
  /** W-671: the synced sections and Loop Item parts the canvas shows, weighed with the page. */
  parts?: ThemeDynamicData;
  onSelect: (id: string) => void;
}) {
  const noun = useEditedNoun();
  const measured = React.useMemo(
    () => (open && layout ? measurePage(layout, design, parts) : null),
    [open, layout, design, parts],
  );
  // W-1172: the closing dialog keeps its last report. Emptying it removed the focused section
  // button, and Firefox and WebKit then drop focus to <body>, so it never went back to the opener.
  const [report, setReport] = React.useState(measured);
  if (measured && measured !== report) setReport(measured);
  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog size="base" className="p-6 emvb-perf" data-emvb-perf="">
        <div className="emvb-dialog" data-emvb-dialog="perf">
          <Dialog.Title>{editorText("Page weight")}</Dialog.Title>
          {report && (
            <>
              <ul className="emvb-perf-bars">
                {KINDS.map(({ kind, label }) => {
                  const share = Math.min(1, report.bytes[kind] / PERF_BUDGETS[kind]);
                  const over = report.over.includes(kind);
                  return (
                    <li key={kind} data-emvb-perf-kind={kind} data-over={over ? "" : undefined}>
                      <span className="emvb-perf-label">{editorText(label)}</span>
                      <span
                        className="emvb-perf-bar"
                        role="meter"
                        aria-label={editorText("{kind} weight", { kind: editorText(label) })}
                        aria-valuemin={0}
                        aria-valuemax={PERF_BUDGETS[kind]}
                        aria-valuenow={Math.min(report.bytes[kind], PERF_BUDGETS[kind])}
                        aria-valuetext={editorText("{size} of {budget}", {
                          size: kb(report.bytes[kind]),
                          budget: kb(PERF_BUDGETS[kind]),
                        })}
                      >
                        <span style={{ width: `${Math.round(share * 100)}%` }} />
                      </span>
                      <span className="emvb-perf-value">
                        {kb(report.bytes[kind])} / {kb(PERF_BUDGETS[kind])}
                      </span>
                    </li>
                  );
                })}
              </ul>
              <p className="emvb-helper" data-emvb-perf-js="">
                {report.scripts.length === 0
                  ? editorText("Zero JavaScript: this {noun} is plain HTML and CSS.", {
                      noun: editorText(noun),
                    })
                  : editorText("Scripts: {list}.", {
                      list: report.scripts
                        .map((s) => editorText(SCRIPT_LABELS[s.script]))
                        .join(", "),
                    })}
              </p>
              {report.warnings.length > 0 && (
                <ul className="emvb-perf-warnings" data-emvb-perf-warnings="">
                  {report.warnings.map((warning) => (
                    <li key={warning}>{editorMessage(warning)}</li>
                  ))}
                </ul>
              )}
              {report.sections.length > 0 && (
                <>
                  <h3 className="emvb-perf-heading">{editorText("Heaviest sections")}</h3>
                  <ol className="emvb-perf-sections">
                    {report.sections.slice(0, 5).map((section) => (
                      <li key={section.id}>
                        <button
                          type="button"
                          className="emvb-link-button"
                          data-emvb-perf-section={section.id}
                          onClick={() => {
                            onSelect(section.id);
                            onOpenChange(false);
                          }}
                        >
                          {section.label || editorText(elementName(section.type) ?? section.type)}
                        </button>{" "}
                        {kb(section.bytes)}
                        {section.images > 0
                          ? ` · ${editorText(section.images === 1 ? "{n} image" : "{n} images", { n: section.images })}`
                          : ""}
                      </li>
                    ))}
                  </ol>
                </>
              )}
              <p className="emvb-helper">
                {editorText(
                  "HTML and CSS are gzipped estimates; image sizes come from their width and height.",
                )}
              </p>
            </>
          )}
          <div className="emvb-dialog-actions">
            <DialogCloseButton>{editorText("Close")}</DialogCloseButton>
          </div>
        </div>
      </Dialog>
    </Dialog.Root>
  );
}
