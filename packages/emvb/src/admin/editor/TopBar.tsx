import { editorMessage, editorText } from "./editor-language.ts";
import { Button, DropdownMenu, Loader } from "@cloudflare/kumo";
import * as React from "react";
import {
  ArrowSquareOutIcon,
  CalendarBlankIcon,
  CaretDownIcon,
  CheckIcon,
  EyeIcon,
  DesktopIcon,
  DeviceMobileIcon,
  DeviceTabletIcon,
  FloppyDiskIcon,
  KeyboardIcon,
  LaptopIcon,
  MonitorIcon,
  PaintBrushIcon,
  SignOutIcon,
  UploadSimpleIcon,
  WarningCircleIcon,
} from "@phosphor-icons/react";
import { BUTTON, SOLID_PRIMARY } from "../ui.ts";
import { statusLabel } from "../entry-status.ts";
import { scheduleLabel } from "./ScheduleDialog.tsx";
import type { SaveStatus } from "./useSave.ts";
import { WIDE_MIN_PX, type EditorDevice } from "../../core/index.ts";
import { useMediaQuery } from "./useMediaQuery.ts";

/** Preview sizes (W-158): the canvas device widths, in a window of that size. */
const PREVIEW_SIZES = [
  { device: "wide", label: "Wide screen (2560 px)", icon: MonitorIcon },
  { device: "desktop", label: "Desktop", icon: DesktopIcon },
  { device: "laptop", label: "Laptop (1200 px)", icon: LaptopIcon },
  { device: "tablet", label: "Tablet (768 px)", icon: DeviceTabletIcon },
  { device: "mobile", label: "Mobile (390 px)", icon: DeviceMobileIcon },
] as const;

export type TopBarPage = {
  title: string;
  status: string;
  /** W-1027: when EmDash publishes the saved draft by itself. */
  scheduledAt?: string | null;
};

const wideScreenFits = () =>
  typeof window !== "undefined" && (window.screen?.availWidth ?? 0) >= WIDE_MIN_PX;

function SaveStatusText({
  status,
  dirty,
  busy,
  onRetry,
}: {
  status: SaveStatus;
  dirty: boolean;
  busy: "save" | "publish" | null;
  onRetry: () => void;
}) {
  let content: React.ReactNode = null;
  if (busy === "publish") content = editorText("Publishing…");
  else if (busy === "save" || status.kind === "saving") content = editorText("Saving…");
  else if (status.kind === "error") {
    content = (
      <>
        <WarningCircleIcon size={16} aria-hidden="true" className="emvb-danger-icon" />
        {editorMessage(status.message)}
        {status.retry && (
          <button type="button" className="emvb-link-button" onClick={onRetry}>
            {editorText("Retry")}
          </button>
        )}
      </>
    );
  } else if (dirty) content = editorText("Unsaved changes");
  else if (status.kind === "saved") content = editorText("Saved");
  return (
    <div className="emvb-save-status" role="status" aria-live="polite" data-emvb-save={status.kind}>
      {content}
    </div>
  );
}

