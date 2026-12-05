import { afterAll, afterEach, beforeAll, describe, expect, test } from "bun:test";
import { act } from "react";
import { audienceShows, clockIn } from "../../core/audience/rules.ts";
import { emptyDesign, renderPage, type Layout } from "../../core/index.ts";
import { withinShowDates } from "../../core/theme/popup-rules.ts";
import { validateTriggers } from "../../core/theme/triggers.ts";
import { cleanup, mount, settle } from "../../../test/dom/mount.ts";
import { scheduleLabel, ScheduleDialog } from "./ScheduleDialog.tsx";
import { TimelineDialog } from "./Timeline.tsx";

/**
 * W-1186: the time zone matrix. Each zone below runs as the process (and so the browser) zone,
 * the way `TZ=… bun test` would, on its 2026 daylight-saving days and on date boundaries (midnight,
 * month and year end, 29 February). The expected values never come from the code under test's own
 * local-time arithmetic: wall clocks are read with `Intl` in an explicit zone, and instants are
 * built with `Date.UTC`, so a local/UTC mix-up in the code shows as a difference.
 */
const ZONES = ["Pacific/Auckland", "America/St_Johns", "Europe/Paris", "UTC"] as const;

/** Wall-clock times that sit on a change in some zone, or on a date boundary. */
const WALL_TIMES = [
  "2026-04-05T02:30", // Auckland: 03:00 back to 02:00, so twice
  "2026-09-27T02:30", // Auckland: 02:00 on to 03:00, so never
  "2026-03-08T02:30", // St John's: never
  "2026-11-01T01:30", // St John's: twice
  "2026-03-29T02:30", // Paris: never
  "2026-10-25T02:30", // Paris: twice
  "2026-10-25T00:00",
  "2026-04-30T23:59",
  "2026-12-31T23:59",
  "2027-01-01T00:00",
  "2028-02-29T09:00",
  "2028-02-28T23:59",
] as const;

const ORIGINAL_TZ = process.env["TZ"];
const MINUTE = 60_000;

/** `instant` on the wall clock of `zone`, as a datetime-local value. */
function wall(instant: number, zone: string): string {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-US", {
      timeZone: zone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    })
      .formatToParts(new Date(instant))
      .map((p) => [p.type, p.value]),
  );
  return `${parts["year"]}-${parts["month"]}-${parts["day"]}T${parts["hour"]}:${parts["minute"]}`;
}

/** Every instant (to the minute) whose wall clock in `zone` reads `local`: none, one or two. */
function instantsAt(local: string, zone: string): number[] {
  const [date = "", time = ""] = local.split("T");
  const [y, m, d] = date.split("-").map(Number);
  const [h, min] = time.split(":").map(Number);
  const asUtc = Date.UTC(y ?? 0, (m ?? 1) - 1, d ?? 1, h ?? 0, min ?? 0);
  const found: number[] = [];
  // Offsets run from UTC−14 to UTC+14, in quarter hours.
  for (let t = asUtc - 15 * 60 * MINUTE; t <= asUtc + 15 * 60 * MINUTE; t += 15 * MINUTE)
    if (wall(t, zone) === local) found.push(t);
  return found;
}

const nextDay = (date: string) => {
  const [y, m, d] = date.split("-").map(Number);
  return new Date(Date.UTC(y ?? 0, (m ?? 1) - 1, (d ?? 1) + 1)).toISOString().slice(0, 10);
};

afterEach(cleanup);
afterAll(() => {
  if (ORIGINAL_TZ === undefined) delete process.env["TZ"];
  else process.env["TZ"] = ORIGINAL_TZ;
});

async function openSchedule(scheduledAt: string | null, now: number) {
  const asked: (Date | null)[] = [];
  await mount(
    <ScheduleDialog
      open
      onOpenChange={() => undefined}
      scheduledAt={scheduledAt}
      onSchedule={async (at) => {
        asked.push(at);
        return null;
      }}
      now={() => new Date(now)}
    />,
  );
  await settle();
  const input = document.querySelector<HTMLInputElement>('input[type="datetime-local"]');
  if (!input) throw new Error("no time field");
  return { asked, input };
}
const press = (name: string) =>
  act(async () =>
    [...document.querySelectorAll("button")].find((b) => b.textContent?.trim() === name)?.click(),
  );
const typeTime = (input: HTMLInputElement, value: string) =>
  act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set?.call(input, value);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });

