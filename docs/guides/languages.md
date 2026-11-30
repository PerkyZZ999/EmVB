# Languages

EmVB pages follow EmDash's translations: each language of a page is its own entry with its own
layout, linked to the others. Turn on languages with Astro's `i18n` setting; see the install
guide's [Languages section](install-in-a-host-site.md#languages-optional) for the route setup.

## Editor language

The editor follows EmDash admin's language. When the admin is in French, all of EmVB's admin is in
French: the editor's panels, settings, dialogs, messages and screen-reader announcements, Site
styles, the image editor, and the Visual pages, Theme Builder, AI agents and Collections pages with
their import and export dialogs. Three things keep their own words: what you typed (page titles,
class and variable names), the names and settings of elements that come from an extension, and
the default text a new element starts with. The language of the page content comes from the entry
you open.

## Translate a page

Open the page in the editor. With nothing selected, **Page settings → Languages** lists the site's
languages:

- **This page** marks the language you are editing.
- **Open** goes to an existing translation.
- **Translate** makes a draft in that language with a copy of this page's layout, linked to this
  page, and opens it. Change the words; links, images and form field names stay as they are.

With **Ask my agent to translate the new page** ticked, Translate also sends your agent a request
naming both languages. Review its proposal in the new page's Agent tab
([Co-design](co-design.md)).

## What visitors see

A page shows in the visitor's language when it has a published translation. Otherwise EmDash
shows the next language in its fallback chain, and your route can say so (`fallbackLocale`).

## Language switcher

Add the **Language switcher** element (Add → Content) to a page, or to a header or footer theme
part. It links the page's other published languages, each in its own name ("Français", "English")
with `hreflang`; the language being shown is marked as the current page. Drafts are never linked,
and a page with only one published language shows nothing. Its **Label** names the navigation for
screen readers (default "Languages").

Theme parts (header, footer, popups) are shared by every language for now.

## Right-to-left languages

A page or element whose direction is right to left (the site's direction in Site styles, or an
element's own **Direction** in Advanced) mirrors arrow, chevron, caret and angle icons that point
left or right, so a "Next" arrow still points forward. Other icons stay as they are.
