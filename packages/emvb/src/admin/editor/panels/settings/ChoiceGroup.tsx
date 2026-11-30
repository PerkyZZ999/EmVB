import type * as React from "react";
import { editorText } from "../../editor-language.ts";
import {
  AlignBottomIcon,
  AlignCenterHorizontalIcon,
  AlignCenterVerticalIcon,
  AlignLeftIcon,
  AlignRightIcon,
  AlignTopIcon,
  ArrowBendDownRightIcon,
  ArrowBendUpRightIcon,
  ArrowDownIcon,
  ArrowLeftIcon,
  ArrowRightIcon,
  ArrowsHorizontalIcon,
  ArrowsOutLineHorizontalIcon,
  ArrowsVerticalIcon,
  ArrowUpIcon,
  TextAlignJustifyIcon,
  TextTIcon,
  type Icon,
} from "@phosphor-icons/react";

export type Choice = { value: string; label: string; icon: Icon };

/** Icon rows for the flex properties CSS actually applies (W-163). */
export const LAYOUT_CHOICES: Record<string, Choice[]> = {
  flexDirection: [
    { value: "row", label: "Row", icon: ArrowRightIcon },
    { value: "column", label: "Column", icon: ArrowDownIcon },
    { value: "row-reverse", label: "Row reverse", icon: ArrowLeftIcon },
    { value: "column-reverse", label: "Column reverse", icon: ArrowUpIcon },
  ],
  justifyContent: [
    { value: "flex-start", label: "Start", icon: AlignLeftIcon },
    { value: "center", label: "Center", icon: AlignCenterHorizontalIcon },
    { value: "flex-end", label: "End", icon: AlignRightIcon },
    { value: "space-between", label: "Space between", icon: TextAlignJustifyIcon },
    { value: "space-around", label: "Space around", icon: ArrowsOutLineHorizontalIcon },
    { value: "space-evenly", label: "Space evenly", icon: ArrowsHorizontalIcon },
  ],
  alignItems: [
    { value: "stretch", label: "Stretch", icon: ArrowsVerticalIcon },
    { value: "flex-start", label: "Start", icon: AlignTopIcon },
    { value: "center", label: "Center", icon: AlignCenterVerticalIcon },
    { value: "flex-end", label: "End", icon: AlignBottomIcon },
    { value: "baseline", label: "Baseline", icon: TextTIcon },
  ],
  flexWrap: [
    { value: "nowrap", label: "No wrap", icon: ArrowRightIcon },
    { value: "wrap", label: "Wrap", icon: ArrowBendDownRightIcon },
    { value: "wrap-reverse", label: "Wrap reverse", icon: ArrowBendUpRightIcon },
  ],
};

const NEXT: Record<string, number> = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 };

/**
 * The radio group keys (W-247, WAI-ARIA radio pattern): the arrows move to the next or previous
 * option and pick it, wrapping; Home and End go to the first and last. Only the picked option (or
 * the first, when none is) is a Tab stop, so Tab leaves the group in one step.
 */
export function radioGroupKeys(
  values: readonly string[],
  current: string | undefined,
  pick: (value: string) => void,
) {
  const stop = values.includes(current ?? "") ? current : values[0];
  return {
    tabIndexOf: (value: string) => (value === stop ? 0 : -1),
    onKeyDown: (event: React.KeyboardEvent<HTMLElement>) => {
      const at = values.indexOf(current ?? "");
      let index: number;
      if (event.key === "Home") index = 0;
      else if (event.key === "End") index = values.length - 1;
      else if (event.key in NEXT)
        index = at < 0 ? 0 : (at + (NEXT[event.key] ?? 0) + values.length) % values.length;
      else return;
      event.preventDefault();
      const value = values[index];
      if (value === undefined) return;
      pick(value);
      event.currentTarget.querySelector<HTMLElement>(`[data-emvb-choice="${value}"]`)?.focus();
    },
  };
}

/** One property as a row of icon buttons. Nothing is pressed until the author sets a value. */
export function ChoiceGroup({
  label: englishLabel,
  value,
  options,
  onChange,
}: {
  label: string;
  value: string | undefined;
  options: Choice[];
  onChange: (value: string) => void;
}) {
  const label = editorText(englishLabel);
  const labelId = `emvb-choice-${englishLabel.replace(/\s+/g, "-").toLowerCase()}`;
  const keys = radioGroupKeys(
    options.map((option) => option.value),
    value,
    onChange,
  );
  return (
    <div className="emvb-choice">
      <span className="emvb-choice-label" id={labelId}>
        {label}
      </span>
      <div
        className="emvb-choice-group"
        role="radiogroup"
        aria-labelledby={labelId}
        onKeyDown={keys.onKeyDown}
      >
        {options.map((option) => {
          const Icon = option.icon;
          const checked = value === option.value;
          return (
            <button
              key={option.value}
              type="button"
              role="radio"
              aria-checked={checked}
              aria-label={editorText(option.label)}
              title={editorText(option.label)}
              data-emvb-choice={option.value}
              tabIndex={keys.tabIndexOf(option.value)}
              onClick={() => onChange(option.value)}
            >
              <Icon size={16} aria-hidden="true" />
            </button>
          );
        })}
      </div>
    </div>
  );
}
