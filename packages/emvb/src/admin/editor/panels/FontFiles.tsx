import { Button } from "@cloudflare/kumo";
import * as React from "react";
import { fontFileUses, type DesignSystem, type FontFileUse } from "../../../core/index.ts";
import type { Fetcher } from "../../api.ts";
import { deleteFontFile, listFontFiles, type StoredFontFile } from "../../font-files-api.ts";
import { BUTTON, SOLID_DESTRUCTIVE } from "../../ui.ts";
import { InlineError } from "./inline-error.tsx";

const faceText = (use: FontFileUse) =>
  `${use.family || use.variable} ${use.weight}${use.style === "italic" ? " italic" : ""}`;

/** A stored file's uses: the published and draft Site styles, plus the editor's own copy. */
function usesOf(file: StoredFontFile, local: ReadonlyMap<string, FontFileUse[]>) {
  const all = [...file.published, ...file.draft, ...(local.get(file.id) ?? [])];
  return {
    variables: [...new Set(all.map((use) => use.variable))],
    faces: [...new Set(all.map(faceText))],
  };
}

/**
 * W-1126: the font files stored on this site, which font variables use each, and a way to delete
 * the unused ones (they count toward the site's limit). The server refuses a file still in use.
 */
export function FontFiles({ fetcher, design }: { fetcher: Fetcher; design: DesignSystem }) {
  const [open, setOpen] = React.useState(false);
  const [files, setFiles] = React.useState<StoredFontFile[] | null>(null);
  const [limit, setLimit] = React.useState(0);
  const [error, setError] = React.useState<string | null>(null);
  const [status, setStatus] = React.useState("");
  const [asking, setAsking] = React.useState<StoredFontFile | null>(null);
  const [busy, setBusy] = React.useState(false);
  const listId = React.useId();
  const local = React.useMemo(() => fontFileUses(design), [design]);

  const load = async () => {
    try {
      const listed = await listFontFiles(fetcher);
      setFiles(listed.files);
      setLimit(listed.limit);
      setError(listed.checked ? null : "Site styles couldn't be read, so no file can be deleted.");
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Couldn't list the font files.");
    }
  };

  const remove = async (file: StoredFontFile) => {
    setBusy(true);
    try {
      await deleteFontFile(fetcher, file.id);
      setStatus(`Deleted ${file.name}.`);
      setAsking(null);
      await load();
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Couldn't delete the font file.");
      setAsking(null);
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="emvb-site-section" data-emvb-font-files="">
      <Button
        type="button"
        variant="ghost"
        size="sm"
        className={BUTTON}
        aria-expanded={open}
        aria-controls={listId}
        onClick={() => {
          if (!open) void load();
          setOpen(!open);
        }}
      >
        Stored font files
      </Button>
      <div id={listId} hidden={!open} className="emvb-font-faces">
        {error && <InlineError>{error}</InlineError>}
        {/* oxlint-disable-next-line jsx-a11y/prefer-tag-over-role -- a block line, as in the Add panel */}
        <p className="emvb-helper" role="status" aria-live="polite">
          {status}
        </p>
        {files === null ? null : files.length === 0 ? (
          <p className="emvb-helper">No font files are stored on this site.</p>
        ) : (
          <>
            <p className="emvb-helper" data-emvb-font-files-count="">
              {`${files.length} of ${limit} files. Fonts no longer used can be deleted.`}
            </p>
            <ul className="emvb-font-face-list emvb-font-file-list">
              {files.map((file) => {
                const uses = usesOf(file, local);
                const used = uses.variables.length > 0;
                return (
                  <li key={file.id} data-emvb-font-file={file.id}>
                    <span>
                      {file.name}
                      <span className="emvb-helper">
                        {` · ${Math.max(1, Math.round(file.size / 1024))} KB · `}
                        {used
                          ? `${uses.faces.join(", ")} · used by ${uses.variables.join(", ")}`
                          : "not used"}
                      </span>
                    </span>
                    {!used && !error && (
                      <Button
                        type="button"
                        variant="secondary"
                        size="sm"
                        className={BUTTON}
                        aria-label={`Delete ${file.name}`}
                        onClick={() => setAsking(file)}
                      >
                        Delete
                      </Button>
                    )}
                  </li>
                );
              })}
            </ul>
          </>
        )}
        {asking && (
          <DeleteFontConfirm
            key={asking.id}
            name={asking.name}
            busy={busy}
            onCancel={() => setAsking(null)}
            onConfirm={() => void remove(asking)}
          />
        )}
      </div>
    </section>
  );
}

function DeleteFontConfirm({
  name,
  busy,
  onCancel,
  onConfirm,
}: {
  name: string;
  busy: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  const cancelRef = React.useRef<HTMLButtonElement>(null);
  const titleId = React.useId();
  const bodyId = React.useId();
  React.useEffect(() => {
    cancelRef.current?.focus();
  }, []);
  return (
    <div
      className="emvb-site-confirm"
      data-emvb-font-file-confirm=""
      role="alertdialog"
      aria-labelledby={titleId}
      aria-describedby={bodyId}
    >
      <p className="emvb-field-label" id={titleId}>
        Delete {name}?
      </p>
      <p className="emvb-helper" id={bodyId}>
        No font in the published or draft Site styles uses it. An older version of Site styles
        restored later loses this file. This can't be undone.
      </p>
      <div className="emvb-dialog-actions">
        <Button
          ref={cancelRef}
          type="button"
          variant="secondary"
          className={BUTTON}
          onClick={onCancel}
        >
          Cancel
        </Button>
        <Button
          type="button"
          variant="destructive"
          className={BUTTON}
          style={SOLID_DESTRUCTIVE}
          disabled={busy}
          onClick={onConfirm}
        >
          Delete file
        </Button>
      </div>
    </div>
  );
}
