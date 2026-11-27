# Work in the editor

This guide covers editing without a mouse, the Layers panel on large pages, how background fills
are remembered, and the editor's language.

## Keyboard shortcuts

Press the keyboard button in the top bar (named **Keyboard shortcuts**) to see every shortcut. On
a Mac, use Cmd where the list says Ctrl.

| Action | Keys |
| --- | --- |
| Command palette: insert, jump, apply a class, run an action | Ctrl+K |
| Move focus between regions | Tab, Shift+Tab |
| Next or previous element | ↓, ↑ |
| Select the first child or the parent | Enter, Shift+Enter |
| Clear the selection | Esc |
| Expand or collapse a row in Layers | →, ← |
| Rename a layer or a class chip | F2 |
| Move the element up or down | Alt+↑, Alt+↓ |
| Move the element out of its parent, or into the element above | Alt+←, Alt+→ |
| Duplicate | Ctrl+D |
| Copy or paste an element | Ctrl+C, Ctrl+V |
| Paste style | Ctrl+Shift+V |
| Delete | Delete or Backspace |
| Undo, redo | Ctrl+Z, Ctrl+Shift+Z or Ctrl+Y |
| Save draft | Ctrl+S |

## Edit without a mouse

1. Open **Layers** and Tab to the tree. The arrow keys move between rows, Home goes to the page
   and End to the last row.
2. Move the selected element with Alt and the arrow keys. Alt+→ puts it inside the element above
   it, and Alt+← takes it back out. Focus stays on the element's row.
3. Tab to the settings panel. Press Space or Enter on the **Style** tab, then on a section header
   such as **Size** to open it.
4. Type a value, such as a **Width** of 240, and press Enter. The canvas updates at once.
5. Press Ctrl+S to save the draft. Focus stays where it was.

A row's **···** menu opens with ↓. Inside it, the arrow keys, Home and End move between the
actions, and Esc closes it and returns to the button.

## Layers on large pages

Pages can hold up to 2,000 elements. When Layers has 200 rows or more, the panel draws
only the rows near the visible part of the list, plus a few above and below. Scrolling, the arrow
keys, Home and End still reach every row. See
[Performance on large pages](performance.md) for measured times.

## Background fills

In **Style → Background**, **Fill** can be **Color**, **Gradient**, **Image** or
**Video**. If you switch an element to another fill type, EmVB remembers the fill you had.
Switch back, and it returns, even after you selected other elements in between. Each element
keeps its own fills.
The memory lasts until you close the editor, and only the fill that is showing is saved.

## Editor language

The editor follows the EmDash admin's language. See
[Languages](languages.md#editor-language).
