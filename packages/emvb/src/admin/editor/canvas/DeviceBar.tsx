import { editorText, tabScrollLabels } from "../editor-language.ts";
import { Button, Tabs } from "@cloudflare/kumo";
import {
  DesktopIcon,
  DeviceMobileIcon,
  DeviceTabletIcon,
  type Icon,
  LaptopIcon,
  MonitorIcon,
} from "@phosphor-icons/react";
import * as React from "react";
import { EDITOR_DEVICES, type EditorDevice } from "../../../core/index.ts";

const LABELS: Record<EditorDevice, string> = {
  wide: "Wide screen",
  desktop: "Desktop",
  laptop: "Laptop",
  tablet: "Tablet",
  mobile: "Mobile",
};

const ICONS: Record<EditorDevice, Icon> = {
  wide: MonitorIcon,
  desktop: DesktopIcon,
  laptop: LaptopIcon,
  tablet: DeviceTabletIcon,
  mobile: DeviceMobileIcon,
};

/** The zoom button's text: the fitted scale, or 100% (W-158). */
const zoomText = (zoom: "fit" | "actual", scale: number) =>
  zoom === "fit" ? `${editorText("Fit")} · ${Math.round(scale * 100)}%` : "100%";

/** The device's icon (decorative) and its name, which stays the tab's accessible name (W-127). */
function DeviceLabel({ device }: { device: EditorDevice }) {
  const DeviceIcon = ICONS[device];
  return (
    <span className="emvb-device-label">
      <DeviceIcon aria-hidden="true" size={14} />
      {editorText(LABELS[device])}
    </span>
  );
}

/** Wide screen (W-959), desktop, laptop, tablet or mobile. Desktop edits `style`; the others edit overrides (W-096). */
export function DeviceBar({
  device,
  hidden,
  canHide,
  hideLabel,
  inherited = false,
  onDevice,
  onToggleHidden,
  zoom = "fit",
  scale = 1,
  onZoom,
}: {
  device: EditorDevice;
  /** Whether the selected element is hidden on `device`. */
  hidden: boolean;
  canHide: boolean;
  /** From the hide-on-device command, so the checkbox wording has one source. */
  hideLabel: string;
  /** W-959: Wide screen's hide still follows Desktop (no choice of its own yet). */
  inherited?: boolean;
  onDevice: (device: EditorDevice) => void;
  onToggleHidden: () => void;
  /** Fit or 100% (W-158), with the current on-screen scale for the readout. */
  zoom?: "fit" | "actual";
  scale?: number;
  onZoom?: (zoom: "fit" | "actual") => void;
}) {
  const ref = React.useRef<HTMLDivElement>(null);
  React.useEffect(() => {
    ref.current
      ?.querySelector('[role="tablist"]')
      ?.setAttribute("aria-label", editorText("Device"));
  });
  return (
    <div className="emvb-device-bar" data-emvb-device={device}>
      <div ref={ref}>
        <Tabs
          variant="segmented"
          size="sm"
          className="emvb-device-tabs"
          labels={tabScrollLabels()}
          tabs={EDITOR_DEVICES.map((item) => ({
            value: item,
            label: <DeviceLabel device={item} />,
          }))}
          value={device}
          onValueChange={(next) => {
            if ((EDITOR_DEVICES as readonly string[]).includes(next))
              onDevice(next as EditorDevice);
          }}
        />
      </div>
      <label className="emvb-device-hide">
        <input type="checkbox" checked={hidden} disabled={!canHide} onChange={onToggleHidden} />
        {editorText(hideLabel)}
        {inherited && (
          <span className="emvb-helper" data-emvb-hide-inherited="">
            {" "}
            {editorText("(follows Desktop)")}
          </span>
        )}
      </label>
      {onZoom && (
        <Button
          variant="ghost"
          size="sm"
          className="emvb-zoom"
          aria-pressed={zoom === "fit"}
          // W-1084: the name starts with the visible text (WCAG 2.5.3, Label in Name).
          aria-label={`${zoomText(zoom, scale)}, ${editorText("fit to canvas")}`}
          title={editorText(
            zoom === "fit" ? "Scaled to fit. Show at 100%" : "At 100%. Scale to fit",
          )}
          onClick={() => onZoom(zoom === "fit" ? "actual" : "fit")}
        >
          {zoomText(zoom, scale)}
        </Button>
      )}
    </div>
  );
}
