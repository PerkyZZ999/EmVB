import { expect, test, type APIRequestContext } from "@playwright/test";
import { api, createPage, getPage, setUpEmvbOnce } from "./support/api.ts";
import { openEditor, overlay, unique } from "./support/helpers.ts";

// W-1027: Schedule publish from the editor; EmDash publishes the saved draft at that time.

setUpEmvbOnce();

type Stored = { item: { status: string; scheduledAt: string | null } };
const stored = async (request: APIRequestContext, id: string) => {
  const { json } = await api(request, "GET", `/_emdash/api/content/emvb_pages/${id}`);
  const data = json?.["data"] as Stored | undefined;
  if (!data) throw new Error(`no page ${id}`);
  return data.item;
};
const pad = (n: number) => String(n).padStart(2, "0");

test("a page is scheduled from the editor, the top bar says when, and the schedule can be cancelled (W-1027)", async ({
  page,
  request,
}) => {
  const id = await createPage(
    request,
    "Launch",
    {
      schemaVersion: 18,
      root: {
        id: "root0001",
        type: "container",
        props: {},
        children: [{ id: "head0001", type: "heading", props: { text: "Launch day", level: 1 } }],
      },
    },
    `schedule-${unique()}`,
  );
  await openEditor(page, id, "Launch day");
  await overlay(page).getByRole("button", { name: "Schedule", exact: true }).click();
  const dialog = page.locator('[data-emvb-dialog="schedule"]');
  await expect(dialog).toBeVisible();
  const when = new Date(Date.now() + 3 * 24 * 3_600_000);
  when.setHours(10, 30, 0, 0);
  const local = `${when.getFullYear()}-${pad(when.getMonth() + 1)}-${pad(when.getDate())}T10:30`;
  await dialog.getByLabel("Publish on").fill(local);
  await dialog.getByRole("button", { name: "Schedule", exact: true }).click();
  // The first request to a route compiles it in the dev servers, which can take a while.
  await expect(dialog).toBeHidden({ timeout: 30_000 });
  await expect(overlay(page).locator("[data-emvb-scheduled]")).toContainText("Publishes");
  const scheduled = await stored(request, id);
  expect(scheduled.status).toBe("scheduled");
  expect(new Date(scheduled.scheduledAt ?? "").getTime()).toBe(when.getTime());

  await overlay(page).getByRole("button", { name: "Change schedule", exact: true }).click();
  await expect(dialog.getByLabel("Publish on")).toHaveValue(local);
  await dialog.getByRole("button", { name: "Cancel schedule" }).click();
  await expect(dialog).toBeHidden({ timeout: 30_000 });
  await expect(overlay(page).locator("[data-emvb-scheduled]")).toHaveCount(0);
  const cancelled = await stored(request, id);
  expect([cancelled.status, cancelled.scheduledAt]).toEqual(["draft", null]);
});

/** `instant` on the wall clock of `zone`, as a datetime-local value (the test's own oracle). */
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

// W-1186: the browser in each zone, on the next day its clocks change: the time typed is the
// time stored, and the Version timeline shows EmDash's UTC revision times in the browser's zone.
for (const [zone, local] of [
  ["Pacific/Auckland", "2027-04-04T02:30"], // the hour repeats
  ["America/St_Johns", "2027-03-14T03:30"], // just after the skipped hour
  ["Europe/Paris", "2027-03-28T01:30"], // just before the skipped hour
] as const) {
  test.describe(zone, () => {
    test.use({ timezoneId: zone });
    test(`W-1186: scheduled and version times in ${zone}`, async ({ page, request }) => {
      const id = await createPage(
        request,
        "Zone",
        {
          schemaVersion: 18,
          root: {
            id: "root0001",
            type: "container",
            props: {},
            children: [{ id: "head0001", type: "heading", props: { text: "Zone day", level: 1 } }],
          },
        },
        `zone-${unique()}`,
      );
      // A save, so the page has a saved version (EmDash keeps none for a new page).
      const before = Date.now();
      const { rev, data } = await getPage(request, id);
      const saved = await api(request, "PUT", `/_emdash/api/content/emvb_pages/${id}`, {
        data: { ...data, title: "Zone saved" },
        _rev: rev,
      });
      expect(saved.status).toBe(200);
      await openEditor(page, id, "Zone day");
      await overlay(page).getByRole("button", { name: "Schedule", exact: true }).click();
      const dialog = page.locator('[data-emvb-dialog="schedule"]');
      await expect(dialog).toContainText(`Time zone: ${zone}.`);
      await dialog.getByLabel("Publish on").fill(local);
      await dialog.getByRole("button", { name: "Schedule", exact: true }).click();
      await expect(dialog).toBeHidden({ timeout: 30_000 });
      const scheduled = await stored(request, id);
      expect(wall(new Date(scheduled.scheduledAt ?? "").getTime(), zone)).toBe(local);

      // The saved version's time on the timeline is when it was saved, in this zone.
      await overlay(page).getByRole("button", { name: "Version timeline", exact: true }).click();
      const timeline = page.getByRole("dialog", { name: "Version timeline", exact: true });
      const shown = await timeline.locator(".emvb-timeline-time").first().innerText();
      const [h, m] = (shown.match(/(\d{1,2}):(\d{2})/) ?? []).slice(1).map(Number);
      const pm = /PM/i.test(shown) && h !== 12 ? 12 : 0;
      const am12 = /AM/i.test(shown) && h === 12 ? -12 : 0;
      const minutes = ((h ?? 0) + pm + am12) * 60 + (m ?? 0);
      const [nh, nm] = wall(before, zone).slice(11).split(":").map(Number);
      // Within a few minutes of now on this zone's clock (and across midnight).
      const diff = Math.abs(minutes - ((nh ?? 0) * 60 + (nm ?? 0)));
      expect(Math.min(diff, 1440 - diff), `shown ${shown}, now ${wall(before, zone)}`).toBeLessThan(
        5,
      );
    });
  });
}
