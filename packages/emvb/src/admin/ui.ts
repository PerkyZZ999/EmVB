import type * as React from "react";

const solid = (color: string) =>
  ({
    "--kumo-button-emphasis-bg": color,
    "--kumo-button-emphasis-gradient-start": color,
    "--kumo-button-emphasis-gradient-end": color,
  }) as React.CSSProperties;

/**
 * Kumo paints emphasis buttons with a light gradient that leaves white text below AA. EmVB
 * flattens it to the solid fill (DESIGN.md, contrast override). Kumo lets `style` win.
 */
export const SOLID_PRIMARY = solid("var(--color-kumo-brand)");
export const SOLID_DESTRUCTIVE = solid("var(--text-color-kumo-danger)");

/** EmVB's compact control size: 28 px and a 6 px radius (DESIGN.md). Doubled to beat utilities. */
export const BUTTON = "emvb-btn";
export const FIELD = "emvb-field";

/**
 * Shared EmVB admin chrome (list pages, dialogs, setup states, conditions) plus compact
 * control sizing used inside the editor. Glass / elevation tokens match DESIGN.md and the
 * editor's mockup1 denser elevated look.
 */
export const UI_CSS = `
[data-emvb-page],
[data-emvb-dialog],
[data-emvb-panel="conditions"] {
  --emvb-control: 28px;
  --emvb-glass-blur: 6px;
  --emvb-glass: color-mix(in oklab, var(--color-kumo-base) 97%, transparent);
  --emvb-glass-strong: var(--color-kumo-base);
  --emvb-glass-elevated: color-mix(in oklab, var(--color-kumo-elevated) 98%, transparent);
  --emvb-elevation-s: 0 0 0 1px var(--color-kumo-hairline), 0 1px 2px var(--color-kumo-shadow-edge), 0 1px 3px var(--color-kumo-shadow-drop);
  --emvb-elevation-m: 0 0 0 1px var(--color-kumo-line), 0 2px 4px var(--color-kumo-shadow-edge), 0 8px 20px var(--color-kumo-shadow-drop);
}
.emvb-btn.emvb-btn { height: 28px; border-radius: 6px; }
.emvb-icon-btn.emvb-icon-btn { width: 28px; height: 28px; border-radius: 6px; }
.emvb-field.emvb-field { height: 28px; border-radius: 6px; }
.emvb-field.emvb-field input,
.emvb-field.emvb-field select,
.emvb-field.emvb-field textarea,
.emvb-field.emvb-field [data-slot="control"] {
  border-radius: 6px;
}
.emvb-mono { font-family: var(--font-mono); }
/* W-763: helpers quote what was typed; a long value with no spaces ran off the panel. */
.emvb-helper { margin: 0; font-size: 12px; line-height: 16px; color: var(--text-color-kumo-subtle); overflow-wrap: anywhere; }
.emvb-helper a { color: var(--text-color-kumo-default); text-decoration: underline; text-underline-offset: 2px; }
.emvb-required-notice { margin-top: 4px; }
.emvb-required-notice__list { margin: 6px 0 0; padding: 0; list-style: none; display: grid; gap: 6px; font-size: 12px; line-height: 16px; }
.emvb-required-notice__list > li { padding-inline-start: 10px; border-inline-start: 2px solid currentColor; }
.emvb-required-notice__list strong { font-weight: 600; }
.emvb-required-notice__hint { display: block; margin-top: 8px; font-size: 12px; line-height: 16px; opacity: 0.85; }
.emvb-inline-error { display: flex; gap: 4px; align-items: flex-start; margin: 0; font-size: 12px; line-height: 16px; color: var(--text-color-kumo-danger); }
.emvb-status {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  height: 20px;
  padding: 0 8px;
  border-radius: 9999px;
  font-size: 12px;
  line-height: 16px;
  background: var(--emvb-glass-strong, var(--color-kumo-base));
  box-shadow: inset 0 0 0 1px var(--color-kumo-hairline);
  white-space: nowrap;
}
.emvb-status-dot { width: 8px; height: 8px; border-radius: 9999px; background: var(--text-color-kumo-subtle); }
.emvb-status[data-status="published"] .emvb-status-dot { background: var(--color-kumo-success); }
.emvb-status[data-status="changed"] .emvb-status-dot { background: var(--color-kumo-warning, #d97706); }
.emvb-status[data-status="scheduled"] .emvb-status-dot { background: var(--color-kumo-info, #2563eb); }

/* List / setup pages */
.emvb-pages { display: flex; flex-direction: column; gap: 16px; }
.emvb-list-loading { min-height: 200px; }
.emvb-loading-status { margin: 0; padding: 24px 0; text-align: center; }
.emvb-list-skeleton-rows { display: grid; gap: 14px; }
.emvb-list-skeleton-row { display: grid; grid-template-columns: minmax(0, 2fr) repeat(2, minmax(0, 1fr)); gap: 16px; align-items: center; }
.emvb-list-skeleton-title { display: grid; gap: 4px; }
.emvb-list-loading .skeleton-line { background: var(--color-kumo-tint); }
.emvb-list-header { display: flex; align-items: center; justify-content: space-between; gap: 12px; }
.emvb-list-search { max-width: 320px; margin: 12px 0; }
.emvb-bulk-bar { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; margin: 0 0 12px; }
.emvb-bulk-count { font-weight: 600; margin-inline-end: 4px; }
.emvb-bulk-bar [data-emvb-bulk-status] { flex-basis: 100%; margin: 0; display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
.emvb-surface-card[data-emvb-list] .emvb-row-select { width: 48px; padding-inline-end: 0; }
.emvb-row-found { margin-top: 2px; font-size: 12px; color: var(--text-color-kumo-subtle, inherit); overflow-wrap: anywhere; }
.emvb-page-title { margin: 0; font-size: 24px; line-height: 1.25; font-weight: 600; color: var(--text-color-kumo-default); }
.emvb-row-title { color: var(--text-color-kumo-default); font-size: 14px; line-height: 20px; font-weight: 600; text-decoration: none; }
.emvb-row-title:hover { text-decoration: underline; text-underline-offset: 2px; }
.emvb-row-title:focus-visible { outline: 2px solid var(--color-kumo-brand); outline-offset: 2px; border-radius: 4px; }
.emvb-row-slug { font-family: var(--font-mono); font-size: 12px; line-height: 16px; color: var(--text-color-kumo-subtle); }
/* W-209: a long unbroken title or slug wraps instead of pushing Status and Last edited out of the card. */
.emvb-row-title, .emvb-row-slug { overflow-wrap: anywhere; }
/* UX-018: on narrow admin widths the short columns keep one line and the title keeps a readable
   width; the card scrolls sideways before anything breaks mid-word or mid-date. */
/* W-978: the title column wraps and keeps a minimum width; it follows the tick-box column. */
.emvb-surface-card[data-emvb-list] :is(th, td):not(:first-child):not(:has(> .emvb-row-title)) { white-space: nowrap; }
.emvb-surface-card[data-emvb-list] td:has(> .emvb-row-title) { min-width: 180px; }
.emvb-tabular { font-variant-numeric: tabular-nums; color: var(--text-color-kumo-subtle); font-size: 13px; }

/* Elevated EmVB-owned card chrome (lists, empty/setup shells) — not host sidebar/header */
.emvb-surface-card {
  display: flex;
  flex-direction: column;
  gap: 12px;
  padding: 16px;
  border-radius: 6px;
  background: var(--emvb-glass-strong, var(--color-kumo-base));
  -webkit-backdrop-filter: blur(var(--emvb-glass-blur, 6px));
  backdrop-filter: blur(var(--emvb-glass-blur, 6px));
  box-shadow: var(--emvb-elevation-s);
}
/* Live MCP test: the AI agents page reads as cards with clear headings, not bare browser defaults. */
.emvb-agents { max-width: 960px; }
.emvb-agents-header { display: flex; align-items: flex-start; justify-content: space-between; gap: 16px; }
.emvb-agents-save { min-height: 16px; margin: 0; }
.emvb-agents-header p { margin: 4px 0 0; font-size: 14px; line-height: 20px; color: var(--text-color-kumo-subtle); }
.emvb-agents-status { display: inline-flex; flex: none; align-items: center; gap: 6px; margin-top: 6px; padding: 2px 10px; border: 1px solid var(--color-kumo-line); border-radius: 999px; background: var(--color-kumo-base); color: var(--text-color-kumo-default); font-size: 12px; line-height: 20px; font-weight: 600; }
.emvb-agents-status > span { width: 8px; height: 8px; border-radius: 999px; background: var(--text-color-kumo-subtle); }
.emvb-agents-status[data-on="true"] > span { background: var(--text-color-kumo-success); }
.emvb-agents-section { gap: 16px; padding: 20px; }
.emvb-data-confirm { display: flex; flex-direction: column; gap: 8px; padding: 12px; border: 1px solid var(--color-kumo-hairline); border-radius: 8px; }
.emvb-data-confirm ul { margin: 0; padding-inline-start: 20px; }
.emvb-agents-head { display: flex; align-items: flex-start; gap: 12px; }
.emvb-agents-icon { display: grid; flex: none; place-items: center; width: 36px; height: 36px; border-radius: 10px; background: var(--color-kumo-tint); color: var(--text-color-kumo-default); }
.emvb-agents-section h2 { margin: 0; font-size: 16px; line-height: 24px; font-weight: 600; color: var(--text-color-kumo-default); }
.emvb-agents-snippet-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; min-height: 28px; }
.emvb-sr-only { position: absolute; width: 1px; height: 1px; padding: 0; margin: -1px; overflow: hidden; clip: rect(0, 0, 0, 0); white-space: nowrap; border: 0; }
.emvb-agents-section h3 { display: flex; align-items: center; gap: 6px; margin: 0; font-size: 13px; line-height: 20px; font-weight: 600; color: var(--text-color-kumo-default); }
.emvb-agents-section p { margin: 0; font-size: 14px; line-height: 20px; color: var(--text-color-kumo-subtle); }
/* W-932: setup checklist */
.emvb-agents-steps { display: grid; gap: 12px; margin: 0; padding: 0; list-style: none; }
.emvb-agents-steps li { display: flex; align-items: flex-start; gap: 10px; }
.emvb-agents-step-icon { display: inline-flex; flex: none; margin-block-start: 1px; color: var(--text-color-kumo-subtle); }
.emvb-agents-steps li[data-state="done"] .emvb-agents-step-icon { color: var(--text-color-kumo-success, var(--color-kumo-brand)); }
.emvb-agents-steps li[data-state="todo"] .emvb-agents-step-icon { color: var(--text-color-kumo-warning, var(--text-color-kumo-default)); }
.emvb-agents-section code { padding: 1px 5px; border-radius: 4px; background: var(--color-kumo-tint); font-family: var(--font-mono); font-size: 12px; }
.emvb-agents-option { display: grid; gap: 4px; padding-top: 16px; border-top: 1px solid var(--color-kumo-line); }
.emvb-agents-option > p { padding-inline-start: 44px; font-size: 13px; }
.emvb-agents-field { display: grid; gap: 6px; }
.emvb-agents-snippets { display: grid; grid-template-columns: repeat(auto-fit, minmax(300px, 1fr)); gap: 12px; }
.emvb-agents-snippet { display: grid; align-content: start; gap: 8px; min-width: 0; padding: 12px; border: 1px solid var(--color-kumo-line); border-radius: 8px; }
.emvb-agents-section pre { margin: 0; padding: 12px; overflow-x: auto; border-radius: 6px; background: var(--color-kumo-tint); font-family: var(--font-mono); font-size: 12px; line-height: 18px; }
.emvb-agents-section pre:focus-visible { outline: 2px solid var(--color-kumo-brand); outline-offset: 2px; }
.emvb-agents-table { overflow-x: auto; margin-inline: -20px; margin-bottom: -20px; border-top: 1px solid var(--color-kumo-line); }
.emvb-agents-table table { width: 100%; }
.emvb-agents-when { color: var(--text-color-kumo-subtle); font-variant-numeric: tabular-nums; white-space: nowrap; }
.emvb-agents-who { display: inline-flex; align-items: center; gap: 8px; white-space: nowrap; }
.emvb-agents-link { display: inline-flex; align-items: center; gap: 4px; color: var(--text-color-kumo-link, var(--text-color-kumo-brand)); font-weight: 500; white-space: nowrap; }
.emvb-agents-link:hover { text-decoration: underline; }
.emvb-agents-link:focus-visible { outline: 2px solid var(--color-kumo-brand); outline-offset: 2px; border-radius: 4px; }
.emvb-timeline-agent { display: inline-flex; flex: none; align-items: center; gap: 3px; padding: 1px 7px 1px 5px; border: 1px solid var(--color-kumo-line); border-radius: 999px; background: var(--color-kumo-base); color: var(--text-color-kumo-default); font-size: 11px; line-height: 16px; font-weight: 600; }
.emvb-surface-card[data-emvb-list] { gap: 0; padding: 0; overflow: hidden; overflow-x: auto; }
.emvb-surface-card[data-emvb-list] table { width: 100%; }
/* UX-054: the whole row opens the page: the title link stretches over its row,
   and the row tints on hover, so a click on the status or date isn't lost. */
.emvb-surface-card[data-emvb-list] tbody tr { position: relative; }
.emvb-surface-card[data-emvb-list] tbody tr:hover { background: var(--color-kumo-tint); }
.emvb-surface-card[data-emvb-list] tbody tr:hover .emvb-row-title { text-decoration: underline; text-underline-offset: 2px; }
.emvb-surface-card[data-emvb-list] .emvb-row-title::after { content: ""; position: absolute; inset: 0; }
/* W-978: the row's tick box sits above the stretched title link, so it can be clicked. */
.emvb-surface-card[data-emvb-list] .emvb-row-select > * { position: relative; z-index: 1; }
.emvb-surface-card .emvb-empty-shell,
.emvb-empty-shell {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 8px;
  min-height: 200px;
  padding: 24px 16px;
  text-align: center;
}

/* Theme Builder type filters — underline tabs (same recipe as editor tabs) */
.emvb-theme-filters {
  display: flex;
  gap: 0;
  width: fit-content;
  max-width: 100%;
  min-height: 28px;
  margin: 0;
  padding: 0;
  overflow-x: auto;
  scrollbar-width: thin;
  border-bottom: 1px solid var(--color-kumo-hairline);
}
.emvb-theme-filter {
  height: 28px;
  min-height: 28px;
  padding: 0 12px 2px;
  border: 0;
  border-radius: 0;
  background: transparent;
  color: var(--text-color-kumo-subtle);
  font: inherit;
  font-size: 13px;
  line-height: 18px;
  font-weight: 400;
  cursor: pointer;
}
.emvb-theme-filter[data-active="true"],
.emvb-theme-filter[aria-selected="true"] {
  color: var(--text-color-kumo-default);
  font-weight: 600;
  box-shadow: inset 0 -2px 0 0 var(--color-kumo-brand);
}
.emvb-theme-filter { flex: none; white-space: nowrap; }
.emvb-theme-filter-count { margin-left: 6px; color: var(--text-color-kumo-subtle); font-weight: 400; }
.emvb-theme-filter:hover { color: var(--text-color-kumo-default); }
.emvb-theme-filter:focus-visible { outline: 2px solid var(--color-kumo-brand); outline-offset: 2px; }
/* UX-038: a row that scrolls fades at the edge that has more tabs, so hidden filters aren't
   mistaken for none. The fade follows the row's own scroll; a row that fits has no timeline. */
@property --emvb-fade-start { syntax: "<length>"; inherits: false; initial-value: 0px; }
@property --emvb-fade-end { syntax: "<length>"; inherits: false; initial-value: 0px; }
@keyframes emvb-edge-fade {
  0% { --emvb-fade-start: 0px; --emvb-fade-end: 32px; }
  8% { --emvb-fade-start: 32px; }
  92% { --emvb-fade-end: 32px; }
  100% { --emvb-fade-start: 32px; --emvb-fade-end: 0px; }
}
@supports (animation-timeline: scroll()) {
  .emvb-theme-filters {
    animation: emvb-edge-fade linear both;
    animation-timeline: scroll(self inline);
    mask-image: linear-gradient(to right, transparent, #000 var(--emvb-fade-start), #000 calc(100% - var(--emvb-fade-end)), transparent);
  }
}
/* W-863: without scroll timelines (Firefox, older Safari) the row's data-more-* hints fade it. */
@supports not (animation-timeline: scroll()) {
  .emvb-theme-filters[data-more-start] { --emvb-fade-start: 32px; }
  .emvb-theme-filters[data-more-end] { --emvb-fade-end: 32px; }
  .emvb-theme-filters[data-more-start],
  .emvb-theme-filters[data-more-end] {
    mask-image: linear-gradient(to right, transparent, #000 var(--emvb-fade-start), #000 calc(100% - var(--emvb-fade-end)), transparent);
  }
}

/* EmVB-owned dialog body (Kumo Dialog keeps host radius/shadow) */
/* A long dialog (Import from Elementor with its report and options) scrolls inside the screen,
   with its actions kept in view at the bottom. */
.emvb-dialog { display: flex; flex-direction: column; gap: 10px; max-height: calc(100dvh - 96px); overflow-y: auto; overscroll-behavior: contain; margin: -4px; padding: 4px; }
.emvb-dialog-actions { display: flex; flex-wrap: wrap; justify-content: flex-end; gap: 8px; position: sticky; bottom: 0; padding-top: 8px; background: var(--color-kumo-base); }
/* UX-023: selects in EmVB dialogs line up with the full-width fields under them. */
.emvb-dialog .emvb-field { width: 100%; }
.emvb-create-fields { display: flex; flex-direction: column; gap: 10px; min-width: 0; margin: 0; padding: 0; border: 0; }
.emvb-create-status { min-height: 18px; }
/* W-945: Import from Elementor. The JSON box keeps its rows; the report scrolls on its own. */
.emvb-export-fields { display: flex; flex-direction: column; gap: 12px; margin-top: 12px; }
.emvb-import-source { display: flex; flex-direction: column; gap: 8px; min-width: 0; }
.emvb-import-row { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; min-width: 0; }
.emvb-import-label { font-size: 14px; font-weight: 500; color: var(--text-color-kumo-default); }
.emvb-marks { display: grid; gap: 6px; min-width: 0; }
.emvb-marks-bar { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; }
.emvb-marks-color { display: inline-flex; align-items: center; gap: 6px; }
.emvb-marks-color input { inline-size: 32px; block-size: 32px; padding: 0; border: 1px solid var(--color-kumo-line); border-radius: 6px; background: transparent; }
.emvb-marks-link { display: grid; gap: 6px; }
.emvb-marks-list { display: grid; gap: 4px; margin: 0; padding: 0; list-style: none; }
.emvb-marks-list li { display: flex; align-items: center; justify-content: space-between; gap: 6px; min-width: 0; overflow-wrap: anywhere; font-size: 13px; }
.emvb-import-links { display: grid; gap: 8px; min-width: 0; margin: 0; padding: 0; border: 0; }
.emvb-import-links > legend { padding: 0; margin-bottom: 4px; }
.emvb-dialog .emvb-field.emvb-import-json {
  height: auto; min-height: 84px; padding: 8px; resize: vertical;
  font-family: var(--font-mono); font-size: 12px; line-height: 1.4;
}
.emvb-import-report {
  max-height: 220px; overflow: auto; overscroll-behavior: contain;
  display: flex; flex-direction: column; gap: 6px;
  padding: 8px 10px; border-radius: 6px; box-shadow: var(--emvb-elevation-s);
  font-size: 13px; line-height: 1.35; color: var(--text-color-kumo-default);
}
.emvb-import-report:focus-visible { outline: 2px solid var(--color-kumo-brand, currentColor); outline-offset: 2px; }
.emvb-import-report summary { cursor: pointer; font-weight: 600; }
.emvb-import-report ul { margin: 4px 0 0; padding-inline-start: 18px; display: flex; flex-direction: column; gap: 2px; }
.emvb-import-report li { overflow-wrap: anywhere; }
.emvb-import-summary { font-weight: 600; }
.emvb-import-forms {
  display: flex; flex-direction: column; gap: 6px; padding: 8px 10px; border-radius: 6px;
  border-inline-start: 3px solid var(--color-kumo-warning, #b7791f); box-shadow: var(--emvb-elevation-s);
  font-size: 13px; line-height: 1.35; color: var(--text-color-kumo-default);
}
.emvb-import-forms ul { margin: 0; padding-inline-start: 18px; display: flex; flex-direction: column; gap: 2px; }
.emvb-import-forms li { overflow-wrap: anywhere; }
.emvb-list-actions { display: flex; flex-wrap: wrap; justify-content: flex-end; gap: 8px; }
/* UX-090: 16 px so the title stands above the 14 px field labels under it. */
.emvb-dialog :is(h2, [data-slot="title"]) {
  margin: 0;
  font-size: 16px;
  line-height: 22px;
  font-weight: 600;
  color: var(--text-color-kumo-default);
}
.emvb-dialog :is(p, [data-slot="description"]) {
  margin: 0;
  font-size: 13px;
  line-height: 1.35;
  color: var(--text-color-kumo-subtle);
}

/* Popup triggers (W-087): one elevated card per trigger, settings under its type */
.emvb-triggers { display: flex; flex-direction: column; gap: 8px; }
.emvb-triggers > .emvb-section-label:not(:first-child) { margin-top: 12px; }
.emvb-triggers > .emvb-section-label + .emvb-helper { margin-top: -4px; }
.emvb-trigger-list { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 8px; }
.emvb-trigger-row {
  display: flex; flex-direction: column; gap: 8px; padding: 8px; border-radius: 6px;
  background: var(--emvb-glass-elevated, var(--color-kumo-elevated)); box-shadow: var(--emvb-elevation-s);
}
.emvb-trigger-head { display: flex; align-items: flex-end; gap: 4px; }
.emvb-trigger-head > :first-child { flex: 1 1 auto; min-width: 0; }
/* Accordion items and Tabs panels as a list (W-130) */
.emvb-item-list { display: flex; flex-direction: column; gap: 8px; }
.emvb-item-row {
  display: flex; flex-direction: column; gap: 4px; padding: 8px; border-radius: 6px;
  background: var(--emvb-glass-elevated, var(--color-kumo-elevated)); box-shadow: var(--emvb-elevation-s);
}
.emvb-item-actions { display: flex; justify-content: flex-end; gap: 2px; }
.emvb-device-fieldset { display: flex; flex-wrap: wrap; gap: 4px 16px; min-width: 0; margin: 0; padding: 0; border: 0; }
.emvb-device-fieldset > legend { float: left; width: 100%; padding: 0; }
.emvb-device-fieldset > .emvb-helper { width: 100%; margin: 0; }
.emvb-device-option { display: inline-flex; align-items: center; gap: 6px; min-height: 28px; font-size: 13px; cursor: pointer; }
.emvb-device-option input { width: 16px; height: 16px; margin: 0; accent-color: var(--color-kumo-brand); }
/* UX-027: every native checkbox and radio EmVB draws takes the accent, not the OS blue. */
:is([data-emvb-editor], [data-emvb-page]) input:is([type="checkbox"], [type="radio"]) { accent-color: var(--color-kumo-brand); }
.emvb-device-option input:focus-visible { outline: 2px solid var(--color-kumo-brand); outline-offset: 2px; }

/* Conditions editor (theme-part settings) */
.emvb-section-label {
  margin: 4px 0 0;
  font-size: 13px;
  font-weight: 600;
  line-height: 1.2;
  color: var(--text-color-kumo-default);
}
.emvb-condition-list {
  list-style: none;
  margin: 8px 0 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.emvb-condition-row {
  display: grid;
  grid-template-columns: 96px minmax(0, 1fr) 28px;
  gap: 6px;
  align-items: center;
  padding: 6px;
  border-radius: 6px;
  background: var(--emvb-glass-strong, var(--color-kumo-base));
  box-shadow: var(--emvb-elevation-s);
}
.emvb-panel-select { display: block; min-width: 0; }
.emvb-panel-select .emvb-field { width: 100%; min-width: 0; }
.emvb-condition-actions { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 8px; }

@media (prefers-reduced-motion: reduce) {
  [data-emvb-editor] *, [data-emvb-page] * { transition: none !important; animation: none !important; }
  /* Kumo portals sit outside the editor/page roots; a dialog body identifies EmVB ownership. */
  [data-base-ui-portal]:has([data-emvb-dialog]),
  [data-base-ui-portal]:has([data-emvb-dialog]) *,
  [data-base-ui-portal]:has([data-emvb-dialog])::before,
  [data-base-ui-portal]:has([data-emvb-dialog])::after,
  [data-base-ui-portal]:has([data-emvb-dialog]) *::before,
  [data-base-ui-portal]:has([data-emvb-dialog]) *::after {
    transition: none !important;
    animation: none !important;
  }
  .emvb-list-loading .skeleton-line::after { animation: none !important; }
  [data-emvb-toasts],
  [data-emvb-toasts] *,
  [data-emvb-toasts]::before,
  [data-emvb-toasts]::after,
  [data-emvb-toasts] *::before,
  [data-emvb-toasts] *::after {
    transition: none !important;
    animation: none !important;
  }
}
@media (prefers-reduced-transparency: reduce) {
  .emvb-status,
  .emvb-surface-card,
  .emvb-condition-row {
    background: var(--color-kumo-base);
    -webkit-backdrop-filter: none;
    backdrop-filter: none;
  }
}
`;
