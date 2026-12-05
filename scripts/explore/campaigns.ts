/**
 * W-1184: the Bombadil campaigns (what a run drives and checks) and the personas that own them.
 * A step campaign records its own operations (`editor-step` / `probe-step` custom actions), so a
 * replay repeats them on a fresh fixture; an open campaign explores with Bombadil's own clicks,
 * typing, keys and scrolling, and replays from the trace (`--reproduce`).
 */
export const campaigns = {
  editor: [
    "insert",
    "duplicate",
    "delete",
    "move-up",
    "move-down",
    "undo",
    "redo",
    "save",
    "reopen",
    "check-reopened",
  ],
  "editor-churn": ["restore-after-undo", "restore-after-redo"],
  "save-race": ["save-overlap", "save-while-undoing", "publish-overlap"],
  widgets: [
    "tabs-key",
    "nested-anchor",
    "gallery-open",
    "gallery-step",
    "gallery-close",
    "hotspot",
    "headline-pause",
    "countdown-pause",
  ],
  "alert-focus": ["dismiss-alert"],
  "headline-focus": ["headline-end"],
  "countdown-deadline": ["countdown-deadline"],
  "carousel-resize": ["size", "check-size", "carousel-step", "carousel-scroll"],
  "carousel-mobile": ["size", "check-mobile"],
  "carousel-hidden": ["show-carousel-tab"],
  "carousel-rtl": ["carousel-scroll", "carousel-step"],
  "carousel-gap": ["gap-scroll"],
  "carousel-autoplay": ["hover-and-focus", "focus-and-hover", "manual-pause"],
  // Open campaigns (scripts/explore/open.ts): Bombadil's own actions plus the listed steps.
  "first-steps": [],
  adversarial: ["type-payload"],
  extensions: [],
  keyboard: [],
  "agent-editor": [],
} as const;

export type Campaign = keyof typeof campaigns;
export type RecordedStep = [string, number];

export function isCampaign(value: unknown): value is Campaign {
  return typeof value === "string" && Object.hasOwn(campaigns, value);
}

/** Campaigns on a published page (the others open the editor). */
export function isPublicCampaign(campaign: Campaign) {
  return !EDITOR_CAMPAIGNS.has(campaign);
}

const EDITOR_CAMPAIGNS = new Set<Campaign>([
  "editor",
  "editor-churn",
  "save-race",
  "first-steps",
  "adversarial",
  "extensions",
  "agent-editor",
]);

/** Campaigns explored by Bombadil's own actions; replays use its `--reproduce`. */
export const OPEN_CAMPAIGNS = new Set<Campaign>([
  "first-steps",
  "adversarial",
  "extensions",
  "keyboard",
  "agent-editor",
]);

export type Persona = {
  /** Who it plays and what it is after, for the report. */
  title: string;
  /** Its campaigns, one per run, taken in turn night by night. */
  campaigns: readonly Campaign[];
};

/** PLAN_1.7 §2.15: who explores, each a time-boxed run with its own properties. */
export const PERSONAS = {
  "first-time-user": {
    title: "clicks, types and scrolls anywhere in the editor without knowing it",
    campaigns: ["first-steps"],
  },
  designer: {
    title: "builds and rearranges a page, undoes, saves and reopens it (heading model)",
    campaigns: ["editor"],
  },
  "frontend-developer": {
    title: "works by shortcuts, fast: overlapping saves and publishes, restore after undo",
    campaigns: ["save-race", "editor-churn"],
  },
  "accessibility-tester": {
    title: "keyboard only on published widgets: focus never lost or on hidden controls",
    campaigns: ["keyboard", "alert-focus", "headline-focus"],
  },
  "adversarial-qa": {
    title: "types script and markup payloads, oversized and bidi text; back, forward, reload",
    campaigns: ["adversarial"],
  },
  "extension-developer": {
    title: "edits a page of every kit's and the hello extension's elements",
    campaigns: ["extensions"],
  },
  "mcp-agent": {
    title: "an agent proposes changes over MCP while a person edits the same page",
    campaigns: ["agent-editor"],
  },
  visitor: {
    title: "uses the widgets on a published page: carousels, galleries, tabs, timers",
    campaigns: [
      "widgets",
      "carousel-resize",
      "carousel-mobile",
      "carousel-hidden",
      "carousel-rtl",
      "carousel-gap",
      "carousel-autoplay",
      "countdown-deadline",
    ],
  },
} as const satisfies Record<string, Persona>;

export type PersonaName = keyof typeof PERSONAS;
export const PERSONA_NAMES = Object.keys(PERSONAS) as PersonaName[];

export const isPersona = (value: unknown): value is PersonaName =>
  typeof value === "string" && Object.hasOwn(PERSONAS, value);

/** Days since 2026-01-01 (local), so a night's plan is the same all night and changes daily. */
const dayNumber = (date: Date) =>
  Math.floor(
    (Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) - Date.UTC(2026, 0, 1)) /
      86_400_000,
  );

/**
 * Tonight's runs: `perNight` personas, rotating through all of them night by night (so each comes
 * round every PERSONA_NAMES.length / perNight nights), each on its campaign for tonight.
 */
export function nightPlan(
  date: Date,
  perNight: number,
): { persona: PersonaName; campaign: Campaign }[] {
  const day = dayNumber(date);
  const count = Math.max(1, Math.min(perNight, PERSONA_NAMES.length));
  return Array.from({ length: count }, (_, i) => {
    const slot = day * count + i;
    const persona = PERSONA_NAMES[slot % PERSONA_NAMES.length] as PersonaName;
    const own: readonly Campaign[] = PERSONAS[persona].campaigns;
    const round = Math.floor(slot / PERSONA_NAMES.length);
    return { persona, campaign: own[round % own.length] as Campaign };
  });
}
