import { editorLocale, editorMessage, editorText } from "./editor-language.ts";
import { Button, Dialog, Input } from "@cloudflare/kumo";
import { RobotIcon, SquaresFourIcon, UserIcon, type Icon } from "@phosphor-icons/react";
import * as React from "react";
import {
  canvasStyleUrls,
  diffElementIds,
  diffSections,
  escapeAttr,
  renderPage,
  restoreSection,
  validateLayout,
  type DesignSystem,
  type Layout,
  type SectionChange,
} from "../../core/index.ts";
import { utcIso } from "../../core/utc-time.ts";
import { ApiError, requestJson, type Fetcher } from "../api.ts";
import { MAX_VERSION_NAME_LENGTH, PLUGIN_ID } from "../../constants.ts";
import { elementName } from "./element-chrome.ts";
import { BUTTON } from "../ui.ts";
import { editedNounOf, type EditedNoun } from "./edited-noun.ts";
import { DialogCloseButton } from "./DialogCloseButton.tsx";
import { inertLinks } from "./inert-links.ts";
import { PanelSelect } from "./panels/settings/PanelSelect.tsx";

type RevisionItem = {
  id: string;
  createdAt: string;
  authorId?: string | null;
  data?: Record<string, unknown>;
};

type TimelineVersion = {
  id: string;
  at: string;
  layout: Layout | null;
  /** Set when an AI agent saved this version (W-460). */
  agent?: { tool: string; summary: string };
};

type AgentVersion = { revisionId: string; tool: string; summary: string };

/** Which versions an agent saved; none when the site has no agent log (older EmVB). */
const agentVersions = (fetcher: Fetcher, entryId: string) =>
  requestJson<{ versions: AgentVersion[] }>(
    fetcher,
    `/_emdash/api/plugins/${PLUGIN_ID}/agents/page`,
    {
      method: "POST",
      body: { pageId: entryId },
    },
  ).then(
    (body) => new Map((body.versions ?? []).map((v) => [v.revisionId, v])),
    () => new Map<string, AgentVersion>(),
  );

const versionNames = (fetcher: Fetcher, collection: string, id: string, items: RevisionItem[]) =>
  requestJson<{ names?: { revisionId: string; name: string }[] }>(
    fetcher,
    `/_emdash/api/plugins/${PLUGIN_ID}/editor/version-names`,
    {
      method: "POST",
      body: { target: { collection, id }, revisionIds: items.map((item) => item.id) },
    },
  ).then(
    ({ names }) =>
      names ? new Map(names.map(({ revisionId, name }) => [revisionId, name])) : null,
    () => null,
  );

type Who = "all" | "people" | "agents";
const WHO_LABELS: Record<Who, string> = { all: "All", people: "People", agents: "Agents" };
const WHO_ICONS: Record<Who, Icon> = { all: SquaresFourIcon, people: UserIcon, agents: RobotIcon };

/** A revision's layout, or null when it has none or it doesn't validate (W-315). */
export function revisionLayout(data: Record<string, unknown> | undefined): Layout | null {
  let raw: unknown = data?.["layout"];
  if (typeof raw === "string") {
    try {
      raw = JSON.parse(raw) as unknown;
    } catch {
      return null;
    }
  }
  if (!raw || typeof raw !== "object") return null;
  const result = validateLayout(raw);
  return result.ok ? result.layout : null;
}

/** A host without EmDash revisions for this collection answers 404. */
export const noRevisions = (noun: EditedNoun) =>
  editorText(
    "This site doesn't keep saved versions of this {noun}, so there's no timeline to show.",
    {
      noun: editorText(noun),
    },
  );

