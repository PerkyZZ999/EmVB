import { Button, Select } from "@cloudflare/kumo";
import {
  FlipHorizontalIcon,
  FlipVerticalIcon,
  PlusIcon,
  ProhibitIcon,
} from "@phosphor-icons/react";
import * as React from "react";
import { editorText } from "../../editor-language.ts";
import type { DesignSystem, FlatStyleProps } from "../../../../core/index.ts";
import { BUTTON, FIELD } from "../../../ui.ts";
import { ColorControl } from "../ColorControl.tsx";
import { radioGroupKeys } from "./ChoiceGroup.tsx";
import { InheritedStart, shadowSummary } from "./EffectsControls.tsx";
import { NumberField, ResetButton, type NumberSpec } from "./NumberRow.tsx";
import { HintedSwitch } from "./HintedSwitch.tsx";

/** W-237: the Icon section's own controls (glyph rotation, flip, drop shadow, loop). */

type Flip = NonNullable<FlatStyleProps["iconFlip"]>;
type IconShadow = NonNullable<FlatStyleProps["iconShadow"]>;
type IconAnimation = NonNullable<FlatStyleProps["iconAnimation"]>;

const ICON_ROTATE: NumberSpec = {
  min: -360,
  max: 360,
  integer: true,
  example: "45",
  suffix: "°",
  placeholder: "0",
};
export const ICON_SCALE: NumberSpec = {
  min: 0.1,
  max: 4,
  example: "1.2",
  suffix: "×",
  placeholder: "1",
};
export const ICON_STROKE: NumberSpec = { min: 0.25, max: 6, example: "1.5", placeholder: "2" };

/** Rotation in degrees: a number field over a -360…360 slider. */
export function IconRotateRow({
  value,
  inherited,
  onChange,
}: {
  value: number | undefined;
  inherited?: number;
  onChange: (next: number | undefined) => void;
}) {
  const set = value !== undefined;
  return (
    <div
      className="emvb-style-row"
      data-emvb-style="iconRotate"
      data-set={set ? "true" : undefined}
      data-inherited={!set && inherited !== undefined ? "true" : undefined}
    >
      <div className="emvb-length-stack">
        <NumberField
          fieldKey="iconRotate"
          label={editorText("Rotate")}
          value={value}
          spec={ICON_ROTATE}
          inherited={inherited}
          onCommit={onChange}
        />
        <input
          className="emvb-gap-slider"
          type="range"
          min={-360}
          max={360}
          step={1}
          aria-label={editorText("Rotate slider")}
          value={value ?? inherited ?? 0}
          onChange={(event) => onChange(Number(event.target.value))}
        />
      </div>
      <ResetButton label={editorText("Rotate")} set={set} onReset={() => onChange(undefined)} />
    </div>
  );
}

const flipParts = (flip: Flip | undefined) => ({
  h: flip === "horizontal" || flip === "both",
  v: flip === "vertical" || flip === "both",
});

/** Two toggles stored as one value; both off saves `none` so a device can undo Desktop's flip. */
export function IconFlipRow({
  value,
  inherited,
  onChange,
}: {
  value: Flip | undefined;
  inherited?: Flip;
  onChange: (next: Flip | undefined) => void;
}) {
  const set = value !== undefined;
  const { h, v } = flipParts(value ?? inherited);
  const pick = (nextH: boolean, nextV: boolean) =>
    onChange(nextH && nextV ? "both" : nextH ? "horizontal" : nextV ? "vertical" : "none");
  return (
    <div
      className="emvb-style-row"
      data-emvb-style="iconFlip"
      data-set={set ? "true" : undefined}
      data-inherited={!set && inherited !== undefined ? "true" : undefined}
    >
      <div className="emvb-choice">
        <span className="emvb-choice-label">{editorText("Flip")}</span>
        <div className="emvb-choice-group" role="group" aria-label={editorText("Flip")}>
          <button
            type="button"
            aria-pressed={h}
            aria-label={editorText("Flip horizontal")}
            title={editorText("Flip horizontal")}
            data-emvb-flip="horizontal"
            onClick={() => pick(!h, v)}
          >
            <FlipHorizontalIcon size={16} aria-hidden="true" />
          </button>
          <button
            type="button"
            aria-pressed={v}
            aria-label={editorText("Flip vertical")}
            title={editorText("Flip vertical")}
            data-emvb-flip="vertical"
            onClick={() => pick(h, !v)}
          >
            <FlipVerticalIcon size={16} aria-hidden="true" />
          </button>
        </div>
      </div>
      <ResetButton label={editorText("Flip")} set={set} onReset={() => onChange(undefined)} />
    </div>
  );
}

