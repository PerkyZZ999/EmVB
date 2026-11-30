import { Button, Dialog, Input, Loader } from "@cloudflare/kumo";
import { PlusIcon } from "@phosphor-icons/react";
import * as React from "react";
import { pageSlug } from "../../core/index.ts";
import { ApiError } from "../api.ts";
import { slugTakenMessage } from "../editor/useSave.ts";
import { useMediaQuery } from "../editor/useMediaQuery.ts";
import { BUTTON, FIELD, SOLID_PRIMARY, UI_CSS } from "../ui.ts";
import { editorMessage, editorText } from "../editor/editor-language.ts";

type FieldError = { field: "title" | "slug" | "form"; message: string };

/** Why creating failed: a taken slug belongs to the slug field, anything else to the form. */
function createFailure(failure: unknown, noun: string, slug: string): FieldError {
  if (failure instanceof ApiError && failure.code === "SLUG_CONFLICT") {
    return { field: "slug", message: slugTakenMessage(slug) };
  }
  return {
    field: "form",
    message:
      failure instanceof ApiError
        ? editorText("Couldn't create the {noun}. {reason}", {
            noun: editorText(noun),
            reason: editorMessage(failure.message),
          })
        : editorText("Couldn't create the {noun}. Check your connection and try again.", {
            noun: editorText(noun),
          }),
  };
}

/**
 * The New page / New theme part form (IA): title, a slug that follows `slugPrefix` + title until
 * edited, then `create` returns the editor URL to open. `children` go above the title.
 * `suggestedTitle` (W-945: an imported template's title) fills the title until the person types one.
 */
