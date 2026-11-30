import { Select } from "@cloudflare/kumo";
import * as React from "react";
import { THEME_PART_TYPES, type ThemePartType } from "../../core/index.ts";
import { THEME_PARTS_COLLECTION } from "../../constants.ts";
import type { Fetcher } from "../api.ts";
import { createThemePart, partTypeLabel } from "../theme-api.ts";
import { editorUrl } from "../editor/exit.ts";
import { FIELD } from "../ui.ts";
import { CreateDialog } from "./CreateDialog.tsx";
import { editorText } from "../editor/editor-language.ts";

const typeLabel = (value: unknown) =>
  (THEME_PART_TYPES as readonly unknown[]).includes(value)
    ? partTypeLabel(value as ThemePartType)
    : String(value);

/** New theme part: type + title, then open the shared editor. */
export function NewThemePartDialog({
  fetcher,
  open,
  onOpenChange,
  defaultType = "header",
}: {
  fetcher: Fetcher;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** UX-055: opened from a type's filter, the dialog starts on that type. */
  defaultType?: ThemePartType;
}) {
  const [partType, setPartType] = React.useState<ThemePartType>(defaultType);
  const [wasOpen, setWasOpen] = React.useState(open);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) setPartType(defaultType);
  }
  return (
    <CreateDialog
      name="new-theme-part"
      heading="New theme part"
      noun="theme part"
      emptyTitle="Enter a title."
      slugPrefix={`${partType}-`}
      slugHint="Tells theme parts apart. Theme parts have no public address."
      submitLabel="Create theme part"
      open={open}
      onOpenChange={onOpenChange}
      create={async (title, slug) =>
        editorUrl(await createThemePart(fetcher, { title, slug, partType }), THEME_PARTS_COLLECTION)
      }
    >
      <Select
        label={editorText("Type")}
        className={FIELD}
        value={partType}
        onValueChange={(value) =>
          setPartType(THEME_PART_TYPES.find((type) => type === value) ?? "header")
        }
        renderValue={typeLabel}
      >
        {THEME_PART_TYPES.map((type) => (
          <Select.Option key={type} value={type}>
            {partTypeLabel(type)}
          </Select.Option>
        ))}
      </Select>
    </CreateDialog>
  );
}
