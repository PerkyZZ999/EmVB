import { Input, Select } from "@cloudflare/kumo";
import { editorText } from "../../editor-language.ts";
import * as React from "react";
import type { DesignSystem, FlatStyleProps } from "../../../../core/index.ts";
import type { Fetcher } from "../../../api.ts";
import { FIELD } from "../../../ui.ts";
import { ColorControl } from "../ColorControl.tsx";
import { ResetButton } from "./NumberRow.tsx";
import { BackgroundImageControl, GradientControl, OverlayControl } from "./BackgroundControls.tsx";
import {
  activeFill,
  CLEARED_FILL,
  fillIsMixed,
  fillModes,
  switchFillRemembered,
  type FillMemory,
  type FillMode,
} from "./background-mode.ts";

export const FillMemoryContext = React.createContext<Map<string, FillMemory> | null>(null);

const LABELS: Record<FillMode, string> = {
  color: "Color",
  gradient: "Gradient",
  image: "Image",
  video: "Video",
};

/**
 * One background type at a time (W-160). Switching type clears the other fills.
 * An image or a video can still carry an overlay. Switching back to a type restores what it last
 * held during this editing session (W-1124).
 */
export function BackgroundFill({
  style,
  elementType = "container",
  design,
  fetcher,
  sizeOptions,
  positionOptions,
  repeatOptions,
  onPatch,
  onDesignChange,
  memoryScope = "",
}: {
  style: FlatStyleProps | undefined;
  elementType?: string;
  design: DesignSystem;
  fetcher?: Fetcher;
  sizeOptions: { value: string; label: string }[];
  positionOptions: { value: string; label: string }[];
  repeatOptions: { value: string; label: string }[];
  onPatch: (patch: Partial<FlatStyleProps>) => void;
  onDesignChange: (design: DesignSystem) => Promise<void>;
  /** Keeps remembered fills apart per class, device and state on one element (W-184). */
  memoryScope?: string;
}) {
  const derived = activeFill(style);
  const [mode, setMode] = React.useState<FillMode>(derived);
  const signature = `${style?.backgroundVideo ?? ""}|${style?.backgroundImage ?? ""}|${style?.gradient ? "g" : ""}|${style?.backgroundColor ? "c" : ""}`;
  const seen = React.useRef(signature);
  React.useEffect(() => {
    if (seen.current === signature) return;
    seen.current = signature;
    setMode(activeFill(style));
  }, [signature, style]);

  const modes = fillModes(elementType, style);
  const shown = modes.includes(mode) ? mode : derived;
  const localMemory = React.useRef(new Map<string, FillMemory>());
  const sessionMemory = React.useContext(FillMemoryContext);
  const memory = memoryScope && sessionMemory ? sessionMemory : localMemory.current;
  const choose = (next: FillMode) => {
    setMode(next);
    let slot = memory.get(memoryScope);
    if (!slot) {
      slot = {};
      memory.set(memoryScope, slot);
    }
    onPatch(switchFillRemembered(style, shown, next, slot));
  };

  return (
    <div
      className="emvb-style-row"
      data-emvb-style="backgroundColor"
      data-set={
        style?.backgroundColor ||
        style?.gradient ||
        style?.backgroundImage ||
        style?.backgroundVideo
          ? "true"
          : undefined
      }
    >
      <div className="emvb-field-group emvb-background-fill">
        {/* UX-033: the section is already "Background"; these rows name their own part. */}
        <span className="emvb-var-field-label">{editorText("Fill")}</span>
        <div
          className="emvb-fill-types"
          role="radiogroup"
          aria-label={editorText("Background type")}
        >
          {modes.map((option) => (
            <button
              key={option}
              type="button"
              role="radio"
              aria-checked={shown === option}
              data-emvb-bg-type={option}
              onClick={() => choose(option)}
            >
              {editorText(LABELS[option])}
            </button>
          ))}
        </div>
        {fillIsMixed(style) && (
          <p className="emvb-helper">
            {editorText("This element has more than one fill. Choosing a type removes the others.")}
          </p>
        )}
        {shown === "color" && (
          <ColorControl
            label={editorText("Background color")}
            value={style?.backgroundColor}
            design={design}
            onChange={(backgroundColor) => onPatch({ backgroundColor })}
            onDesignChange={onDesignChange}
          />
        )}
        {shown === "gradient" && style?.gradient && (
          <GradientControl
            value={style.gradient}
            design={design}
            onChange={(gradient) => onPatch({ gradient })}
            onDesignChange={onDesignChange}
          />
        )}
        {shown === "image" && (
          <>
            <BackgroundImageControl
              value={style?.backgroundImage}
              fetcher={fetcher}
              onChange={(backgroundImage) => onPatch({ backgroundImage })}
              reset={null}
            />
            <OptionSelect
              label={editorText("Image size")}
              value={style?.backgroundSize}
              options={sizeOptions}
              onChange={(backgroundSize) =>
                onPatch({ backgroundSize: backgroundSize as FlatStyleProps["backgroundSize"] })
              }
            />
            <OptionSelect
              label={editorText("Image position")}
              value={style?.backgroundPosition}
              options={positionOptions}
              onChange={(backgroundPosition) =>
                onPatch({
                  backgroundPosition: backgroundPosition as FlatStyleProps["backgroundPosition"],
                })
              }
            />
            <OptionSelect
              label={editorText("Repeat")}
              value={style?.backgroundRepeat}
              options={repeatOptions}
              onChange={(backgroundRepeat) =>
                onPatch({
                  backgroundRepeat: backgroundRepeat as FlatStyleProps["backgroundRepeat"],
                })
              }
            />
          </>
        )}
        {shown === "video" && (
          <Input
            label={editorText("Background video")}
            className={FIELD}
            value={style?.backgroundVideo ?? ""}
            placeholder={editorText("https:// or /path")}
            onChange={(event) => {
              const next = event.target.value.trim();
              onPatch({ backgroundVideo: next === "" ? undefined : next });
            }}
          />
        )}
        {(shown === "image" || shown === "video") && (
          <OverlayControl
            value={style?.overlay}
            design={design}
            onChange={(overlay) => onPatch({ overlay })}
            onDesignChange={onDesignChange}
            reset={null}
          />
        )}
      </div>
      <ResetButton
        label={editorText("Background")}
        set={Object.keys(CLEARED_FILL).some(
          (key) => style?.[key as keyof FlatStyleProps] !== undefined,
        )}
        onReset={() => {
          memory.delete(memoryScope);
          onPatch(CLEARED_FILL);
        }}
      />
    </div>
  );
}

function OptionSelect({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: string | undefined;
  options: { value: string; label: string }[];
  onChange: (next: string) => void;
}) {
  const current = value ?? options[0]?.value ?? "";
  return (
    <Select
      label={label}
      className={FIELD}
      value={current}
      onValueChange={(next) => {
        if (typeof next === "string") onChange(next);
      }}
      renderValue={(v: unknown) =>
        editorText(options.find((o) => o.value === String(v))?.label ?? String(v))
      }
    >
      {options.map((option) => (
        <Select.Option key={option.value} value={option.value}>
          {editorText(option.label)}
        </Select.Option>
      ))}
    </Select>
  );
}