/** A page with Countdowns on the boundaries, a time-of-day audience and a show-dates popup. */
const timedLayout: Layout = {
  schemaVersion: 18,
  root: {
    id: "root0001",
    type: "container",
    props: {},
    children: [
      ...[
        "2026-03-29T02:30+01:00",
        "2026-10-25T02:30+02:00",
        "2026-04-05T02:30+12:00",
        "2026-11-01T01:30-02:30",
        "2028-02-29T00:00Z",
        "2026-12-31T23:59-03:30",
      ].map((target, i) => ({
        id: `cdwn000${i}`,
        type: "countdown",
        props: { target, ticking: true },
      })),
      {
        id: "late0001",
        type: "text",
        props: { text: "Late shift" },
        audience: { hours: { from: 22, to: 2 }, days: [6], timeZone: "Europe/Paris" },
      },
    ],
  },
} as Layout;

/** Rendered once in UTC; every zone must render the same bytes. */
let utcHtml = "";

describe.each(ZONES)("time zone %s (W-1186)", (zone) => {
  beforeAll(() => {
    process.env["TZ"] = zone;
    if (!utcHtml) {
      process.env["TZ"] = "UTC";
      utcHtml = renderPage(timedLayout, emptyDesign()).html;
      process.env["TZ"] = zone;
    }
  });

  test("the zone is in effect", () => {
    expect(new Intl.DateTimeFormat().resolvedOptions().timeZone).toBe(zone);
  });

  test("Schedule publishes at the wall-clock time typed, on change days and boundaries", async () => {
    const now = Date.UTC(2026, 0, 1);
    for (const local of WALL_TIMES) {
      const at = instantsAt(local, zone);
      // oxlint-disable-next-line no-await-in-loop -- one dialog at a time
      const { asked, input } = await openSchedule(null, now);
      // oxlint-disable-next-line no-await-in-loop -- same
      await typeTime(input, local);
      // oxlint-disable-next-line no-await-in-loop -- same
      await press("Schedule");
      const got = asked[0]?.getTime() ?? Number.NaN;
      if (at.length > 0) {
        // One of the instants with that wall clock (either, when the hour repeats).
        expect({ local, got: wall(got, zone) }).toEqual({ local, got: local });
      } else {
        // A time the clocks skip: a real time within the hour after it, never earlier.
        const shown = wall(got, zone);
        const hourOn = `${local.slice(0, 11)}${String(Number(local.slice(11, 13)) + 1).padStart(2, "0")}${local.slice(13)}`;
        expect({ local, inHourAfter: shown > local && shown <= hourOn }).toEqual({
          local,
          inHourAfter: true,
        });
      }
    }
  });

  test("a scheduled time reopens as the same wall clock, and confirming it keeps the instant", async () => {
    const now = Date.UTC(2026, 0, 1);
    for (const local of WALL_TIMES)
      for (const instant of instantsAt(local, zone)) {
        // oxlint-disable-next-line no-await-in-loop -- one dialog at a time
        const { asked, input } = await openSchedule(new Date(instant).toISOString(), now);
        expect({ local, shown: input.value }).toEqual({ local, shown: local });
        // Opened and confirmed unchanged: the second 02:30 of a repeated hour must stay the
        // second one, not move an hour earlier.
        // oxlint-disable-next-line no-await-in-loop -- same
        await press("Change schedule");
        expect({ local, at: asked[0]?.toISOString() }).toEqual({
          local,
          at: new Date(instant).toISOString(),
        });
      }
  });

  test("the first suggestion is tomorrow at 9:00 and the earliest is now, in local time", async () => {
    for (const local of [
      "2026-04-04T23:30",
      "2026-10-24T23:59",
      "2026-12-31T23:59",
      "2028-02-28T23:00",
    ]) {
      const now = instantsAt(local, zone)[0];
      if (now === undefined) throw new Error(`${local} doesn't exist in ${zone}`);
      // oxlint-disable-next-line no-await-in-loop -- one dialog at a time
      const { input } = await openSchedule(null, now);
      expect({ local, value: input.value, min: input.min }).toEqual({
        local,
        value: `${nextDay(local.slice(0, 10))}T09:00`,
        min: local,
      });
    }
  });

  test("the scheduled label is the time in this zone", () => {
    const iso = "2026-10-25T01:30:00.000Z";
    expect(scheduleLabel(iso)).toBe(
      new Intl.DateTimeFormat(undefined, {
        dateStyle: "medium",
        timeStyle: "short",
        timeZone: zone,
      }).format(new Date(iso)),
    );
  });

  test("version times are EmDash's UTC times shown in this zone, newest first", async () => {
    // EmDash writes revision times as SQLite UTC text, with no zone (`datetime('now')`).
    const items = [
      { id: "01A", createdAt: "2026-10-25 00:30:00" },
      { id: "01B", createdAt: "2026-10-25 01:30:00" },
      { id: "01C", createdAt: "2026-12-31 23:59:30" },
    ];
    const fetcher = async (path: string) =>
      Response.json({
        data: path.includes("/revisions?")
          ? { items: items.map((i) => ({ ...i, data: { layout: timedLayout } })) }
          : { versions: [] },
      });
    await mount(
      <TimelineDialog
        open
        onOpenChange={() => undefined}
        fetcher={fetcher}
        collection="emvb_pages"
        entryId="01PAGE"
        current={timedLayout}
        design={emptyDesign()}
        onApply={() => undefined}
      />,
    );
    await settle();
    const shown = [...document.querySelectorAll<HTMLElement>("[data-emvb-version]")].map(
      (el) =>
        `${el.dataset["emvbVersion"]} ${el.querySelector(".emvb-timeline-time")?.firstChild?.textContent ?? ""}`,
    );
    const expected = ["01C", "01B", "01A"].map((id) => {
      const at = `${items.find((i) => i.id === id)?.createdAt.replace(" ", "T")}Z`;
      return `${id} ${new Date(at).toLocaleTimeString(undefined, {
        hour: "numeric",
        minute: "2-digit",
        second: "2-digit",
        timeZone: zone,
      })}`;
    });
    expect(shown).toEqual(expected);
  });

  test("popup show dates start and end at their instant whatever the zone", () => {
    for (const [from, until] of [
      ["2026-03-29T02:30+01:00", "2026-10-25T02:30+02:00"],
      ["2026-04-05T02:30+12:00", "2026-09-27T02:30+13:00"],
      ["2026-11-01T01:30-02:30", "2027-01-01T00:00-03:30"],
      ["2028-02-29T00:00Z", "2028-03-01T00:00Z"],
    ] as const) {
      const at = (s: string) => {
        const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(Z|([+-])(\d{2}):(\d{2}))$/.exec(s);
        if (!m) throw new Error(s);
        const offset =
          m[6] === "Z" ? 0 : (m[7] === "-" ? -1 : 1) * (Number(m[8]) * 60 + Number(m[9]));
        return (
          Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]), Number(m[4]), Number(m[5])) -
          offset * MINUTE
        );
      };
      const advanced = { from, until };
      expect(
        validateTriggers({ schemaVersion: 1, open: [{ type: "page_load" }], advanced }).ok,
      ).toBe(true);
      const shownAt = (t: number) => withinShowDates(advanced, t);
      expect({
        from,
        until,
        edges: [at(from) - 1, at(from), at(until) - 1, at(until)].map(shownAt),
      }).toEqual({
        from,
        until,
        edges: [false, true, true, false],
      });
    }
  });

  test("published markup (Countdown dates, audiences) doesn't depend on the server's zone", () => {
    expect(renderPage(timedLayout, emptyDesign()).html).toBe(utcHtml);
  });

  test("a time-of-day audience reads its own zone's clock, not the server's", () => {
    // Saturday 22:00 to 02:00 in Paris, the night the clocks go back at 03:00 CEST: 22:30 and
    // Sunday 01:30 are in it; 02:30 (either of them) and 21:30 are not.
    const node = timedLayout.root.children?.[6];
    if (!node) throw new Error("no audience node");
    for (const [iso, shows] of [
      ["2026-10-24T20:30:00Z", true],
      ["2026-10-24T23:30:00Z", true],
      ["2026-10-25T00:30:00Z", false],
      ["2026-10-25T01:30:00Z", false],
      ["2026-10-24T19:30:00Z", false],
    ] as const) {
      expect({ iso, shows: audienceShows(node, { now: Date.parse(iso) }) }).toEqual({ iso, shows });
    }
    expect(clockIn(Date.parse("2026-03-29T01:30:00Z"), "Europe/Paris")).toEqual({
      hour: 3,
      day: 0,
    });
  });
});
