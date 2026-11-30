import { Button, Input } from "@cloudflare/kumo";
import { editorText } from "../../editor-language.ts";
import { ArrowCounterClockwiseIcon } from "@phosphor-icons/react";
import * as React from "react";
import { BUTTON, FIELD } from "../../../ui.ts";
import { isCommitEnter } from "../../ime.ts";

/** Range and scale of a plain number field; `scale` converts stored to shown (opacity 0–1 → %). */
export type NumberSpec = {
  min: number;
  max: number;
  integer?: boolean;
  scale?: number;
  example: string;
  suffix?: string;
  placeholder?: string;
};

/** Checks a number field's text. Empty is unset. Returns the stored number. */
function parseNumberDraft(
  draft: string,
  label: string,
  spec: NumberSpec,
): { ok: true; value: number | undefined } | { ok: false; message: string } {
  const text = draft.trim();
  if (text === "") return { ok: true, value: undefined };
  const n = /^-?(?:\d+(?:\.\d*)?|\.\d+)$/.test(text) ? Number(text) : Number.NaN;
  if (!Number.isFinite(n))
    return {
      ok: false,
      message: editorText("Enter a number, such as {example}.", { example: spec.example }),
    };
  if (spec.integer && !Number.isInteger(n)) {
    return { ok: false, message: editorText("{label} must be a whole number.", { label }) };
  }
  if (n < spec.min || n > spec.max) {
    return {
      ok: false,
      message: editorText("{label} can be from {min} to {max}.", {
        label,
        min: spec.min,
        max: spec.max,
      }),
    };
  }
  const scale = spec.scale ?? 1;
  return { ok: true, value: scale === 1 ? n : Math.round((n / scale) * 1000) / 1000 };
}

const shown = (value: number | undefined, spec: NumberSpec) =>
  value === undefined ? "" : String(Math.round(value * (spec.scale ?? 1) * 1000) / 1000);

/** A mono number input that commits on blur or Enter (W-088). */
export function NumberField({
  fieldKey,
  label: englishLabel,
  value,
  spec,
  inherited,
  onCommit,
}: {
  fieldKey: string;
  label: string;
  value: number | undefined;
  spec: NumberSpec;
  /** The Normal value, shown as the placeholder while a state is edited (W-089). */
  inherited?: number;
  onCommit: (next: number | undefined) => void;
}) {
  // Callers may pass English or translated labels; a translated one has no catalog entry.
  const label = editorText(englishLabel);
  const [draft, setDraft] = React.useState(shown(value, spec));
  const [error, setError] = React.useState<string | null>(null);
  // W-604: keyed on the spec's contents, not its identity; callers that build a spec per render
  // (Transition's Delay, Motion's fields) reset the draft whenever the panel re-rendered.
  const specKey = JSON.stringify(spec);
  const specRef = React.useRef(spec);
  specRef.current = spec;
  React.useEffect(() => {
    setDraft(shown(value, specRef.current));
    setError(null);
  }, [value, specKey]);

  const commit = () => {
    const parsed = parseNumberDraft(draft, label, spec);
    if (!parsed.ok) {
      setError(parsed.message);
      return;
    }
    setError(null);
    if (parsed.value !== value) onCommit(parsed.value);
  };

  return (
    <Input
      label={spec.suffix ? `${label} (${spec.suffix})` : label}
      className={`${FIELD} emvb-mono emvb-number`}
      inputMode="decimal"
      value={draft}
      placeholder={inherited === undefined ? spec.placeholder : shown(inherited, spec)}
      error={error ?? undefined}
      aria-invalid={error ? true : undefined}
      data-emvb-number={fieldKey}
      onChange={(event) => setDraft(event.target.value)}
      onBlur={commit}
      onKeyDown={(event) => {
        if (isCommitEnter(event)) commit();
      }}
    />
  );
}

/** The row's reset button (W-021): enabled once the property is set. */
export function ResetButton({
  label: englishLabel,
  set,
  onReset,
}: {
  label: string;
  set: boolean;
  onReset: () => void;
}) {
  const label = editorText(englishLabel);
  return (
    <Button
      type="button"
      variant="ghost"
      className={`${BUTTON} emvb-reset-btn`}
      aria-label={editorText("Reset {label} to default", { label })}
      title={editorText("Reset to default")}
      disabled={!set}
      onClick={onReset}
    >
      <ArrowCounterClockwiseIcon size={14} aria-hidden="true" />
    </Button>
  );
}

/** A number field with its reset button, as one Style row. */
export function NumberRow({
  rowKey,
  label,
  value,
  spec,
  inherited,
  onCommit,
}: {
  rowKey: string;
  label: string;
  value: number | undefined;
  spec: NumberSpec;
  inherited?: number;
  onCommit: (next: number | undefined) => void;
}) {
  const set = value !== undefined;
  return (
    <div
      className="emvb-style-row"
      data-emvb-style={rowKey}
      data-set={set ? "true" : undefined}
      data-inherited={!set && inherited !== undefined ? "true" : undefined}
    >
      <NumberField
        fieldKey={rowKey}
        label={label}
        value={value}
        spec={spec}
        inherited={inherited}
        onCommit={onCommit}
      />
      <ResetButton label={label} set={set} onReset={() => onCommit(undefined)} />
    </div>
  );
}