/** Add drop shadow starts at 0 2 4, 25 % black: soft, and it follows the glyph's outline. */
const NEW_ICON_SHADOW: IconShadow = { x: 0, y: 2, blur: 4, color: "#00000040" };
const SHADOW_OFFSET: NumberSpec = { min: -100, max: 100, example: "2" };
const ICON_SHADOW_FIELDS: ReadonlyArray<[key: "x" | "y" | "blur", label: string, NumberSpec]> = [
  ["x", "Horizontal", SHADOW_OFFSET],
  ["y", "Vertical", SHADOW_OFFSET],
  ["blur", "Blur", { min: 0, max: 100, example: "4" }],
];

export function IconShadowControl({
  value,
  inherited,
  design,
  onChange,
  onDesignChange,
}: {
  value: IconShadow | undefined;
  /** W-969: the drop shadow this device or state inherits, shown and used by Edit here. */
  inherited?: IconShadow | undefined;
  design: DesignSystem;
  onChange: (next: IconShadow | undefined) => void;
  onDesignChange: (design: DesignSystem) => Promise<void>;
}) {
  const patch = (part: Partial<IconShadow>) => {
    if (!value) return;
    const next: Record<string, unknown> = { ...value, ...part };
    for (const key of Object.keys(next)) if (next[key] === undefined) delete next[key];
    onChange(next as IconShadow);
  };
  return (
    <div
      className="emvb-style-row"
      data-emvb-style="iconShadow"
      data-set={value ? "true" : undefined}
      data-inherited={!value && inherited ? "true" : undefined}
    >
      <div className="emvb-field-group emvb-shadow">
        <span className="emvb-var-field-label">{editorText("Drop shadow")}</span>
        {value ? (
          <>
            <ColorControl
              label={editorText("Drop shadow color")}
              value={value.color}
              design={design}
              onChange={(color) => patch({ color })}
              onDesignChange={onDesignChange}
            />
            <div className="emvb-shadow-grid">
              {ICON_SHADOW_FIELDS.map(([key, label, spec]) => (
                <NumberField
                  key={key}
                  fieldKey={`iconShadow.${key}`}
                  label={editorText(label)}
                  value={value[key]}
                  spec={spec}
                  onCommit={(n) => patch({ [key]: n ?? 0 })}
                />
              ))}
            </div>
          </>
        ) : inherited ? (
          <InheritedStart
            summary={shadowSummary(inherited)}
            label={editorText("drop shadow")}
            onEdit={() => onChange({ ...inherited })}
          />
        ) : (
          <Button
            type="button"
            variant="secondary"
            className={`${BUTTON} emvb-add-shadow`}
            icon={<PlusIcon aria-hidden="true" />}
            onClick={() => onChange(NEW_ICON_SHADOW)}
          >
            {editorText("Add drop shadow")}
          </Button>
        )}
      </div>
      <ResetButton
        label={editorText("Drop shadow")}
        set={value !== undefined}
        onReset={() => onChange(undefined)}
      />
    </div>
  );
}

const DURATION: NumberSpec = {
  min: 200,
  max: 10_000,
  integer: true,
  example: "2000",
  suffix: "ms",
};
type Looping = Extract<IconAnimation, { duration: number }>;
const DEFAULT_DURATION: Record<Looping["type"], number> = { spin: 2000, pulse: 1000 };

const looping = (a: IconAnimation | undefined): Looping | undefined =>
  a && a.type !== "none" ? a : undefined;

/** A spin or pulse (Normal only) that stops after about 5 s; reduced motion sees it still. */
const ANIMATION_LABELS: Record<string, string> = { none: "None", spin: "Spin", pulse: "Pulse" };

