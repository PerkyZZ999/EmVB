import { Input, Select } from "@cloudflare/kumo";
import * as React from "react";
import { editorText } from "../../editor-language.ts";
import type { ThemePartType } from "../../../../core/index.ts";
import type { Fetcher } from "../../../api.ts";
import { listThemeParts, type ThemePartSummary } from "../../../theme-api.ts";
import { FIELD } from "../../../ui.ts";
import { useAdminLinks } from "../../host.ts";

const MANUAL = "__manual__";
const NONE = "__none__";

/**
 * Loop Item theme-part binder (W-077): pick a published/draft Loop Item by title,
 * keep storing the part id string for render compatibility.
 */
export function LoopItemBindControl({
  value,
  fetcher,
  onChange,
  partType = "loop_item",
  label: labelSource = "Loop item",
  emptyLabel: emptySource = "Use nested elements",
  marker = "loop-item",
  helper,
  partName: partSource = labelSource,
}: {
  value: string;
  fetcher: Fetcher;
  onChange: (partId: string) => void;
  partType?: ThemePartType;
  label?: string;
  emptyLabel?: string;
  /** `data-emvb-${marker}-bind` keeps the loop-item tests stable. */
  marker?: string;
  /** Replaces the helper line under the list. */
  helper?: string;
  /** The part type as the empty and failed notes name it; unset is `label`. */
  partName?: string;
}) {
  const label = editorText(labelSource);
  const emptyLabel = editorText(emptySource);
  const partName = editorText(partSource);
  const [parts, setParts] = React.useState<ThemePartSummary[] | null>(null);
  const [failed, setFailed] = React.useState(false);
  const adminLinks = useAdminLinks();

  React.useEffect(() => {
    let cancelled = false;
    void listThemeParts(fetcher)
      .then((all) => {
        if (cancelled) return;
        setParts(all.filter((part) => part.partType === partType));
        setFailed(false);
      })
      .catch(() => {
        if (!cancelled) {
          setParts(null);
          setFailed(true);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [fetcher, partType]);

  if (parts && parts.length > 0) {
    const known = parts.some((part) => part.id === value);
    const chosen = parts.find((part) => part.id === value);
    const selectValue = value === "" ? NONE : known ? value : MANUAL;
    return (
      <div {...{ [`data-emvb-${marker}-bind`]: "list" }}>
        <Select
          label={label}
          className={FIELD}
          value={selectValue}
          onValueChange={(next) => {
            if (!next || next === MANUAL) return;
            if (next === NONE) {
              onChange("");
              return;
            }
            onChange(next);
          }}
          renderValue={(current: unknown) => {
            if (current === NONE || current === "") return emptyLabel;
            if (current === MANUAL) return editorText("Current id (not in list)");
            const match = parts.find((part) => part.id === String(current));
            return match ? labelFor(match) : String(current);
          }}
        >
          <Select.Option value={NONE}>{emptyLabel}</Select.Option>
          {!known && value ? (
            <Select.Option value={MANUAL}>{editorText("Current id (not in list)")}</Select.Option>
          ) : null}
          {parts.map((part) => (
            <Select.Option key={part.id} value={part.id}>
              {labelFor(part)}
            </Select.Option>
          ))}
        </Select>
        <Input
          label={editorText("{label} part id", { label })}
          className={`${FIELD} emvb-mono`}
          value={value}
          onChange={(event) => onChange(event.target.value.trim())}
        />
        <p className="emvb-helper">
          {helper ??
            editorText(
              "Optional published {label} theme part. Leave blank to use nested elements.",
              { label },
            )}
          {adminLinks && (
            <a href="/_emdash/admin/plugins/emvb/theme"> {editorText("Open Theme Builder")}</a>
          )}
        </p>
        {chosen && chosen.status !== "published" && (
          <p className="emvb-helper" role="note" data-emvb-part-draft={chosen.status}>
            {draftNote(chosen.status)}
          </p>
        )}
      </div>
    );
  }

  return (
    <div {...{ [`data-emvb-${marker}-bind`]: "manual" }}>
      <Input
        label={editorText("{label} part id", { label })}
        className={`${FIELD} emvb-mono`}
        value={value}
        onChange={(event) => onChange(event.target.value.trim())}
      />
      <p className="emvb-helper">
        {failed
          ? editorText(
              adminLinks
                ? "Could not load {name} parts. Paste a theme-part id, or "
                : "Could not load {name} parts. Paste a theme-part id.",
              { name: partName },
            )
          : editorText(
              adminLinks
                ? "No {name} theme parts yet. Paste an id, or "
                : "No {name} theme parts yet. Paste an id.",
              { name: partName },
            )}
        {adminLinks && (
          <>
            <a href="/_emdash/admin/plugins/emvb/theme">
              {editorText("create one in Theme Builder")}
            </a>
            .
          </>
        )}
      </p>
    </div>
  );
}

function labelFor(part: ThemePartSummary): string {
  const status = part.status === "published" ? "" : ` (${editorText(part.status)})`;
  return `${part.title}${status}`;
}

/**
 * W-970: the canvas draws a part's latest saved version, but visitors only see what is published.
 * Say so when the chosen part has unpublished changes, or was never published.
 */
function draftNote(status: string): string {
  if (status === "changed")
    return editorText(
      "The canvas shows this part's unpublished changes. Visitors see the published version until you publish it in Theme Builder.",
    );
  if (status === "scheduled")
    return editorText(
      "The canvas shows this part as scheduled. Visitors see it once it goes live.",
    );
  return editorText(
    "This part isn't published yet. The canvas shows its draft, but visitors see nothing here until you publish it in Theme Builder.",
  );
}
