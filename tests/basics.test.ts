import assert from "node:assert/strict";
import { test } from "node:test";
import { toCsv } from "../src/core/csv.ts";
import {
  addDays,
  dayOf,
  daysBetween,
  formatTime,
  isDay,
  momentAt,
  timeExists,
  timeRepeats,
  weekStart,
  workday,
} from "../src/core/days.ts";
import {
  check,
  choice,
  day,
  farDays,
  findProblems,
  list,
  optional,
  picture,
  quantity,
  text,
} from "../src/core/fields.ts";
import { formatMoney, lineCents, parseHundredths, percentOf, totalsOf } from "../src/core/money.ts";

test("a year before 2000 is refused with a guess at the one that was meant", () => {
  const shape = {
    day: day("Day", { yearsBack: 1 }),
    endsOn: optional(day("Ends", { yearsAhead: 30 })),
  };
  const problem = (value: string) => findProblems(shape, { day: value }, "2026-12-30").day;
  assert.equal(problem("0026-12-30"), "Dec 30, 0026. Did you mean 2026?");
  assert.equal(problem("0025-01-02"), "Jan 2, 0025. Did you mean 2025?");
  // Typed no further than "202", or a year that nothing here can be from.
  assert.equal(problem("0202-12-30"), "Dec 30, 0202. Did you mean 2026?");
  assert.equal(problem("1999-12-31"), "Dec 31, 1999. Did you mean 2026?");
  const far = { day: "2026-12-30", endsOn: "0049-12-30" };
  assert.deepEqual(findProblems(shape, far, "2026-12-30"), {
    endsOn: "Dec 30, 0049. Did you mean 2049?",
  });
  for (const fine of ["2000-01-01", "2025-10-30", "2206-12-30"]) {
    assert.equal(problem(fine), undefined, fine);
  }
});

test("a day far from today is asked about, not refused", () => {
  const shape = { day: day("Day", { yearsBack: 1, yearsAhead: 2 }), other: day("Other") };
  const asks = (value: string, today = "2026-12-30") =>
    farDays(shape, { day: value, other: value }, today);
  assert.deepEqual(asks("2025-12-30"), {});
  assert.deepEqual(asks("2028-12-30"), {});
  assert.deepEqual(asks("2025-12-29"), { day: "Dec 29, 2025 is more than a year ago." });
  assert.deepEqual(asks("2028-12-31"), { day: "Dec 31, 2028 is more than 2 years from now." });
  assert.deepEqual(asks("2027-02-27", "2028-02-29"), {
    day: "Feb 27, 2027 is more than a year ago.",
  });
  assert.deepEqual(asks("2027-02-28", "2028-02-29"), {});
  assert.deepEqual(asks(""), {});
});

test("lines are rounded half up to a cent, one by one", () => {
  const line = (quantity: number, unitCents: number) =>
    lineCents({ quantity, unitCents, taxable: true });
  assert.equal(line(25, 4501), 1125); // 0.25 h at $45.01 is 11.2525
  assert.equal(line(50, 101), 51); // 0.5 at $1.01 is 0.505
  assert.equal(line(100, -4501), -4501);
  assert.equal(line(50, -101), -51); // a discount rounds like the price it reduces
});

test("tax is worked out once, on the taxable lines only", () => {
  const lines = [
    { quantity: 300, unitCents: 1999, taxable: true },
    { quantity: 150, unitCents: 9500, taxable: false },
    { quantity: 100, unitCents: -1000, taxable: true },
  ];
  assert.deepEqual(totalsOf(lines, 675), {
    subtotalCents: 5997 + 14250 - 1000,
    taxCents: percentOf(4997, 675),
    totalCents: 19247 + 337,
  });
});

test("typed amounts become whole hundredths", () => {
  assert.equal(parseHundredths("$1,250.5"), 125050);
  assert.equal(parseHundredths("0.07"), 7);
  assert.equal(parseHundredths("8.25%"), 825);
  assert.equal(parseHundredths("1.005"), null);
  assert.equal(parseHundredths("abc"), null);
  assert.equal(parseHundredths("-$1,250,000"), -125_000_000);
  assert.equal(parseHundredths("$-40"), -4000);
  assert.equal(parseHundredths(" 1 250.00 "), 125000);
  // A comma or a space inside a number only ever separates thousands. Anything else is refused,
  // because "12,50" read as 1250 is a hundred times too much.
  for (const typed of [
    "12,50",
    "12,5",
    "0,5",
    "0,500",
    "1,2,3",
    "1250,000",
    "1,250,50",
    "1.250,50",
    ",500",
    "12,",
    "12 50",
    "1$2",
    "1%2",
  ]) {
    assert.equal(parseHundredths(typed), null, typed);
  }
  assert.equal(formatMoney(125050, "USD"), "$1,250.50");
});

