import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { formatSlot, hoursOf, overlaps, type Slot, slotProblems, spanOf } from "./rules.ts";

const NEW_YORK = "America/New_York";
const TODAY = "2026-03-10";
const SKIPPED = "Clocks move ahead that night, so this time does not exist. Pick another.";
const TOO_LONG = "A visit cannot be longer than 16 hours. Check the times.";

const slot = (day: string, start: string, end: string): Slot => ({ day, start, end });

const clash = (a: Slot, b: Slot) => overlaps(spanOf(a, NEW_YORK), spanOf(b, NEW_YORK));

const problems = (wanted: Slot, today = "2026-01-01") =>
  slotProblems(wanted, { today, timeZone: NEW_YORK });

describe("the time a visit takes", () => {
  test("runs into the next day when it ends at or before its start", () => {
    const { start, end } = spanOf(slot("2026-03-10", "22:00", "02:00"), NEW_YORK);
    assert.equal(new Date(start).toISOString(), "2026-03-11T02:00:00.000Z");
    assert.equal(new Date(end).toISOString(), "2026-03-11T06:00:00.000Z");
    assert.equal(hoursOf(slot("2026-03-10", "09:00", "09:00"), NEW_YORK), 2400);
  });

  test("is real time on the nights the clocks change", () => {
    assert.equal(hoursOf(slot("2026-03-07", "22:00", "06:00"), NEW_YORK), 700);
    assert.equal(hoursOf(slot("2026-11-01", "00:30", "03:00"), NEW_YORK), 350);
    assert.equal(hoursOf(slot("2026-10-31", "22:00", "06:00"), NEW_YORK), 900);
  });

  test("takes the first of two times that are the same in autumn", () => {
    assert.equal(hoursOf(slot("2026-11-01", "00:30", "01:30"), NEW_YORK), 100);
    assert.equal(hoursOf(slot("2026-11-01", "01:30", "02:00"), NEW_YORK), 150);
  });

  test("is never less than nothing, even if a new company time zone skips its start", () => {
    assert.equal(hoursOf(slot("2026-03-08", "02:30", "03:00"), NEW_YORK), 0);
  });

  test("is rounded to a hundredth of an hour", () => {
    assert.equal(hoursOf(slot("2026-03-10", "09:00", "09:20"), NEW_YORK), 33);
    assert.equal(hoursOf(slot("2026-03-10", "09:00", "09:40"), NEW_YORK), 67);
  });

  test("is written the way people say it", () => {
    const visit = slot("2026-12-29", "08:00", "11:00");
    assert.equal(formatSlot(visit, "2026-12-28"), "Tue, Dec 29, 8:00 AM to 11:00 AM");
    assert.equal(formatSlot(visit, "2027-01-02"), "Tue, Dec 29, 2026, 8:00 AM to 11:00 AM");
  });
});

describe("two times", () => {
  const morning = slot("2026-03-10", "09:00", "12:00");

  test("clash when they share any time, even a minute", () => {
    const others = {
      "same time": ["09:00", "12:00"],
      inside: ["10:00", "11:00"],
      around: ["08:00", "13:00"],
      "half over": ["11:00", "14:00"],
      "one minute at the end": ["11:59", "14:00"],
      "one minute at the start": ["07:00", "09:01"],
    } as const;
    for (const [name, [start, end]] of Object.entries(others)) {
      const other = slot("2026-03-10", start, end);
      assert.ok(clash(morning, other) && clash(other, morning), name);
    }
  });

  test("may touch end to end, and may be the same on another day", () => {
    assert.equal(clash(morning, slot("2026-03-10", "12:00", "13:00")), false);
    assert.equal(clash(morning, slot("2026-03-10", "07:00", "09:00")), false);
    assert.equal(clash(morning, slot("2026-03-11", "09:00", "12:00")), false);
  });

  test("clash across midnight", () => {
    const night = slot("2026-03-10", "22:00", "02:00");
    assert.equal(clash(night, slot("2026-03-11", "01:00", "03:00")), true);
    assert.equal(clash(night, slot("2026-03-11", "02:00", "03:00")), false);
    assert.equal(clash(night, slot("2026-03-10", "01:00", "03:00")), false);
  });

  test("clash across a clock change", () => {
    const spring = slot("2026-03-07", "22:00", "06:00");
    assert.equal(clash(spring, slot("2026-03-08", "05:30", "08:00")), true);
    assert.equal(clash(spring, slot("2026-03-08", "06:00", "08:00")), false);
  });
});

describe("times that cannot be booked", () => {
  test("say what is wrong next to the field", () => {
    assert.deepEqual(problems(slot(TODAY, "09:00", "17:00"), TODAY), {});
    assert.deepEqual(problems(slot("2026-03-09", "09:00", "17:00"), TODAY), {
      day: "Pick today or a later day.",
    });
    assert.deepEqual(problems(slot(TODAY, "09:00", "09:00")), {
      end: "The end time must be different from the start time.",
    });
  });

  test("are refused when the clocks skip them, at either end", () => {
    assert.deepEqual(problems(slot("2026-03-08", "02:30", "05:00")), { start: SKIPPED });
    assert.deepEqual(problems(slot("2026-03-07", "22:00", "02:30")), { end: SKIPPED });
    assert.deepEqual(problems(slot("2026-03-08", "02:00", "02:59")), {
      start: SKIPPED,
      end: SKIPPED,
    });
    assert.deepEqual(problems(slot("2026-03-08", "03:00", "05:00")), {});
  });

  test("are measured in real hours: 16 is fine, a minute more is not", () => {
    assert.deepEqual(problems(slot("2026-03-10", "18:00", "10:00")), {});
    assert.deepEqual(problems(slot("2026-03-10", "18:00", "10:01")), { end: TOO_LONG });
    assert.deepEqual(problems(slot("2026-03-07", "22:00", "15:00")), {});
    assert.deepEqual(problems(slot("2026-10-31", "22:00", "13:00")), {});
    assert.deepEqual(problems(slot("2026-10-31", "22:00", "14:00")), { end: TOO_LONG });
  });
});
