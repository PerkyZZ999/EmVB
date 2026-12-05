import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { tonight, WEEKLY_NIGHTS } from "./nightly.ts";
import { fill, type Values } from "./systemd/install.ts";

const ROOT = join(import.meta.dir, "../..");
const unit = (name: string) => readFileSync(join(import.meta.dir, "systemd", name), "utf8");
const setting = (text: string, key: string) =>
  text.match(new RegExp(`^${key}=(.*)$`, "m"))?.[1] ?? "";

describe("the nightly schedule (W-1182)", () => {
  test("Monday to Thursday run nightly; Friday to Sunday the weekly parts 1 to 3", () => {
    // 2026-12-07 is a Monday.
    const days = Array.from({ length: 7 }, (_, i) =>
      tonight(new Date(2026, 11, 7 + i, 3)).join(" "),
    );
    expect(days).toEqual([
      ...Array.from({ length: 4 }, () => "bun scripts/verify.ts --profile nightly"),
      "bun scripts/verify.ts --profile weekly --part 1",
      "bun scripts/verify.ts --profile weekly --part 2",
      "bun scripts/verify.ts --profile weekly --part 3",
    ]);
  });

  test("every weekly part verify has runs on some night, and verify accepts each", () => {
    const plan = Bun.spawnSync(
      ["bun", "scripts/verify.ts", "--profile", "weekly", "--part", "99", "--dry-run"],
      {
        cwd: ROOT,
        stdout: "pipe",
        stderr: "pipe",
      },
    );
    const parts = Number(plan.stderr.toString().match(/--part must be 1 to (\d+)/)?.[1]);
    expect(parts).toBeGreaterThanOrEqual(3);
    expect(Object.values(WEEKLY_NIGHTS).toSorted()).toEqual(
      Array.from({ length: parts }, (_, i) => i + 1),
    );
  });

  test("the timer starts at 03:00 and the service is stopped before 05:00", () => {
    const timer = unit("emvb-quality.timer");
    expect(setting(timer, "OnCalendar")).toBe("*-*-* 03:00:00");
    expect(setting(timer, "Persistent")).toBe("false");
    const service = unit("emvb-quality.service");
    // systemd ignores RuntimeMaxSec on a oneshot service (systemd-analyze verify says so).
    expect(setting(service, "Type")).toBe("exec");
    const runtime = Number(setting(service, "RuntimeMaxSec"));
    const stop = Number(setting(service, "TimeoutStopSec"));
    const accuracy = 60;
    expect(runtime).toBeGreaterThan(0);
    expect(runtime + stop + accuracy).toBeLessThanOrEqual(2 * 3600);
  });

  test("the service holds the heavy-run lock, runs nightly.ts and nothing that publishes", () => {
    const service = unit("emvb-quality.service");
    expect(setting(service, "ExecStart")).toBe(
      "@FLOCK@ -w 1200 @LOCK@ @BUN@ scripts/quality/nightly.ts",
    );
    const runner = readFileSync(join(import.meta.dir, "nightly.ts"), "utf8");
    for (const text of [service, runner, unit("emvb-quality.timer")])
      expect(text).not.toMatch(/git push|npm publish|gh release|wrangler deploy/);
  });

  test("the units are filled with absolute values, and a path with a space is refused", () => {
    const values: Values = {
      repo: "/r/EmVB",
      lock: "/r/logs/heavy.lock",
      bun: "/usr/bin/bun",
      flock: "/usr/bin/flock",
      path: "/usr/bin:/bin",
      home: "/home/u",
    };
    const text = fill(unit("emvb-quality.service"), values);
    expect(text).not.toMatch(/@[A-Z]+@/);
    expect(setting(text, "ExecStart")).toBe(
      "/usr/bin/flock -w 1200 /r/logs/heavy.lock /usr/bin/bun scripts/quality/nightly.ts",
    );
    expect(setting(text, "WorkingDirectory")).toBe("/r/EmVB");
    expect(() => fill(unit("emvb-quality.service"), { ...values, repo: "/r/My EmVB" })).toThrow(
      "has a space",
    );
    expect(() => fill("@NOPE@", values)).toThrow("no value for @NOPE@");
  });
});