test("days move across months, leap days and clock changes", () => {
  assert.equal(addDays("2028-02-28", 1), "2028-02-29");
  assert.equal(addDays("2026-03-07", 2), "2026-03-09");
  assert.equal(daysBetween("2026-12-31", "2027-01-02"), 2);
  assert.equal(isDay("2026-02-30"), false);
});

test("working days skip weekends from any starting day", () => {
  assert.equal(workday("2026-03-13", 1), "2026-03-16"); // Friday to Monday
  assert.equal(workday("2026-03-14", 0), "2026-03-16"); // Saturday counts as Monday
  assert.equal(workday("2026-03-14", -1), "2026-03-13");
  assert.equal(workday("2026-03-16", -1), "2026-03-13");
  assert.equal(workday("2026-03-15", 1), "2026-03-17");
});

test("today depends on the company's time zone", () => {
  const moment = new Date("2026-03-10T03:00:00Z");
  assert.equal(dayOf(moment, "America/New_York"), "2026-03-09");
  assert.equal(dayOf(moment, "Pacific/Auckland"), "2026-03-10");
  assert.equal(
    momentAt("2026-07-01", "09:30", "America/New_York").toISOString(),
    "2026-07-01T13:30:00.000Z",
  );
});

test("wall clock times are right around clock changes", () => {
  const newYork = (day: string, time: string) =>
    momentAt(day, time, "America/New_York").toISOString().slice(5, 16);
  assert.equal(newYork("2026-03-08", "01:30"), "03-08T06:30");
  assert.equal(newYork("2026-03-08", "03:00"), "03-08T07:00");
  assert.equal(newYork("2026-11-01", "00:30"), "11-01T04:30");
  assert.equal(newYork("2026-11-01", "01:30"), "11-01T05:30"); // happens twice, the first counts
  assert.equal(newYork("2026-11-01", "03:00"), "11-01T08:00");
  assert.equal(timeExists("2026-03-08", "02:30", "America/New_York"), false);
  assert.equal(timeExists("2026-03-08", "03:30", "America/New_York"), true);
  const repeats = (time: string, day = "2027-11-07", zone = "America/Chicago") =>
    timeRepeats(day, time, zone);
  assert.deepEqual(
    ["00:59", "01:00", "01:59", "02:00"].map((time) => repeats(time)),
    [...[false, true, true, false]],
  );
  assert.equal(repeats("01:30", "2027-11-08"), false);
  assert.equal(repeats("01:30", "2027-11-07", "America/Phoenix"), false);
  // There the clocks go back by half an hour.
  assert.equal(repeats("01:45", "2027-04-04", "Australia/Lord_Howe"), true);
  assert.equal(formatTime("14:30"), "2:30 PM");
  assert.equal(formatTime("00:05"), "12:05 AM");
});

test("a week starts on Monday", () => {
  assert.equal(weekStart("2026-03-09"), "2026-03-09");
  assert.equal(weekStart("2026-03-15"), "2026-03-09");
});

test("input is checked field by field, and unknown fields are dropped", () => {
  const shape = {
    name: text("Name", { max: 5 }),
    due: optional(day("Due")),
    kind: choice("Kind", { a: "A" }, "a"),
    lines: list("Lines", { quantity: quantity("Quantity") }, { min: 1 }),
  };
  const good = { name: " Ann ", kind: "a", lines: [{ quantity: 150 }], extra: 1 };
  assert.deepEqual(check(shape, good), {
    name: "Ann",
    due: null,
    kind: "a",
    lines: [{ quantity: 150 }],
  });
  const problems = findProblems(shape, {
    name: "Too long",
    kind: "toString",
    lines: [{ quantity: 1.5 }],
  });
  assert.deepEqual(Object.keys(problems).sort(), ["kind", "lines.0.quantity", "name"]);
  assert.deepEqual(Object.keys(findProblems(shape, null)).sort(), ["kind", "lines", "name"]);
});

test("pictures must really be the kind they claim to be", () => {
  const shape = { logo: picture("Logo") };
  const problem = (logo: string) => findProblems(shape, { logo }).logo;
  assert.equal(problem("data:image/png;base64,iVBORw0KGgoAAAA="), undefined);
  assert.ok(problem("data:image/png;base64,PHN2Zz4="));
  assert.ok(problem("data:image/svg+xml;base64,PHN2Zz4="));
  assert.ok(problem("https://example.com/logo.png"));
});

test("a text that a spreadsheet would run as a formula stays text in a saved file", () => {
  for (const start of ["=", "+", "-", "@", "\t", "\r"]) {
    const [cell = ""] = toCsv([[`${start}HYPERLINK("x")`]]).split("\r\n");
    assert.match(cell, /^"?'/, `starts with ${JSON.stringify(start)}`);
  }
  assert.equal(
    toCsv([["=1+1", "Ann = Bob", -5, 'say "hi"']]),
    `'=1+1,Ann = Bob,-5,"say ""hi"""\r\n`,
  );
});