/**
 * W-248: on Tablet or Mobile, `inherited` is the animation from a wider device. With nothing set
 * here the select shows it, and None stores `{ type: "none" }` so the device can stop it.
 */
export function IconAnimationControl({
  value,
  inherited,
  onChange,
}: {
  value: IconAnimation | undefined;
  inherited?: IconAnimation;
  onChange: (next: IconAnimation | undefined) => void;
}) {
  const own = looping(value);
  const from = looping(inherited);
  const shown = value?.type ?? inherited?.type ?? "none";
  const [type, setType] = React.useState<string>(shown);
  React.useEffect(() => setType(shown), [shown]);
  return (
    <div
      className="emvb-style-row"
      data-emvb-style="iconAnimation"
      data-set={value ? "true" : undefined}
      data-inherited={!value && from ? "true" : undefined}
    >
      <div className="emvb-field-group">
        <Select
          label={editorText("Animation")}
          className={FIELD}
          value={type}
          renderValue={(v: unknown) => editorText(ANIMATION_LABELS[String(v)] ?? "None")}
          onValueChange={(next) => {
            const picked = String(next);
            setType(picked);
            if (picked === "spin" || picked === "pulse") {
              const duration = own?.duration ?? from?.duration ?? DEFAULT_DURATION[picked];
              const loop = own?.loop ?? from?.loop;
              onChange(loop ? { type: picked, duration, loop } : { type: picked, duration });
            } else onChange(from ? { type: "none" } : undefined);
          }}
        >
          <Select.Option value="none">{editorText("None")}</Select.Option>
          <Select.Option value="spin">{editorText("Spin")}</Select.Option>
          <Select.Option value="pulse">{editorText("Pulse")}</Select.Option>
        </Select>
        {own && (
          <NumberField
            fieldKey="iconAnimation.duration"
            label={editorText("Duration")}
            value={own.duration}
            spec={DURATION}
            onCommit={(n) => onChange({ ...own, duration: n ?? DEFAULT_DURATION[own.type] })}
          />
        )}
        {own && (
          <HintedSwitch
            label={editorText("Loop forever")}
            checked={own.loop === true}
            onCheckedChange={(loop) => {
              const { loop: _old, ...rest } = own;
              onChange(loop ? { ...rest, loop: true } : rest);
            }}
            data={{ "data-emvb-icon-loop": "" }}
            hint={editorText(
              own.loop
                ? "Keeps going, for a loading spinner. Off for visitors who prefer reduced motion."
                : "Stops on its own after about 5 seconds. Off for visitors who prefer reduced motion.",
            )}
          />
        )}
        {!value && from && (
          <p className="emvb-helper">
            {editorText(
              from.loop
                ? "Inherited from a wider device ({animation}, {duration} ms, loops forever). Pick None to stop it on this one."
                : "Inherited from a wider device ({animation}, {duration} ms). Pick None to stop it on this one.",
              {
                animation: editorText(ANIMATION_LABELS[from.type] ?? from.type),
                duration: from.duration,
              },
            )}
          </p>
        )}
        {value?.type === "none" && from && (
          <p className="emvb-helper">
            {editorText("Stopped on this device. Reset to inherit it again.")}
          </p>
        )}
      </div>
      <ResetButton
        label={editorText("Animation")}
        set={value !== undefined}
        onReset={() => onChange(undefined)}
      />
    </div>
  );
}

/** W-238: Force single colour, a content prop shown under Colour for multi-colour SVGs. */
export function IconSingleColorRow({
  checked,
  onChange,
}: {
  checked: boolean;
  onChange: (next: boolean) => void;
}) {
  return (
    <HintedSwitch
      label={editorText("Force single color")}
      checked={checked}
      onCheckedChange={onChange}
      data={{ "data-emvb-icon-single-color": "" }}
      hint={editorText(
        checked
          ? "Every part of this SVG uses the icon color, so details drawn over filled shapes can disappear."
          : "This SVG keeps its own colors. Turn on to paint it in the icon color.",
      )}
    />
  );
}

type IconShape = "none" | "circle" | "rounded" | "square";