function useRevisions(fetcher: Fetcher, collection: string, entryId: string, open: boolean) {
  const [state, setState] = React.useState<
    | { kind: "loading" }
    | { kind: "error"; message: string; retry?: () => void }
    | { kind: "ready"; versions: TimelineVersion[]; names: ReadonlyMap<string, string> | null }
  >({ kind: "loading" });
  const [attempt, setAttempt] = React.useState(0);
  React.useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setState({ kind: "loading" });
    requestJson<{ items?: RevisionItem[] }>(
      fetcher,
      `/_emdash/api/content/${encodeURIComponent(collection)}/${encodeURIComponent(entryId)}/revisions?limit=50`,
    )
      .then(async (body) => {
        const [names, agents] = await Promise.all([
          versionNames(fetcher, collection, entryId, body?.items ?? []),
          agentVersions(fetcher, entryId),
        ]);
        return { body, agents, names };
      })
      .then(({ body, agents, names }) => {
        if (cancelled) return;
        const versions = (body?.items ?? [])
          .map((item): TimelineVersion => {
            const agent = agents.get(item.id);
            const version: TimelineVersion = {
              id: item.id,
              at: utcIso(item.createdAt),
              layout: revisionLayout(item.data),
            };
            if (agent) version.agent = { tool: agent.tool, summary: agent.summary };
            return version;
          })
          // W-768: saves in the same second tie on the time; revision ids are ULIDs, so they settle it.
          .toSorted((a, b) => (a.at === b.at ? (a.id < b.id ? 1 : -1) : a.at < b.at ? 1 : -1));
        setState({ kind: "ready", versions, names });
      })
      .catch((error: unknown) => {
        if (cancelled) return;
        // UX-014: a host without revisions won't change on a retry; a failed request might.
        if (error instanceof ApiError && error.status === 404) {
          setState({ kind: "error", message: noRevisions(editedNounOf(collection)) });
          return;
        }
        setState({
          kind: "error",
          message: editorText("Couldn't load versions: {reason}", {
            reason: error instanceof Error ? error.message : String(error),
          }),
          retry: () => setAttempt((n) => n + 1),
        });
      });
    return () => {
      cancelled = true;
    };
  }, [fetcher, collection, entryId, open, attempt]);
  const setVersionName = (id: string, name: string) => {
    setState((current) => {
      if (current.kind !== "ready" || !current.names) return current;
      const names = new Map(current.names);
      if (name) names.set(id, name);
      else names.delete(id);
      return { ...current, names };
    });
  };
  return { revisions: state, setVersionName };
}

const KIND_LABELS: Record<SectionChange["kind"], string> = {
  added: "Added since",
  removed: "Removed since",
  changed: "Changed",
  moved: "Moved",
  same: "Unchanged",
};

const DIFF_CSS = {
  added: "outline:3px solid #16a34a;outline-offset:-3px",
  removed: "outline:3px solid #dc2626;outline-offset:-3px",
  changed: "outline:3px solid #d97706;outline-offset:-3px",
};
const CURRENT_VERSION = "current";

const when = (iso: string) => {
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? iso : date.toLocaleString(editorLocale());
};

/** A version's day and time on two short lines, so the list doesn't wrap mid-time (W-477). */
const whenParts = (iso: string) => {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return { day: iso, time: "" };
  return {
    day: date.toLocaleDateString(editorLocale(), {
      month: "short",
      day: "numeric",
      year: "numeric",
    }),
    time: date.toLocaleTimeString(editorLocale(), {
      hour: "numeric",
      minute: "2-digit",
      second: "2-digit",
    }),
  };
};

