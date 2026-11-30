import * as React from "react";
import { Dialog } from "@cloudflare/kumo";
import { keyCombos, SHORTCUTS } from "./shortcuts.ts";
import { DialogCloseButton } from "./DialogCloseButton.tsx";
import { editorText } from "./editor-language.ts";

/** A key's name on the French keyboard (Maj, Entrée…); the catalog says "Shift key". */
const keyName = (key: string) => {
  const name = editorText(`${key} key`);
  return name === `${key} key` ? key : name;
};

export function ShortcutsDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog size="base" className="p-6">
        <div className="emvb-dialog" data-emvb-dialog="shortcuts">
          <Dialog.Title>{editorText("Keyboard shortcuts")}</Dialog.Title>
          <table className="emvb-shortcuts">
            <tbody>
              {SHORTCUTS.map(({ action, keys }) => (
                <tr key={action}>
                  <td>{editorText(action)}</td>
                  {/* W-864: key boxes, as the command palette's tips; the text still reads "Ctrl/Cmd+K". */}
                  <td>
                    {keyCombos(keys).map(({ before, keys: combo }, i) => (
                      <React.Fragment key={i}>
                        {editorText(before)}
                        {combo.map((key, k) => (
                          <React.Fragment key={k}>
                            {k > 0 ? "+" : null}
                            <kbd>{keyName(key)}</kbd>
                          </React.Fragment>
                        ))}
                      </React.Fragment>
                    ))}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="emvb-helper">
            {editorText(
              "Shortcuts don't fire while a text field has focus, except Ctrl/Cmd+S and Ctrl/Cmd+K. In a dialog, only Ctrl/Cmd+S fires.",
            )}
          </p>
          <div className="emvb-dialog-actions">
            <DialogCloseButton>{editorText("Close")}</DialogCloseButton>
          </div>
        </div>
      </Dialog>
    </Dialog.Root>
  );
}
