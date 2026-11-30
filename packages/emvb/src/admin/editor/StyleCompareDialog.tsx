import { editorText } from "./editor-language.ts";
import { Button, Dialog } from "@cloudflare/kumo";
import * as React from "react";
import type { EditorDevice } from "../../core/index.ts";
import { UI_CSS } from "../ui.ts";
import { canvasScale } from "./canvas/canvas-scale.ts";

export function StyleCompareDialog({
  device,
  onClose,
  published,
  draft,
}: {
  device: EditorDevice;
  onClose: () => void;
  published: string | null;
  draft: string | null;
}) {
  return (
    <Dialog.Root open onOpenChange={(open) => !open && onClose()}>
      <Dialog size="xl" className="emvb-style-compare p-4">
        <style>{UI_CSS}</style>
        <style>{COMPARE_CSS}</style>
        <div className="emvb-style-compare-head">
          <div>
            <Dialog.Title>{editorText("Compare Site styles")}</Dialog.Title>
            <Dialog.Description>
              {editorText("Both previews use the layout currently open in the editor.")}
            </Dialog.Description>
          </div>
          <Button variant="secondary" onClick={onClose}>
            {editorText("Back to editing")}
          </Button>
        </div>
        <StylePreviews
          device={device}
          panes={[
            { label: editorText("Published styles"), doc: published },
            { label: editorText("Draft styles"), doc: draft },
          ]}
        />
      </Dialog>
    </Dialog.Root>
  );
}

/** Side-by-side, script-free previews of the open layout, scaled to the pane (W-1120, W-1147). */
export function StylePreviews({
  device,
  panes,
}: {
  device: EditorDevice;
  panes: { label: string; doc: string | null }[];
}) {
  const pane = React.useRef<HTMLDivElement>(null);
  const [paneWidth, setPaneWidth] = React.useState(0);
  React.useLayoutEffect(() => {
    const element = pane.current;
    if (!element) return;
    const measure = () => setPaneWidth(element.clientWidth);
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  const { width, scale } = canvasScale(device, paneWidth, "fit");
  return (
    <div className="emvb-style-compare-grid">
      {panes.map(({ label, doc }, index) => (
        <div key={label}>
          <h2>{label}</h2>
          <div className="emvb-style-compare-pane" ref={index === 0 ? pane : undefined}>
            {doc !== null && (
              <iframe
                title={label}
                sandbox=""
                srcDoc={doc}
                style={{ width, height: `${100 / scale}%`, transform: `scale(${scale})` }}
              />
            )}
          </div>
        </div>
      ))}
    </div>
  );
}

export const COMPARE_CSS = `
.emvb-style-compare { width: min(1360px, 96vw); max-width: 96vw; }
.emvb-style-compare-head { display: flex; align-items: start; justify-content: space-between; gap: 12px; }
.emvb-style-compare-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px; margin-top: 16px; }
.emvb-style-compare-grid h2 { margin-bottom: 8px; font-size: 0.875rem; font-weight: 600; }
.emvb-style-compare-pane { overflow: hidden; height: 62vh; border-radius: 8px; background: var(--color-kumo-recessed); }
.emvb-style-compare-pane iframe { display: block; border: 0; background: #fff; transform-origin: top left; }
`;
