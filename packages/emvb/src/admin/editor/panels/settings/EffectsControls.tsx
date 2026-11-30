import * as React from "react";
import { editorText } from "../../editor-language.ts";
import { Button, Select } from "@cloudflare/kumo";
import { PencilSimpleIcon, PlusIcon } from "@phosphor-icons/react";
import type { DesignSystem, FlatStyleProps } from "../../../../core/index.ts";
import { BUTTON, FIELD } from "../../../ui.ts";
import { ColorControl } from "../ColorControl.tsx";
import { NumberField, NumberRow, type NumberSpec } from "./NumberRow.tsx";

type Shadow = NonNullable<FlatStyleProps["boxShadow"]>;
type Filter = NonNullable<FlatStyleProps["filter"]>;
type Transition = NonNullable<FlatStyleProps["transition"]>;
type Entrance = NonNullable<FlatStyleProps["entrance"]>;

/** DESIGN.md: Add shadow starts at 0 4 12 0, 18 % black. */
/**
 * W-969: a composite style (shadow, entrance, transition, drop shadow) that is unset here but
 * inherited (from a wider device, the Normal state, a class or the Site styles default) says what
 * it inherits, and Edit here starts from that value instead of the default.
 */
export function InheritedStart({
  summary,
  label,
  onEdit,
}: {
  summary: string;
  label: string;
  onEdit: () => void;
}) {
  return (
    <>
      <p className="emvb-helper" data-emvb-inherited-note="">
        {editorText("Inherited: {summary}.", { summary })}
      </p>
      <Button
        type="button"
        variant="secondary"
        className={`${BUTTON} emvb-add-shadow`}
        icon={<PencilSimpleIcon aria-hidden="true" />}
        onClick={onEdit}
        aria-label={editorText(`Edit ${label} here`)}
      >
        {editorText("Edit here")}
      </Button>
    </>
  );
}

const hexOf = (color: unknown) =>
  typeof color === "string"
    ? color
    : color && typeof color === "object" && "var" in color
      ? `variable ${String((color as { var: unknown }).var)}`
      : "";

export const shadowSummary = (s: {
  x: number;
  y: number;
  blur: number;
  spread?: number;
  color?: unknown;
}) =>
  [`${s.x} ${s.y} ${s.blur}${s.spread !== undefined ? ` ${s.spread}` : ""} px`, hexOf(s.color)]
    .filter(Boolean)
    .join(", ");

const NEW_SHADOW: Shadow = { x: 0, y: 4, blur: 12, spread: 0, color: "#0000002e" };

const OFFSET: NumberSpec = { min: -1000, max: 1000, example: "4" };
const SHADOW_FIELDS: ReadonlyArray<
  [key: "x" | "y" | "blur" | "spread", label: string, NumberSpec]
> = [
  ["x", "Horizontal", OFFSET],
  ["y", "Vertical", OFFSET],
  ["blur", "Blur", { min: 0, max: 1000, example: "12" }],
  ["spread", "Spread", OFFSET],
];

