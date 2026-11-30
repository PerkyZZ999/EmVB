import { Button, Dialog, Loader } from "@cloudflare/kumo";
import { TextAlignLeftIcon } from "@phosphor-icons/react";
import * as React from "react";
import type { Layout } from "../../core/index.ts";
import { elementCount } from "../../core/elements/element-nouns.ts";
import type { Fetcher } from "../api.ts";
import { DialogCloseButton } from "../editor/DialogCloseButton.tsx";
import { BUTTON, SOLID_DESTRUCTIVE, UI_CSS } from "../ui.ts";
import { planRichText, writeRichText, type RichTextPlan } from "./convert-body.ts";
import { editorMessage, editorText } from "../editor/editor-language.ts";
import { ELEMENT_NAMES } from "../editor/element-chrome.ts";

type Plan = Extract<RichTextPlan, { ok: true }>;

/** "form, 12 icon boxes", for what a conversion leaves out (W-1091: names, real plurals). */
export function leftOutText(skipped: Record<string, number>): string {
  return Object.entries(skipped)
    .map(([type, n]) => {
      // The French admin names the element as the Add panel does, with its count.
      const name = ELEMENT_NAMES[type];
      return name && editorText(name) !== name
        ? `${editorText(name)} (${n})`
        : elementCount(type, n);
    })
    .join(", ");
}

/**
 * W-963: Convert to rich text, the way out of a canvas field. The layout's words, headings, lists,
 * links and images replace the entry's rich-text field, after a confirm that says what is kept and
 * what is left out. The layout itself is untouched; the entry reloads so its form shows the result.
 */
export function ConvertToRichText({
  fetcher,
  entry,
  layout,
  reload = () => window.location.reload(),
}: {
  fetcher: Fetcher;
  entry: { collection: string; id: string };
  layout: Layout;
  reload?: () => void;
}) {
  const [state, setState] = React.useState<
    | { kind: "idle" }
    | { kind: "planning" }
    | { kind: "confirm" | "writing"; plan: Plan }
    | { kind: "error"; message: string }
  >({ kind: "idle" });

  const start = async () => {
    setState({ kind: "planning" });
    try {
      const plan = await planRichText(fetcher, entry, layout);
      setState(
        plan.ok
          ? { kind: "confirm", plan }
          : { kind: "error", message: editorMessage(plan.message) },
      );
    } catch {
      setState({ kind: "error", message: editorText("The entry couldn't be read. Try again.") });
    }
  };
  const write = async (plan: Plan) => {
    setState({ kind: "writing", plan });
    try {
      await writeRichText(fetcher, entry, plan);
      reload();
    } catch (error) {
      setState({
        kind: "error",
        message: editorText("The {field} field wasn't changed: {reason}", {
          field: plan.field,
          reason: editorMessage(error instanceof Error ? error.message : String(error)),
        }),
      });
    }
  };
  const plan = state.kind === "confirm" || state.kind === "writing" ? state.plan : null;
  const writing = state.kind === "writing";
  const leftOut = plan ? leftOutText(plan.skipped) : "";

  return (
    <>
      <Button
        variant="secondary"
        className={BUTTON}
        icon={
          state.kind === "planning" ? (
            <Loader size={14} />
          ) : (
            <TextAlignLeftIcon aria-hidden="true" />
          )
        }
        disabled={state.kind === "planning"}
        onClick={() => void start()}
        data-emvb-convert-rich-text=""
      >
        {editorText("Convert to rich text")}
      </Button>
      {state.kind === "error" && (
        <p className="emvb-canvas-convert-note" role="alert" data-emvb-convert="error">
          {state.message}
        </p>
      )}
      <Dialog.Root
        open={plan !== null}
        onOpenChange={(open) => {
          if (!open && !writing) setState({ kind: "idle" });
        }}
      >
        <Dialog size="base" className="p-6">
          <style>{UI_CSS}</style>
          <div data-emvb-dialog="convert-rich-text" className="emvb-dialog">
            <Dialog.Title>
              {editorText("Copy this layout into {field}?", { field: plan?.field ?? "" })}
            </Dialog.Title>
            <Dialog.Description>
              {plan &&
                editorText(
                  plan.replaces
                    ? "{blocks} of words, headings, lists, links and images go into the entry's {field} field, replacing what it holds now. The design (colours, columns, spacing) doesn't come across."
                    : "{blocks} of words, headings, lists, links and images go into the entry's {field} field. The design (colours, columns, spacing) doesn't come across.",
                  {
                    blocks: editorText(plan.body.length === 1 ? "{n} block" : "{n} blocks", {
                      n: plan.body.length,
                    }),
                    field: plan.field,
                  },
                )}
            </Dialog.Description>
            {plan && leftOut && (
              <p className="emvb-helper" data-emvb-left-out="">
                {editorText("Left out: {list}.", { list: leftOut })}
              </p>
            )}
            <p className="emvb-helper">
              {editorText(
                "The layout stays as it is. Save your other changes to this entry first: it reloads afterwards. To show the rich text on your site, clear the layout and save the entry.",
              )}
            </p>
            <div className="emvb-dialog-actions">
              <DialogCloseButton>{editorText("Cancel")}</DialogCloseButton>
              <Button
                variant={plan?.replaces ? "destructive" : "primary"}
                className={BUTTON}
                {...(plan?.replaces ? { style: SOLID_DESTRUCTIVE } : {})}
                icon={writing ? <Loader size={14} /> : undefined}
                aria-disabled={writing}
                aria-busy={writing}
                onClick={() => {
                  if (plan && !writing) void write(plan);
                }}
              >
                {plan?.replaces
                  ? editorText("Replace {field}", { field: plan.field })
                  : editorText("Copy into {field}", { field: plan?.field ?? editorText("field") })}
              </Button>
            </div>
          </div>
        </Dialog>
      </Dialog.Root>
    </>
  );
}
