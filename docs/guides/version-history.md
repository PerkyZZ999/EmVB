# Version history and undo

Each save of a page or theme part keeps a version. The version timeline shows them, compares any
two, restores a whole version or one section, and gives a version a name. Since 1.5, recent undo
steps also survive closing the editor, and you can compare draft Site styles with the published
ones before you publish them. Since 1.6, earlier Site styles can be previewed and restored too.

## Open the timeline

In the editor's top bar, press the clock button (named **Version timeline**). The list on the left
shows each saved version, newest first, with its time and its name if it has one. A version an AI
agent saved has an **Agent** badge. Choose **All**, **People** or **Agents** to filter the list.

## Compare versions

Pick a version in the list. Two read-only previews sit side by side: the saved version on the left
and, by default, the current page on the right. Elements that were added, removed or changed are
outlined, and the list under the previews names each change (**Added since**, **Removed since**,
**Changed**, **Moved**).

To compare two saved versions, choose another one under **Compare with**. Choose **Current page**
to go back to comparing with the page as it is now. Comparing never changes the page.

## Restore

Restore actions show when you compare a version with the current page:

- **Restore this section** next to a changed or removed section puts back that section only.
- **Restore page styles** puts back the page's own styles, classes and settings from that
  version, without touching its sections.
- **Restore this whole version** replaces the page with that version.

Restoring changes the page in the editor. Undo takes it back, and nothing is saved until you save.

On EmDash 1.4, a page's state when it was created isn't kept as a version, so the oldest version you
can restore is its first save. EmDash 1.5 and later also keep the created state.

## Name a version

Compare a version with the current page, type a **Version name** (up to 80 characters) and press
**Save name**. The name shows in the list and in the **Compare with** picker. To remove a name,
clear the field and press **Save name**. Names are shared: every editor sees them. Naming a version
doesn't change the page.

## Undo after reopening the editor

When you save a page or theme part, EmVB keeps your last 12 undo and redo steps for your account.
Reopen the same page later, and Undo and Redo pick up where you left off.

- The steps are yours. Another editor who opens the page starts with an empty history.
- They come back only if the page is still at the version you saved. If someone else saves the
  page after you, the editor starts with a fresh history.
- The steps share a size limit, so a large page keeps fewer than 12.
- Deleting the page for good (emptying it from the trash) removes its saved steps and version
  names. A page in the trash keeps them, so restoring it brings them back.
- **Edit with EmVB** on an entry in your own collection doesn't keep undo steps between sessions,
  because the entry's own Save stores the layout.

## Compare Site styles before publishing

Site style changes wait as a draft until you press **Publish styles**. While the draft has
unpublished changes, the Site styles drawer shows **Compare styles**. It opens the page you are
editing twice, side by side: **Published styles** and **Draft styles**. Use it to check how a new
colour, font or class looks on a real page before it reaches every page on the site. Comparing
changes nothing.

## Restore earlier Site styles

EmVB keeps the last 50 Site styles drafts and publishes. In the Site styles drawer, press
**History**. The list shows each one with its time, whether it was a draft or a publish, and who
saved it (an AI agent's saves name the person whose token it used). Choose one to preview it on
the page you are editing, beside the **Current draft styles**, with what restoring would change
listed below.

**Restore as draft** makes it the Site styles draft. Nothing is published: the drawer then shows
**Publish styles**, and you publish as usual. The draft it replaced stays in the history, so you
can restore that one again. Anyone who can edit Site styles (editors and admins) can use the
history.