/** One box shadow: Add shadow when unset; X, Y, blur, spread, colour and inset when set. */
export function ShadowControl({
  value,
  inherited,
  design,
  onChange,
  onDesignChange,
  reset,
}: {
  value: Shadow | undefined;
  inherited?: Shadow | undefined;
  design: DesignSystem;
  onChange: (next: Shadow | undefined) => void;
  onDesignChange: (design: DesignSystem) => Promise<void>;
  reset: React.ReactNode;
}) {
  const patch = (part: Partial<Shadow>) => {
    if (!value) return;
    const next: Record<string, unknown> = { ...value, ...part };
    for (const key of Object.keys(next)) if (next[key] === undefined) delete next[key];
    onChange(next as Shadow);
  };
  return (
    <div
      className="emvb-style-row"
      data-emvb-style="boxShadow"
      data-set={value ? "true" : undefined}
      data-inherited={!value && inherited ? "true" : undefined}
    >
      <div className="emvb-field-group emvb-shadow">
        <span className="emvb-var-field-label">{editorText("Box shadow")}</span>
        {value ? (
          <>
            <ColorControl
              label={editorText("Shadow color")}
              value={value.color}
              design={design}
              onChange={(color) => patch({ color })}
              onDesignChange={onDesignChange}
            />
            <Select
              label={editorText("Position")}
              className={FIELD}
              value={value.inset === true ? "inset" : "outset"}
              // W-306: Kumo's Select shows the raw value ("inset") without a renderValue.
              renderValue={(v: unknown) => editorText(v === "inset" ? "Inset" : "Outset")}
              onValueChange={(next) => {
                const checked = next === "inset";
                patch({ inset: checked === true ? true : undefined });
              }}
            >
              <Select.Option value="outset">{editorText("Outset")}</Select.Option>
              <Select.Option value="inset">{editorText("Inset")}</Select.Option>
            </Select>
            <div className="emvb-shadow-grid">
              {SHADOW_FIELDS.map(([key, label, spec]) => (
                <NumberField
                  key={key}
                  fieldKey={`boxShadow.${key}`}
                  label={label}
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
            label="box shadow"
            onEdit={() => onChange({ ...inherited })}
          />
        ) : (
          <Button
            type="button"
            variant="secondary"
            className={`${BUTTON} emvb-add-shadow`}
            icon={<PlusIcon aria-hidden="true" />}
            onClick={() => onChange(NEW_SHADOW)}
          >
            {editorText("Add shadow")}
          </Button>
        )}
      </div>
      {reset}
    </div>
  );
}

const PERCENT_300: NumberSpec = {
  min: 0,
  max: 300,
  example: "100",
  suffix: "%",
  placeholder: "100",
};
const FILTER_ROWS: ReadonlyArray<[key: keyof Filter, label: string, NumberSpec]> = [
  ["blur", "Blur", { min: 0, max: 100, example: "4", suffix: "px", placeholder: "0" }],
  ["brightness", "Brightness", PERCENT_300],
  ["contrast", "Contrast", PERCENT_300],
  ["saturate", "Saturation", PERCENT_300],
  ["grayscale", "Grayscale", { min: 0, max: 100, example: "100", suffix: "%", placeholder: "0" }],
  ["hueRotate", "Hue rotation", { min: 0, max: 360, example: "90", suffix: "°", placeholder: "0" }],
];

type Transform = NonNullable<FlatStyleProps["transform"]>;

/** One full turn, in degrees. */
const TURN = 360;

const TRANSFORM_ROWS: ReadonlyArray<[key: keyof Transform, label: string, NumberSpec]> = [
  [
    "x",
    "Move X",
    { min: -2000, max: 2000, integer: true, example: "8", suffix: "px", placeholder: "0" },
  ],
  [
    "y",
    "Move Y",
    { min: -2000, max: 2000, integer: true, example: "-4", suffix: "px", placeholder: "0" },
  ],
  [
    "scale",
    "Scale",
    { min: 10, max: 400, integer: true, example: "105", suffix: "%", placeholder: "100" },
  ],
  [
    "rotate",
    "Rotate",
    { min: -360, max: TURN, integer: true, example: "15", suffix: "°", placeholder: "0" },
  ],
];

/**
 * W-953: move, scale and rotate, one number row each; clearing the last row unsets Transform.
 * In the Hover state it lifts or nudges the element (with a Transform transition to animate it).
 */
export function TransformControl({
  value,
  inherited,
  onChange,
}: {
  value: Transform | undefined;
  inherited?: Transform;
  onChange: (next: Transform | undefined) => void;
}) {
  const patch = (key: keyof Transform, n: number | undefined) => {
    const next: Record<string, number> = {};
    for (const [k, v] of Object.entries({ ...value, [key]: n })) {
      if (typeof v === "number") next[k] = v;
    }
    onChange(Object.keys(next).length > 0 ? (next as Transform) : undefined);
  };
  const [open, setOpen] = React.useState(value !== undefined || inherited !== undefined);
  const rows = React.useRef<HTMLDivElement>(null);
  return (
    <div
      className="emvb-filters"
      data-emvb-style="transform"
      data-set={value ? "true" : undefined}
      ref={rows}
    >
      <p className="emvb-sub-label">{editorText("Transform")}</p>
      {value || inherited || open ? (
        TRANSFORM_ROWS.map(([key, label, spec]) => (
          <NumberRow
            key={key}
            rowKey={`transform.${key}`}
            label={label}
            value={value?.[key]}
            spec={spec}
            inherited={inherited?.[key]}
            onCommit={(n) => patch(key, n)}
          />
        ))
      ) : (
        <Button
          type="button"
          variant="secondary"
          className={`${BUTTON} emvb-add-transform`}
          icon={<PlusIcon aria-hidden="true" />}
          onClick={() => {
            setOpen(true);
            requestAnimationFrame(() => rows.current?.querySelector<HTMLElement>("input")?.focus());
          }}
        >
          {editorText("Add transform")}
        </Button>
      )}
    </div>
  );
}

/** The filter functions, one number row each; clearing the last one unsets Filters. */
export function FiltersControl({
  value,
  inherited,
  onChange,
  styleKey = "filter",
  label: heading = "Filters",
}: {
  value: Filter | undefined;
  inherited?: Filter;
  onChange: (next: Filter | undefined) => void;
  /** W-957: the same rows edit `backdropFilter` (what's behind the element). */
  styleKey?: "filter" | "backdropFilter";
  label?: string;
}) {
  const patch = (key: keyof Filter, n: number | undefined) => {
    const next: Record<string, number> = {};
    for (const [k, v] of Object.entries({ ...value, [key]: n })) {
      if (typeof v === "number") next[k] = v;
    }
    onChange(Object.keys(next).length > 0 ? (next as Filter) : undefined);
  };
  // UX-076: like shadow, entrance and transition, Filters start as one button.
  const [open, setOpen] = React.useState(value !== undefined || inherited !== undefined);
  const rows = React.useRef<HTMLDivElement>(null);
  return (
    <div
      className="emvb-filters"
      data-emvb-style={styleKey}
      data-set={value ? "true" : undefined}
      ref={rows}
    >
      <p className="emvb-sub-label">{editorText(heading)}</p>
      {open || value || inherited ? (
        FILTER_ROWS.map(([key, label, spec]) => (
          <NumberRow
            key={key}
            rowKey={`${styleKey}.${key}`}
            label={label}
            value={value?.[key]}
            spec={spec}
            inherited={inherited?.[key]}
            onCommit={(n) => patch(key, n)}
          />
        ))
      ) : (
        <Button
          type="button"
          variant="secondary"
          className={`${BUTTON} emvb-add-filters`}
          icon={<PlusIcon aria-hidden="true" />}
          onClick={() => {
            setOpen(true);
            requestAnimationFrame(() => rows.current?.querySelector<HTMLElement>("input")?.focus());
          }}
        >
          {editorText(`Add ${heading.toLowerCase()}`)}
        </Button>
      )}
    </div>
  );
}

/** Add transition starts at 200 ms, Ease, All (W-089). */
const NEW_TRANSITION: Transition = { duration: 200, easing: "ease", property: "all" };
const MS: NumberSpec = { min: 0, max: 2000, integer: true, example: "200", suffix: "ms" };
const EASINGS: ReadonlyArray<{ value: Transition["easing"]; label: string }> = [
  { value: "ease", label: "Ease" },
  { value: "ease-in", label: "Ease in" },
  { value: "ease-out", label: "Ease out" },
  { value: "ease-in-out", label: "Ease in and out" },
  { value: "linear", label: "Linear" },
];
const APPLIES_TO: ReadonlyArray<{ value: Transition["property"]; label: string }> = [
  { value: "all", label: "All" },
  { value: "colors", label: "Colours" },
  { value: "opacity", label: "Opacity" },
  { value: "shadow", label: "Shadow" },
  { value: "filter", label: "Filters" },
  // W-953: move, scale and rotate (use it with a hover transform for a lift).
  { value: "transform", label: "Transform" },
];

export function TransitionSelect<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: ReadonlyArray<{ value: T; label: string }>;
  onChange: (next: T) => void;
}) {
  return (
    <Select
      label={editorText(label)}
      className={FIELD}
      value={value}
      onValueChange={(next) => {
        const option = options.find((o) => o.value === next);
        if (option) onChange(option.value);
      }}
      renderValue={(v: unknown) =>
        editorText(options.find((o) => o.value === v)?.label ?? String(v))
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

const ENTRANCE_TYPES: { value: Entrance["type"]; label: string }[] = [
  { value: "fade", label: "Fade" },
  { value: "fade-up", label: "Fade up" },
  { value: "fade-down", label: "Fade down" },
  { value: "slide-up", label: "Slide up" },
  { value: "slide-down", label: "Slide down" },
  { value: "scale", label: "Scale" },
];

/** Plays once on load (W-101, Normal only). Add entrance starts at Fade, 400 ms. */
export function EntranceControl({
  value,
  inherited,
  onChange,
  reset,
}: {
  value: Entrance | undefined;
  inherited?: Entrance | undefined;
  onChange: (next: Entrance | undefined) => void;
  reset: React.ReactNode;
}) {
  return (
    <div
      className="emvb-style-row"
      data-emvb-style="entrance"
      data-set={value ? "true" : undefined}
      data-inherited={!value && inherited ? "true" : undefined}
    >
      <div className="emvb-field-group emvb-transition">
        <span className="emvb-var-field-label">{editorText("Entrance")}</span>
        {value ? (
          <>
            {/* UX-077: the group is already "Entrance"; the select names its own part. */}
            <TransitionSelect
              label="Animation"
              value={value.type}
              options={ENTRANCE_TYPES}
              onChange={(type) => onChange({ ...value, type })}
            />
            <NumberField
              fieldKey="entrance.duration"
              label="Duration"
              value={value.duration}
              spec={MS}
              onCommit={(n) => onChange({ ...value, duration: n ?? 0 })}
            />
            <NumberField
              fieldKey="entrance.delay"
              label="Delay"
              value={value.delay ?? 0}
              spec={MS}
              onCommit={(n) => onChange({ ...value, delay: n && n > 0 ? n : undefined })}
            />
            <TransitionSelect
              label={editorText("Start")}
              value={value.trigger ?? "load"}
              options={[
                { value: "load", label: "On load" },
                { value: "view", label: "In view" },
              ]}
              onChange={(trigger) =>
                onChange({ ...value, trigger: trigger === "load" ? undefined : "view" })
              }
            />
          </>
        ) : inherited ? (
          <InheritedStart
            summary={`${editorText(ENTRANCE_TYPES.find((t) => t.value === inherited.type)?.label ?? inherited.type)}, ${inherited.duration} ms`}
            label="entrance"
            onEdit={() => onChange({ ...inherited })}
          />
        ) : (
          <Button
            type="button"
            variant="secondary"
            className={`${BUTTON} emvb-add-shadow`}
            icon={<PlusIcon aria-hidden="true" />}
            onClick={() => onChange({ type: "fade", duration: 400 })}
          >
            {editorText("Add entrance")}
          </Button>
        )}
      </div>
      {reset}
    </div>
  );
}

/** One transition (W-089, Normal only): Add transition when unset; duration, delay, easing, property when set. */
export function TransitionControl({
  value,
  inherited,
  onChange,
  reset,
}: {
  value: Transition | undefined;
  inherited?: Transition | undefined;
  onChange: (next: Transition | undefined) => void;
  reset: React.ReactNode;
}) {
  const patch = (part: Partial<Transition>) => {
    if (!value) return;
    const merged: Record<string, unknown> = { ...value, ...part };
    for (const key of Object.keys(merged)) if (merged[key] === undefined) delete merged[key];
    onChange(merged as Transition);
  };
  return (
    <div
      className="emvb-style-row"
      data-emvb-style="transition"
      data-set={value ? "true" : undefined}
      data-inherited={!value && inherited ? "true" : undefined}
    >
      <div className="emvb-field-group emvb-transition">
        <span className="emvb-var-field-label">{editorText("Transition")}</span>
        {value ? (
          <>
            <div className="emvb-shadow-grid">
              <NumberField
                fieldKey="transition.duration"
                label="Duration"
                value={value.duration}
                spec={MS}
                onCommit={(n) => patch({ duration: n ?? 0 })}
              />
              <NumberField
                fieldKey="transition.delay"
                label="Delay"
                value={value.delay}
                spec={{ ...MS, placeholder: "0" }}
                onCommit={(n) => patch({ delay: n })}
              />
            </div>
            <TransitionSelect
              label="Easing"
              value={value.easing}
              options={EASINGS}
              onChange={(easing) => patch({ easing })}
            />
            <TransitionSelect
              label={editorText("Applies to")}
              value={value.property}
              options={APPLIES_TO}
              onChange={(property) => patch({ property })}
            />
          </>
        ) : inherited ? (
          <InheritedStart
            summary={`${inherited.duration} ms, ${editorText(EASINGS.find((e) => e.value === inherited.easing)?.label ?? inherited.easing)}`}
            label="transition"
            onEdit={() => onChange({ ...inherited })}
          />
        ) : (
          <Button
            type="button"
            variant="secondary"
            className={`${BUTTON} emvb-add-shadow`}
            icon={<PlusIcon aria-hidden="true" />}
            onClick={() => onChange(NEW_TRANSITION)}
          >
            {editorText("Add transition")}
          </Button>
        )}
      </div>
      {reset}
    </div>
  );
}
