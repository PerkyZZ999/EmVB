import { editorMessage, editorText } from "../../editor-language.ts";
import { CaretRightIcon } from "@phosphor-icons/react";
import {
  traceStyle,
  type DesignSystem,
  type LayoutNode,
  type StyleSource,
  type TraceDevice,
} from "../../../../core/index.ts";

/** "backgroundColor" → "Background color". */
const propertyName = (key: string) => {
  const words = key.replace(/([A-Z])/g, " $1").toLowerCase();
  return words.charAt(0).toUpperCase() + words.slice(1);
};

/** A short, readable value: a colour, a length, a variable, or JSON cut short. */
export function sourceValue(value: unknown, design?: DesignSystem): string {
  if (typeof value === "string" || typeof value === "number") return String(value);
  if (value && typeof value === "object") {
    if ("var" in value) {
      const id = (value as { var: string }).var;
      const { colors, fonts, fontSizes, spacings } = design?.variables ?? { colors: [] };
      const named = [...colors, ...(fonts ?? []), ...(fontSizes ?? []), ...(spacings ?? [])].find(
        (v) => v.id === id,
      );
      return named ? named.name : `var ${id}`;
    }
    if ("value" in value && "unit" in value) {
      const v = value as { value: number; unit: string };
      return `${v.value}${v.unit}`;
    }
  }
  const json = JSON.stringify(value) ?? "";
  return json.length > 32 ? `${json.slice(0, 31)}…` : json;
}

/** Class names (".hero") are the author's; the other labels are core's English. */
const sourceLabel = (label: string) => (label.startsWith(".") ? label : editorMessage(label));
const where = (s: StyleSource) =>
  s.layer === "Desktop" ? sourceLabel(s.label) : `${sourceLabel(s.label)} · ${editorText(s.layer)}`;

/**
 * Style inheritance inspector (W-318): every property that applies to this element here, the
 * layer it comes from (site default, a class, this element; Desktop, Tablet, Mobile or a state)
 * and what it overrides.
 */
export function StyleSources({
  node,
  design,
  device,
  state,
}: {
  node: LayoutNode;
  design: DesignSystem;
  device: TraceDevice;
  state: "normal" | "hover" | "focus" | "active";
}) {
  const trace = traceStyle(node, design, device, state);
  const keys = Object.keys(trace).toSorted();
  const fromElsewhere = keys.filter((key) => trace[key]?.winner.kind !== "local").length;
  return (
    <details className="emvb-sources" data-emvb-style-sources="">
      <summary>
        <span className="emvb-sources-label">{editorText("Where styles come from")}</span>
        <span className="emvb-sources-count">
          {keys.length === 0
            ? editorText("nothing set")
            : fromElsewhere > 0
              ? editorText("{count} set, {inherited} inherited", {
                  count: keys.length,
                  inherited: fromElsewhere,
                })
              : editorText("{count} set", { count: keys.length })}
          {/* UX-037: the flex summary drops the native marker, so draw the section caret. */}
          <CaretRightIcon size={16} aria-hidden="true" className="emvb-sources-caret" />
        </span>
      </summary>
      {keys.length === 0 ? (
        <p className="emvb-helper">
          {editorText("No styles apply yet beyond the element's defaults.")}
        </p>
      ) : (
        <ul>
          {keys.map((key) => {
            const t = trace[key];
            if (!t) return null;
            return (
              <li key={key} data-emvb-source={key} data-kind={t.winner.kind}>
                <span className="emvb-sources-prop">{editorText(propertyName(key))}</span>
                <span className="emvb-sources-value">{sourceValue(t.winner.value, design)}</span>
                <span className="emvb-sources-from">{where(t.winner)}</span>
                {t.overridden.length > 0 && (
                  <span className="emvb-sources-over">
                    {editorText("overrides")}{" "}
                    {t.overridden
                      .map((o) => `${where(o)} (${sourceValue(o.value, design)})`)
                      .join(", ")}
                  </span>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </details>
  );
}