const SHAPE_PADDING = { value: 12, unit: "px" } as const;
/** A light neutral, so the default icon colour (the text colour) reads on it. */
const SHAPE_BACKGROUND = "#f1f5f9";
const SHAPE_RADIUS: Record<Exclude<IconShape, "none">, FlatStyleProps["borderRadius"]> = {
  circle: { value: 50, unit: "%" },
  rounded: { value: 12, unit: "px" },
  square: { value: 0, unit: "px" },
};
const PADDINGS = ["paddingTop", "paddingRight", "paddingBottom", "paddingLeft"] as const;
const CORNERS = [
  "borderTopLeftRadius",
  "borderTopRightRadius",
  "borderBottomRightRadius",
  "borderBottomLeftRadius",
] as const;

/** The shape the styles in effect make: a background or border, and the corner radius. */
function iconShapeOf(style: FlatStyleProps | undefined): IconShape {
  if (!style || (style.backgroundColor === undefined && style.borderWidth === undefined))
    return "none";
  const radius = style.borderRadius;
  if (radius && typeof radius === "object" && "value" in radius) {
    if (radius.unit === "%" && radius.value >= 50) return "circle";
    if (radius.value === 0) return "square";
    return "rounded";
  }
  return radius === undefined ? "square" : "rounded";
}

/**
 * The patch a shape choice makes (Elementor's Shape: None, Circle, Rounded, Square). A shape
 * keeps a background or border already set, and adds 12 px padding only where none is set.
 * None clears the background, radius and padding it would have added.
 */
function iconShapePatch(
  shape: IconShape,
  style: FlatStyleProps | undefined,
): Partial<FlatStyleProps> {
  const patch: Partial<FlatStyleProps> = {};
  for (const corner of CORNERS) if (style?.[corner] !== undefined) patch[corner] = undefined;
  if (shape === "none") {
    patch.backgroundColor = undefined;
    patch.borderRadius = undefined;
    for (const side of PADDINGS) patch[side] = undefined;
    return patch;
  }
  if (style?.backgroundColor === undefined && style?.borderWidth === undefined)
    patch.backgroundColor = SHAPE_BACKGROUND;
  patch.borderRadius = SHAPE_RADIUS[shape];
  if (PADDINGS.every((side) => style?.[side] === undefined))
    for (const side of PADDINGS) patch[side] = SHAPE_PADDING;
  return patch;
}

const SHAPES: { value: IconShape; label: string }[] = [
  { value: "none", label: "None" },
  { value: "circle", label: "Circle" },
  { value: "rounded", label: "Rounded square" },
  { value: "square", label: "Square" },
];

/** Background shape presets; colour, padding and border stay editable in their sections. */
export function IconShapeRow({
  style,
  inherited,
  onPatch,
}: {
  style: FlatStyleProps | undefined;
  inherited?: FlatStyleProps;
  onPatch: (patch: Partial<FlatStyleProps>) => void;
}) {
  const effective = { ...inherited, ...style };
  const current = iconShapeOf(effective);
  const keys = radioGroupKeys(
    SHAPES.map((shape) => shape.value),
    current,
    (value) => onPatch(iconShapePatch(value as IconShape, effective)),
  );
  return (
    <div className="emvb-style-row" data-emvb-icon-shape={current}>
      <div className="emvb-choice">
        <span className="emvb-choice-label" id="emvb-icon-shape-label">
          {editorText("Shape")}
        </span>
        <div
          className="emvb-choice-group"
          role="radiogroup"
          aria-labelledby="emvb-icon-shape-label"
          onKeyDown={keys.onKeyDown}
        >
          {SHAPES.map((shape) => (
            <button
              key={shape.value}
              type="button"
              role="radio"
              aria-checked={current === shape.value}
              aria-label={editorText(shape.label)}
              title={editorText(shape.label)}
              data-emvb-choice={shape.value}
              tabIndex={keys.tabIndexOf(shape.value)}
              onClick={() => onPatch(iconShapePatch(shape.value, effective))}
            >
              {shape.value === "none" ? (
                <ProhibitIcon size={16} aria-hidden="true" />
              ) : (
                <span className="emvb-shape-swatch" data-shape={shape.value} aria-hidden="true" />
              )}
            </button>
          ))}
        </div>
        <p className="emvb-helper">
          {editorText("Color, padding and border: Background, Spacing and Border below.")}
        </p>
      </div>
    </div>
  );
}