/** Top bar (IA): Exit, page, status | save status | shortcuts, Preview, Save draft, Publish. */
export function TopBar({
  page,
  dirty,
  status,
  busy,
  onExit,
  onShortcuts,
  onSiteStyles,
  onPreview,
  onSave,
  onPublish,
  stylesUnpublished = false,
  canRevert = false,
  onRevert,
  onSchedule,
  tools,
  onApply,
}: {
  page: TopBarPage | null;
  dirty: boolean;
  status: SaveStatus;
  busy: "save" | "publish" | null;
  onExit: () => void;
  onShortcuts: () => void;
  onSiteStyles?: () => void;
  /** Opens the preview; with no device, at the device shown on the canvas (W-158). */
  onPreview: (device?: EditorDevice) => void;
  onSave: () => void;
  onPublish: () => void;
  /** Site styles have unpublished changes (W-153): the Publish button carries a dot. */
  stylesUnpublished?: boolean;
  /** Something differs from the published version (W-193). */
  canRevert?: boolean;
  /** Shown once the entry has a published version; asks before discarding. */
  onRevert?: () => void;
  /** W-1027: opens Schedule publishing. */
  onSchedule?: () => void;
  /** Extra tools beside Site styles: the page weight and accessibility meters, … (W-310). */
  tools?: React.ReactNode;
  /** Field mode (W-900): one Apply button replaces Preview, Revert, Save draft and Publish. */
  onApply?: () => void;
}) {
  const reducedMotion = useMediaQuery("(prefers-reduced-motion: reduce)");
  // W-769: a disabled button drops focus to the page body, so the button that was focused when
  // the work began gets it back once it is done. W-816: Save draft and Publish no longer disable
  // while busy (aria-disabled, repeat presses ignored), so focus stays on them throughout.
  const refocus = React.useRef<HTMLElement | null>(null);
  const remember = (event: React.MouseEvent<HTMLElement>) => {
    refocus.current = document.activeElement === event.currentTarget ? event.currentTarget : null;
  };
  React.useEffect(() => {
    const button = refocus.current;
    if (busy !== null || !button) return;
    refocus.current = null;
    const active = document.activeElement;
    if (button.isConnected && (!active || active === document.body)) button.focus();
  }, [busy]);
  return (
    <header className="emvb-topbar">
      <div className="emvb-topbar-start">
        <Button
          variant="ghost"
          className={BUTTON}
          icon={<SignOutIcon aria-hidden="true" />}
          onClick={onExit}
        >
          {editorText("Exit")}
        </Button>
        {page && (
          <>
            {/* UX-031: a long title ellipsizes; the tooltip keeps the whole name (DESIGN.md). */}
            <span className="emvb-topbar-title" title={page.title || editorText("Untitled page")}>
              {page.title || editorText("Untitled page")}
            </span>
            <span className="emvb-status" data-status={page.status}>
              <span className="emvb-status-dot" aria-hidden="true" />
              {editorText(statusLabel(page.status))}
            </span>
            {page.scheduledAt && (
              <span className="emvb-status" data-emvb-scheduled="">
                <CalendarBlankIcon size={12} aria-hidden="true" />
                {editorText("Publishes")} {scheduleLabel(page.scheduledAt)}
              </span>
            )}
          </>
        )}
      </div>
      {page ? (
        <SaveStatusText status={status} dirty={dirty} busy={busy} onRetry={onSave} />
      ) : (
        <div />
      )}
      <div
        className="emvb-topbar-end"
        style={{
          display: "flex",
          flexDirection: "row",
          flexWrap: "nowrap",
          alignItems: "center",
          gap: 6,
        }}
      >
        <div
          className="emvb-topbar-tools"
          style={{
            display: "flex",
            flexDirection: "row",
            flexWrap: "nowrap",
            alignItems: "center",
            gap: 2,
          }}
        >
          <Button
            variant="ghost"
            shape="square"
            className="emvb-icon-btn"
            aria-label={editorText("Keyboard shortcuts")}
            title={editorText("Keyboard shortcuts")}
            icon={<KeyboardIcon aria-hidden="true" />}
            onClick={onShortcuts}
          />
          {page && onSiteStyles && (
            <Button
              variant="ghost"
              shape="square"
              className="emvb-icon-btn"
              aria-label={editorText("Site styles")}
              title={editorText("Site styles")}
              data-emvb-site-styles-trigger=""
              icon={<PaintBrushIcon aria-hidden="true" />}
              onClick={onSiteStyles}
            />
          )}
          {page && tools}
        </div>
        {page && onApply && (
          // W-911: field mode previews in place; there is no saved draft for a new tab.
          <Button
            variant="secondary"
            className={`${BUTTON} emvb-field-preview-button`}
            icon={<EyeIcon aria-hidden="true" />}
            onClick={() => onPreview()}
          >
            {editorText("Preview")}
          </Button>
        )}
        {page && onApply && (
          <Button
            variant="primary"
            className={`${BUTTON} emvb-apply-button`}
            style={SOLID_PRIMARY}
            icon={<CheckIcon size={14} aria-hidden="true" />}
            aria-disabled={busy !== null}
            onClick={() => {
              if (busy !== null) return;
              onApply();
            }}
          >
            {editorText("Apply")}
          </Button>
        )}
        {page && !onApply && (
          <div
            className="emvb-topbar-actions"
            style={{
              display: "flex",
              flexDirection: "row",
              flexWrap: "nowrap",
              alignItems: "center",
              gap: 8,
            }}
          >
            <div className="emvb-preview-split">
              <Button
                variant="secondary"
                className={BUTTON}
                icon={<ArrowSquareOutIcon aria-hidden="true" />}
                onClick={() => onPreview()}
              >
                {editorText("Preview")}
                {/* UX-082: the icon shows a new tab opens; screen readers hear it. */}
                <span className="emvb-sr-only"> {editorText("(opens in a new tab)")}</span>
              </Button>
              <DropdownMenu>
                <DropdownMenu.Trigger>
                  <Button
                    variant="secondary"
                    shape="square"
                    className={`${BUTTON} emvb-preview-sizes`}
                    aria-label={editorText("Preview size")}
                    title={editorText("Preview size")}
                    icon={<CaretDownIcon aria-hidden="true" />}
                  />
                </DropdownMenu.Trigger>
                <DropdownMenu.Content data-emvb-preview-sizes="">
                  {PREVIEW_SIZES.map(({ device, label, icon }) => {
                    // W-959: a window can't be wider than the screen, so Wide screen's media
                    // queries only apply on a screen at least 2400 px wide.
                    const tooNarrow = device === "wide" && !wideScreenFits();
                    return (
                      <DropdownMenu.Item
                        key={device}
                        icon={icon}
                        disabled={tooNarrow}
                        title={
                          tooNarrow
                            ? editorText(
                                "Needs a screen at least {n} px wide; the canvas shows Wide screen at any size",
                                { n: WIDE_MIN_PX },
                              )
                            : undefined
                        }
                        onClick={() => onPreview(device)}
                      >
                        {editorText(label)}
                      </DropdownMenu.Item>
                    );
                  })}
                </DropdownMenu.Content>
              </DropdownMenu>
            </div>
            {onRevert && (page.status === "published" || page.status === "changed") && (
              <Button
                variant="ghost"
                className={`${BUTTON} emvb-revert-button`}
                // W-828: a save or publish no longer disables Revert (focus fell to the page
                // body on Ctrl+S); it stays focusable and ignores presses while busy.
                disabled={!canRevert}
                aria-disabled={busy !== null}
                title={editorText(
                  canRevert ? "Revert to published" : "No changes since the last publish",
                )}
                aria-label={editorText("Revert to published")}
                onClick={() => {
                  if (busy !== null) return;
                  onRevert();
                }}
              >
                {editorText("Revert")}
              </Button>
            )}
            <Button
              variant="secondary"
              className={`${BUTTON} emvb-save-button`}
              icon={
                busy === "save" && !reducedMotion ? (
                  <Loader size={14} />
                ) : (
                  <FloppyDiskIcon size={14} aria-hidden="true" />
                )
              }
              aria-disabled={busy !== null}
              aria-busy={busy === "save"}
              aria-label={editorText(dirty ? "Save draft (unsaved changes)" : "Save draft")}
              onClick={(event) => {
                if (busy !== null) return;
                remember(event);
                onSave();
              }}
            >
              {editorText("Save draft")}
              {dirty && <span className="emvb-unsaved-dot" aria-hidden="true" />}
            </Button>
            {onSchedule && (
              <Button
                variant="secondary"
                shape="square"
                className="emvb-icon-btn"
                // Named without "Publish", so the Publish button keeps a name of its own.
                aria-label={editorText(page?.scheduledAt ? "Change schedule" : "Schedule")}
                title={editorText(
                  page?.scheduledAt ? "Change scheduled publishing" : "Schedule publishing",
                )}
                aria-disabled={busy !== null}
                onClick={() => {
                  if (busy === null) onSchedule();
                }}
              >
                <CalendarBlankIcon size={16} aria-hidden="true" />
              </Button>
            )}
            <Button
              variant="primary"
              className={`${BUTTON} emvb-publish-button`}
              style={SOLID_PRIMARY}
              icon={
                busy === "publish" && !reducedMotion ? (
                  <Loader size={14} />
                ) : (
                  <UploadSimpleIcon size={14} aria-hidden="true" />
                )
              }
              aria-disabled={busy !== null}
              aria-busy={busy === "publish"}
              aria-label={
                stylesUnpublished ? editorText("Publish (site styles unpublished)") : undefined
              }
              title={
                stylesUnpublished
                  ? editorText(
                      "Site styles have unpublished changes. After publishing the page, you can publish them too.",
                    )
                  : undefined
              }
              data-emvb-styles-pending={stylesUnpublished ? "true" : undefined}
              onClick={(event) => {
                if (busy !== null) return;
                remember(event);
                onPublish();
              }}
            >
              {editorText("Publish")}
            </Button>
          </div>
        )}
      </div>
    </header>
  );
}