/** A small, script-free picture of one version with its changed sections outlined (W-315). */
function Snapshot({
  layout,
  design,
  ids,
  title,
  canvasStyles = [],
}: {
  layout: Layout;
  design: DesignSystem;
  ids: Partial<Record<"added" | "removed" | "changed", string[]>>;
  title: string;
  /** Host stylesheets, before EmVB's CSS, the same order as the canvas (W-351). */
  canvasStyles?: readonly string[];
}) {
  const doc = React.useMemo(() => {
    const { html, css } = renderPage(layout, design, { mode: "editor" });
    const outline = (Object.entries(ids) as [keyof typeof DIFF_CSS, string[]][])
      .flatMap(([kind, list]) => list.map((id) => `[data-emvb-id="${id}"]{${DIFF_CSS[kind]}}`))
      .join("");
    const links = canvasStyleUrls([...canvasStyles])
      .map((href) => `<link rel="stylesheet" href="${escapeAttr(href)}" data-emvb-canvas-style="">`)
      .join("");
    return `<!doctype html><html><head>${links}<style>html{zoom:.35}body{margin:0}${css}${outline}</style></head><body>${inertLinks(html)}</body></html>`;
  }, [layout, design, ids, canvasStyles]);
  // W-811: an empty sandbox gave the picture an opaque origin, so the host's own stylesheets were
  // cross-origin requests the host refused (403), and the picture lost the site's styles. Like the
  // canvas, it keeps its origin and still runs no scripts.
  // W-1186: a Tab stop that scrolls with the keys. The wrapper takes focus, not the frame: a focused
  // iframe shows no :focus and, in WebKit, sends the page no focus event, so its ring never drew.
  return (
    // oxlint-disable-next-line jsx-a11y/no-noninteractive-element-interactions -- a scrollable region's keys scroll it (WAI-ARIA)
    <div
      className="emvb-timeline-shot"
      role="region"
      aria-label={title}
      // oxlint-disable-next-line jsx-a11y/no-noninteractive-tabindex -- a scrollable region is a Tab stop (WCAG 2.1.1)
      tabIndex={0}
      onKeyDown={(event) => {
        const view = event.currentTarget.querySelector("iframe")?.contentWindow;
        const page = view?.innerHeight ?? 0;
        const by = SCROLL_KEYS[event.key]?.(page, view?.document.documentElement.scrollHeight ?? 0);
        if (!view || by === undefined || event.altKey || event.ctrlKey || event.metaKey) return;
        event.preventDefault();
        if ("top" in by) view.scrollTo({ top: by.top });
        else view.scrollBy({ top: event.shiftKey && event.key === " " ? -by.dy : by.dy });
      }}
    >
      <iframe
        className="emvb-timeline-frame"
        title={title}
        sandbox="allow-same-origin"
        srcDoc={doc}
        tabIndex={-1}
      />
    </div>
  );
}

/** What each key scrolls a version picture by, as a page does. */
const SCROLL_KEYS: Record<string, (page: number, end: number) => { dy: number } | { top: number }> =
  {
    ArrowDown: () => ({ dy: 40 }),
    ArrowUp: () => ({ dy: -40 }),
    PageDown: (page) => ({ dy: page * 0.9 }),
    PageUp: (page) => ({ dy: -page * 0.9 }),
    " ": (page) => ({ dy: page * 0.9 }),
    Home: () => ({ top: 0 }),
    End: (_page, end) => ({ top: end }),
  };

/** Several saves can have the same visible timestamp. Give each a label in save order. */
function duplicateTimeLabels(versions: readonly TimelineVersion[]): Map<string, string> {
  const groups = new Map<string, string[]>();
  for (const version of versions) {
    const time = when(version.at);
    const ids = groups.get(time);
    if (ids) ids.push(version.id);
    else groups.set(time, [version.id]);
  }
  const labels = new Map<string, string>();
  for (const ids of groups.values()) {
    if (ids.length === 1) continue;
    for (const [i, id] of ids.entries())
      labels.set(id, ` · ${editorText("Save {n}", { n: ids.length - i })}`);
  }
  return labels;
}

function RevisionNameForm({
  name,
  save,
}: {
  name: string;
  save: (name: string) => Promise<string>;
}) {
  const [value, setValue] = React.useState(name);
  const [busy, setBusy] = React.useState(false);
  const [message, setMessage] = React.useState<{ error: boolean; text: string } | null>(null);
  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || value.trim() === name) return;
    setBusy(true);
    try {
      const saved = await save(value);
      setValue(saved);
      setMessage({
        error: false,
        text: editorText(saved ? "Version name saved." : "Version name removed."),
      });
    } catch (error) {
      setMessage({
        error: true,
        text:
          error instanceof Error ? error.message : editorText("Couldn't save the version name."),
      });
    } finally {
      setBusy(false);
    }
  }
  return (
    <form className="emvb-timeline-name" onSubmit={submit}>
      <Input
        label={editorText("Version name")}
        maxLength={MAX_VERSION_NAME_LENGTH}
        value={value}
        onChange={(event) => {
          setValue(event.currentTarget.value);
          setMessage(null);
        }}
        disabled={busy}
      />
      <Button type="submit" variant="secondary" disabled={busy || value.trim() === name}>
        {editorText("Save name")}
      </Button>
      {message && (
        <p className="emvb-helper" role={message.error ? "alert" : "status"}>
          {message.text}
        </p>
      )}
    </form>
  );
}