export function CreateDialog({
  name,
  heading,
  noun,
  emptyTitle,
  slugPrefix = "",
  slugHint,
  submitLabel,
  create,
  open,
  onOpenChange,
  children,
  suggestedTitle,
}: {
  name: string;
  heading: string;
  noun: string;
  emptyTitle: string;
  slugPrefix?: string;
  slugHint: string;
  submitLabel: string;
  create: (title: string, slug: string) => Promise<string>;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  children?: React.ReactNode;
  suggestedTitle?: string;
}) {
  const [title, setTitle] = React.useState("");
  const [slug, setSlug] = React.useState("");
  const [slugEdited, setSlugEdited] = React.useState(false);
  const [error, setError] = React.useState<FieldError>();
  const [busy, setBusy] = React.useState(false);
  const pending = React.useRef(false);
  // W-813: a refused or failed create moved focus nowhere (to the page body after a 409), and
  // the field in error wasn't marked invalid, so a screen reader user heard nothing.
  const titleInput = React.useRef<HTMLInputElement>(null);
  const slugInput = React.useRef<HTMLInputElement>(null);
  const [errorTurn, setErrorTurn] = React.useState(0);
  React.useEffect(() => {
    if (busy || !error || error.field === "form") return;
    (error.field === "title" ? titleInput : slugInput).current?.focus();
  }, [error, busy, errorTurn]);
  // Native autofocus can run before Kumo records its return-focus target.
  const opener = React.useRef<HTMLElement | null>(null);
  const reducedMotion = useMediaQuery("(prefers-reduced-motion: reduce)");

  // A new prefix (theme part type) re-derives an untouched slug for the title typed so far.
  const titleRef = React.useRef(title);
  titleRef.current = title;
  const slugEditedRef = React.useRef(slugEdited);
  slugEditedRef.current = slugEdited;
  React.useEffect(() => {
    if (!slugEditedRef.current && titleRef.current) {
      setSlug(pageSlug(`${slugPrefix}${titleRef.current}`));
    }
  }, [slugPrefix]);

  // W-945: a new suggestion replaces the title only while it is empty or the last suggestion.
  const lastSuggestion = React.useRef<string | undefined>(undefined);
  React.useEffect(() => {
    if (!suggestedTitle) return;
    const current = titleRef.current;
    const previous = lastSuggestion.current;
    lastSuggestion.current = suggestedTitle;
    if (current && current !== previous) return;
    setTitle(suggestedTitle);
    if (!slugEditedRef.current) setSlug(pageSlug(`${slugPrefix}${suggestedTitle}`));
  }, [suggestedTitle, slugPrefix]);

  const submit = async () => {
    if (pending.current) return;
    const cleanTitle = title.trim();
    const cleanSlug = pageSlug(slug);
    setErrorTurn((turn) => turn + 1);
    if (!cleanTitle) return setError({ field: "title", message: editorText(emptyTitle) });
    if (!cleanSlug) {
      return setError({
        field: "slug",
        message: editorText("Enter a slug using letters, digits or -."),
      });
    }
    setError(undefined);
    pending.current = true;
    setBusy(true);
    try {
      window.location.assign(await create(cleanTitle, cleanSlug));
    } catch (failure) {
      pending.current = false;
      setBusy(false);
      setError(createFailure(failure, noun, cleanSlug));
    }
  };

  return (
    <Dialog.Root
      open={open}
      onOpenChange={(next) => {
        if (!next && pending.current) return;
        onOpenChange(next);
      }}
      onOpenChangeComplete={(next) => {
        if (next) return;
        const target = opener.current;
        opener.current = null;
        if (target?.isConnected) target.focus({ preventScroll: true });
      }}
    >
      <Dialog size="base" className="p-6">
        <style>{UI_CSS}</style>
        <form
          data-emvb-dialog={name}
          className="emvb-dialog"
          onSubmit={(event) => {
            event.preventDefault();
            void submit();
          }}
        >
          <Dialog.Title>{editorText(heading)}</Dialog.Title>
          {/* W-826: locked, not disabled, while creating: a disabled field or button dropped
              keyboard focus to the page body for the whole request and after a failure. */}
          <fieldset className="emvb-create-fields" aria-disabled={busy}>
            {children}
            <Input
              label={editorText("Title")}
              readOnly={busy}
              ref={titleInput}
              aria-invalid={error?.field === "title" || undefined}
              className={FIELD}
              autoFocus
              onFocus={(event) => {
                const previous = event.relatedTarget;
                if (
                  !opener.current &&
                  previous instanceof HTMLElement &&
                  !event.currentTarget.closest('[role="dialog"]')?.contains(previous)
                ) {
                  opener.current = previous;
                }
              }}
              value={title}
              error={error?.field === "title" ? error.message : undefined}
              onChange={(event) => {
                setTitle(event.target.value);
                if (!slugEdited) setSlug(pageSlug(`${slugPrefix}${event.target.value}`));
              }}
            />
            <Input
              label={editorText("Slug")}
              readOnly={busy}
              ref={slugInput}
              aria-invalid={error?.field === "slug" || undefined}
              className={`${FIELD} emvb-mono`}
              value={slug}
              description={editorText(slugHint)}
              error={error?.field === "slug" ? error.message : undefined}
              onChange={(event) => {
                setSlugEdited(true);
                setSlug(event.target.value);
              }}
            />
          </fieldset>
          {error?.field === "form" && (
            <p className="emvb-inline-error" role="alert">
              {error.message}
            </p>
          )}
          <p
            className="emvb-create-status"
            role="status"
            aria-label={editorText("Creation status")}
            aria-live="polite"
          >
            {busy ? editorText("Creating {noun}…", { noun: editorText(noun) }) : ""}
          </p>
          <div className="emvb-dialog-actions">
            <Dialog.Close
              render={(props) => (
                <Button {...props} variant="secondary" className={BUTTON} aria-disabled={busy}>
                  {editorText("Cancel")}
                </Button>
              )}
            />
            <Button
              type="submit"
              variant="primary"
              className={BUTTON}
              style={SOLID_PRIMARY}
              icon={
                busy && !reducedMotion ? (
                  <Loader size={14} />
                ) : (
                  <PlusIcon size={14} aria-hidden="true" />
                )
              }
              aria-disabled={busy}
              aria-busy={busy}
            >
              {editorText(submitLabel)}
            </Button>
          </div>
        </form>
      </Dialog>
    </Dialog.Root>
  );
}