/**
 * Version timeline: compare a saved version with the current page or another saved version.
 * The current-page comparison offers restore for one section or the whole version.
 * Restoring is an ordinary edit: undo takes it back, and nothing is saved until you save.
 */
export function TimelineDialog({
  open,
  onOpenChange,
  fetcher,
  collection,
  entryId,
  current,
  design,
  onApply,
  canvasStyles = [],
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  fetcher: Fetcher;
  collection: string;
  entryId: string;
  current: Layout | null;
  design: DesignSystem;
  onApply: (layout: Layout, note: string) => void;
  /** Host stylesheets the canvas already loads (W-351). */
  canvasStyles?: readonly string[];
}) {
  const { revisions, setVersionName } = useRevisions(fetcher, collection, entryId, open);
  const actionsRef = React.useRef<HTMLDivElement>(null);
  const [pickedId, setPickedId] = React.useState<string | null>(null);
  const [comparisonId, setComparisonId] = React.useState(CURRENT_VERSION);
  const comparisonLabel = React.useId();
  const [error, setError] = React.useState<string | null>(null);
  const [who, setWho] = React.useState<Who>("all");
  // W-832: a restored section leaves the change list, taking its focused button with it, so
  // focus fell back to the dialog itself. Move it to the next Restore this section, else to
  // Restore this whole version.
  const changesRef = React.useRef<HTMLUListElement>(null);
  const restoreVersionRef = React.useRef<HTMLButtonElement>(null);
  const refocusAfterRestore = React.useRef(false);
  React.useEffect(() => {
    if (!refocusAfterRestore.current) return;
    refocusAfterRestore.current = false;
    const active = document.activeElement;
    if (active instanceof HTMLElement && active.isConnected && changesRef.current?.contains(active))
      return;
    const next =
      changesRef.current?.querySelector<HTMLElement>("[data-emvb-restore-section]") ??
      restoreVersionRef.current;
    next?.focus();
  });
  // A refusal belongs to the visit it happened in; closing the timeline clears it (W-623).
  React.useEffect(() => {
    if (!open) {
      setError(null);
      setComparisonId(CURRENT_VERSION);
    }
  }, [open]);
  const all = revisions.kind === "ready" ? revisions.versions : [];
  const hasAgents = all.some((v) => v.agent);
  const visibleWho = hasAgents ? who : "all";
  const versions = all.filter((v) =>
    visibleWho === "all" ? true : visibleWho === "agents" ? Boolean(v.agent) : !v.agent,
  );
  const picked = versions.find((v) => v.id === pickedId) ?? versions[0];
  const compared = all.find((v) => v.id === comparisonId && v.layout && v.id !== picked?.id);
  const comparison = compared?.layout ?? current;
  const changes = React.useMemo(
    () => (picked?.layout && comparison ? diffSections(picked.layout, comparison) : []),
    [picked, comparison],
  );
  const ids = React.useMemo(
    () => (picked?.layout && comparison ? diffElementIds(picked.layout, comparison) : null),
    [picked, comparison],
  );
  const labels = duplicateTimeLabels(all);
  const names = revisions.kind === "ready" ? revisions.names : null;
  const versionCaption = (version: TimelineVersion) => {
    const timestamp = when(version.at) + (labels.get(version.id) ?? "");
    const name = names?.get(version.id);
    return name ? `${name} · ${timestamp}` : timestamp;
  };
  const comparisonOptions = [
    { value: CURRENT_VERSION, label: editorText("Current page") },
    ...all
      .filter((v) => v.layout && v.id !== picked?.id)
      .map((v) => ({ value: v.id, label: versionCaption(v) })),
  ];
  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog size="xl" className="p-6 emvb-timeline" data-emvb-timeline="">
        <div className="emvb-dialog" data-emvb-dialog="timeline">
          <Dialog.Title>{editorText("Version timeline")}</Dialog.Title>
          {revisions.kind === "loading" && (
            <p
              className="emvb-helper"
              role="status"
              aria-label={editorText("Version timeline status")}
              aria-live="polite"
            >
              {editorText("Loading versions…")}
            </p>
          )}
          {revisions.kind === "error" && (
            <div className="emvb-timeline-error" data-emvb-timeline-error="">
              <p className="emvb-helper" role="alert">
                {revisions.message}
              </p>
              {revisions.retry && (
                <Button
                  type="button"
                  variant="secondary"
                  className={BUTTON}
                  onClick={() => {
                    // Keep keyboard focus in the dialog while Retry unmounts (as W-740 does).
                    actionsRef.current?.querySelector("button")?.focus();
                    revisions.retry?.();
                  }}
                >
                  {editorText("Retry")}
                </Button>
              )}
            </div>
          )}
          {revisions.kind === "ready" && versions.length === 0 && (
            <p className="emvb-helper" role="status" data-emvb-timeline-empty="">
              {all.length === 0
                ? editorText("No saved versions yet. Each save adds one.")
                : editorText(
                    "No saved versions match this filter. Choose All to see every version.",
                  )}
            </p>
          )}
          {hasAgents && (
            <div
              className="emvb-timeline-who"
              role="group"
              aria-label={editorText("Show versions by")}
            >
              {(Object.keys(WHO_LABELS) as Who[]).map((key) => {
                const WhoIcon = WHO_ICONS[key];
                const count =
                  key === "all"
                    ? all.length
                    : all.filter((v) => (key === "agents" ? v.agent : !v.agent)).length;
                return (
                  <button
                    key={key}
                    type="button"
                    className="emvb-timeline-who-option"
                    aria-pressed={visibleWho === key}
                    data-emvb-timeline-who={key}
                    onClick={() => {
                      setWho(key);
                      setPickedId(null);
                      setComparisonId(CURRENT_VERSION);
                      setError(null);
                    }}
                  >
                    <WhoIcon aria-hidden="true" size={14} />
                    {editorText(WHO_LABELS[key])}
                    <span className="emvb-timeline-count" aria-label={`, ${count}`}>
                      {count}
                    </span>
                  </button>
                );
              })}
            </div>
          )}
          {picked && current && (
            <div className="emvb-timeline-body">
              <ol className="emvb-timeline-list" aria-label={editorText("Saved versions")}>
                {versions.map((v) => (
                  <li key={v.id}>
                    <button
                      type="button"
                      className="emvb-timeline-version"
                      aria-current={v.id === picked.id ? "true" : undefined}
                      data-emvb-version={v.id}
                      onClick={() => {
                        setPickedId(v.id);
                        if (comparisonId === v.id) setComparisonId(CURRENT_VERSION);
                        // W-561: a refusal is about the version it came from.
                        setError(null);
                      }}
                    >
                      <span className="emvb-timeline-when">
                        {names?.get(v.id) && <strong>{names.get(v.id)}</strong>}
                        <span>{whenParts(v.at).day}</span>
                        <span className="emvb-timeline-time">
                          {whenParts(v.at).time}
                          {labels.get(v.id)}
                          {!v.layout && ` ${editorText("(no layout)")}`}
                        </span>
                      </span>
                      {v.agent && (
                        <span
                          className="emvb-timeline-agent"
                          data-emvb-agent-version=""
                          title={editorMessage(v.agent.summary)}
                        >
                          <RobotIcon aria-hidden="true" size={12} />
                          {/* W-930: a person's save of changes accepted from a proposal. */}
                          {editorText(v.agent.tool === "accept_proposal" ? "Via agent" : "Agent")}
                        </span>
                      )}
                    </button>
                  </li>
                ))}
              </ol>
              <div className="emvb-timeline-main">
                {picked.layout && comparison && ids ? (
                  <>
                    {comparisonOptions.length > 1 && (
                      <div className="emvb-timeline-target">
                        <span id={comparisonLabel}>{editorText("Compare with")}</span>
                        <PanelSelect
                          labelledBy={comparisonLabel}
                          value={compared?.id ?? CURRENT_VERSION}
                          options={comparisonOptions}
                          onChange={(next) => {
                            setComparisonId(next);
                            setError(null);
                          }}
                        />
                      </div>
                    )}
                    <div className="emvb-timeline-frames">
                      <figure>
                        <figcaption>{versionCaption(picked)}</figcaption>
                        <Snapshot
                          layout={picked.layout}
                          design={design}
                          ids={{ removed: ids.removed, changed: ids.changed }}
                          title={editorText("Saved version")}
                          canvasStyles={canvasStyles}
                        />
                      </figure>
                      <figure>
                        <figcaption>
                          {compared ? versionCaption(compared) : editorText("Now")}
                        </figcaption>
                        <Snapshot
                          layout={comparison}
                          design={design}
                          ids={{ added: ids.added, changed: ids.changed }}
                          title={editorText(compared ? "Comparison version" : "Current page")}
                          canvasStyles={canvasStyles}
                        />
                      </figure>
                    </div>
                    <ul
                      ref={changesRef}
                      className="emvb-timeline-changes"
                      data-emvb-timeline-changes=""
                    >
                      {changes.map((change) => (
                        <li key={`${change.kind}:${change.id}`} data-kind={change.kind}>
                          <span className="emvb-timeline-kind">
                            {editorText(KIND_LABELS[change.kind])}
                          </span>{" "}
                          {change.label || editorText(elementName(change.type) ?? change.type)}
                          {change.kind === "changed" &&
                            !change.page &&
                            ` · ${editorText(change.edits === 1 ? "{n} element" : "{n} elements", { n: change.edits })}`}
                          {!compared &&
                            (change.kind === "changed" || change.kind === "removed") && (
                              <button
                                type="button"
                                className="emvb-link-button"
                                data-emvb-restore-section={change.id}
                                onClick={() => {
                                  if (!picked.layout) return;
                                  const result = restoreSection(current, picked.layout, change.id);
                                  if (!result.ok) {
                                    setError(editorMessage(result.reason));
                                    return;
                                  }
                                  setError(null);
                                  refocusAfterRestore.current = true;
                                  onApply(
                                    result.layout,
                                    editorText(
                                      change.page ? "Page styles restored" : "Section restored",
                                    ),
                                  );
                                }}
                              >
                                {editorText(
                                  change.page ? "Restore page styles" : "Restore this section",
                                )}
                              </button>
                            )}
                        </li>
                      ))}
                    </ul>
                    {error && (
                      <p className="emvb-helper" role="alert">
                        {error}
                      </p>
                    )}
                    {!compared && (
                      <>
                        {names && (
                          <RevisionNameForm
                            key={picked.id}
                            name={names.get(picked.id) ?? ""}
                            save={async (name) => {
                              const saved = await requestJson<{ name: string }>(
                                fetcher,
                                `/_emdash/api/plugins/${PLUGIN_ID}/editor/version-name`,
                                {
                                  method: "POST",
                                  body: {
                                    target: { collection, id: entryId },
                                    revisionId: picked.id,
                                    name,
                                  },
                                },
                              );
                              setVersionName(picked.id, saved.name);
                              return saved.name;
                            }}
                          />
                        )}
                        <p className="emvb-helper">
                          {editorText(
                            "Restoring changes the page here; undo takes it back, and nothing is saved until you save.",
                          )}
                        </p>
                        <Button
                          ref={restoreVersionRef}
                          variant="secondary"
                          data-emvb-restore-version=""
                          onClick={() => {
                            if (!picked.layout) return;
                            onApply(picked.layout, editorText("Version restored"));
                            onOpenChange(false);
                          }}
                        >
                          {editorText("Restore this whole version")}
                        </Button>
                      </>
                    )}
                  </>
                ) : (
                  <p className="emvb-helper">
                    {editorText("This version has no page layout to compare.")}
                  </p>
                )}
              </div>
            </div>
          )}
          <div className="emvb-dialog-actions" ref={actionsRef}>
            <DialogCloseButton>{editorText("Close")}</DialogCloseButton>
          </div>
        </div>
      </Dialog>
    </Dialog.Root>
  );
}
