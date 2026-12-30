import assert from "node:assert/strict";
import { describe, test } from "node:test";
import {
  addMonths,
  cancelBy,
  dayOfMonth,
  decisionTone,
  endIfCancelled,
  isDue,
  keptUntil,
  lateNote,
  yearlyCents,
} from "./rules.ts";
import type { Contract } from "./schema.ts";

const BOOKS: Contract = {
  id: "books",
  version: 1,
  createdAt: "",
  updatedAt: "",
  name: "Bookkeeping software",
  kind: "software",
  costCents: 540_00,
  termMonths: 12,
  renewsOn: "2027-01-10",
  dayOfMonth: 10,
  noticeDays: 14,
  autoRenews: true,
  howToCancel: "",
  state: "active",
  endsOn: null,
  reason: "",
};

const contract = (changes: Partial<Contract> = {}): Contract => ({
  ...BOOKS,
  dayOfMonth: dayOfMonth(changes.renewsOn ?? BOOKS.renewsOn),
  ...changes,
});

describe("the last day to cancel", () => {
  test("is the renewal date less the notice, across months, years and leap days", () => {
    const lastDay = (renewsOn: string, noticeDays: number) =>
      cancelBy(contract({ renewsOn, noticeDays }));
    assert.equal(lastDay("2027-01-10", 14), "2026-12-27");
    assert.equal(lastDay("2027-01-10", 0), "2027-01-10");
    assert.equal(lastDay("2028-03-01", 1), "2028-02-29");
    assert.equal(lastDay("2027-03-01", 1), "2027-02-28");
    assert.equal(lastDay("2027-03-31", 30), "2027-03-01");
    assert.equal(lastDay("2028-03-30", 30), "2028-02-29");
    assert.equal(lastDay("2029-01-01", 365), "2028-01-02"); // 2028 has 366 days
  });

  test("asks for a decision from 30 days before it until there is one", () => {
    const due = (today: string, changes: Partial<Contract> = {}) =>
      isDue(contract(changes), today, 30);
    assert.equal(due("2026-11-26"), false); // 31 days left
    assert.equal(due("2026-11-27"), true); // 30 days left
    assert.equal(due("2026-12-27"), true);
    assert.equal(due("2028-06-01"), true); // long past
    assert.equal(due("2026-12-27", { state: "cancelled" }), false);
  });
});

describe("the cost for a year", () => {
  const yearly = (costCents: number, termMonths: number) => yearlyCents({ costCents, termMonths });

  test("is rounded half up to a cent", () => {
    assert.equal(yearly(89_00, 1), 1068_00);
    assert.equal(yearly(540_00, 12), 540_00);
    assert.equal(yearly(100_00, 7), 171_43);
    assert.equal(yearly(1000_01, 24), 500_01); // 500.005
    assert.equal(yearly(1, 24), 1); // half a cent
    assert.equal(yearly(1, 25), 0); // just under half a cent
    assert.equal(yearly(0, 7), 0);
  });

  test("equals exact whole number arithmetic for every term and up to the largest cost", () => {
    const largest = 100_000_000_000;
    const costs = [1, 2, 3, 5, 7, 99, 101, 12_345, 99_999, 1_234_567, 87_654_321];
    for (let termMonths = 1; termMonths <= 120; termMonths += 1) {
      for (const cost of [...costs, ...costs.map((less) => largest - less), largest]) {
        const months = BigInt(termMonths);
        const exact = (BigInt(cost) * 24n + months) / (months * 2n);
        assert.equal(BigInt(yearly(cost, termMonths)), exact, `${cost} for ${termMonths} months`);
      }
    }
  });
});

describe("month ends", () => {
  test("use the last day of a short month and go back to the wanted day after it", () => {
    assert.equal(addMonths("2027-01-31", 1, 31), "2027-02-28");
    assert.equal(addMonths("2028-01-31", 1, 31), "2028-02-29");
    assert.equal(addMonths("2027-02-28", 1, 31), "2027-03-31");
    assert.equal(addMonths("2027-03-31", 1, 31), "2027-04-30");
    assert.equal(addMonths("2026-12-15", 1, 15), "2027-01-15");
    assert.equal(addMonths("2026-11-30", 1, 30), "2026-12-30");
    assert.equal(addMonths("2026-12-31", 120, 31), "2036-12-31");
  });

  test("keep January 31 and February 29 as they were meant", () => {
    const january = contract({ renewsOn: "2027-01-31" });
    assert.equal(keptUntil(january, "2027-01-20"), "2028-01-31");

    let leap = contract({ renewsOn: "2028-02-29" });
    const dates = [2029, 2030, 2031, 2032].map(() => {
      leap = { ...leap, renewsOn: keptUntil(leap, leap.renewsOn) };
      return leap.renewsOn;
    });
    assert.deepEqual(dates, ["2029-02-28", "2030-02-28", "2031-02-28", "2032-02-29"]);
  });
});

describe("the date after keeping", () => {
  const kept = (termMonths: number, today = "2027-01-01") =>
    keptUntil(contract({ termMonths }), today);

  test("is whole terms later, and at least a year", () => {
    assert.equal(kept(12), "2028-01-10");
    assert.equal(kept(1), "2028-01-10");
    assert.equal(kept(36), "2030-01-10");
    assert.equal(kept(7), "2028-03-10"); // two terms of seven months
  });

  test("is after today, also when it was forgotten for years", () => {
    assert.equal(kept(12, "2029-02-01"), "2030-01-10");
    assert.equal(kept(12, "2029-01-10"), "2030-01-10"); // today is not after today
    assert.equal(kept(1, "2029-02-01"), "2029-02-10");
  });
});

describe("the end after cancelling", () => {
  const ends = (today: string, changes: Partial<Contract> = {}) =>
    endIfCancelled(contract(changes), today);

  test("is the renewal date, or the first later one that can still be cancelled", () => {
    assert.equal(ends("2026-12-27"), "2027-01-10");
    assert.equal(ends("2026-12-28"), "2028-01-10");
    assert.equal(ends("2026-12-28", { termMonths: 1 }), "2027-02-10");
    assert.equal(ends("2027-01-28", { termMonths: 1 }), "2027-03-10"); // too late for February
    const monthEnd = { renewsOn: "2027-01-31", termMonths: 1, noticeDays: 0 };
    assert.equal(ends("2027-03-05", monthEnd), "2027-03-31");
  });

  test("is not put off when it does not renew by itself", () => {
    assert.equal(ends("2026-12-28", { autoRenews: false }), "2027-01-10");
    assert.equal(ends("2027-02-01", { autoRenews: false }), "2027-02-01"); // it already ran out
  });
});

describe("the last day to cancel has passed", () => {
  const LAST_DAY = "2026-12-27";
  const THE_DAY_AFTER = "2026-12-28";

  test("only counts from the day after it", () => {
    assert.equal(lateNote(BOOKS, LAST_DAY), null);
    assert.equal(decisionTone(BOOKS, LAST_DAY), "warn");
    assert.equal(decisionTone(BOOKS, THE_DAY_AFTER), "bad");
  });

  test("warns about another term only when it renews by itself", () => {
    const passed = "The last day to cancel was Dec 27, 2026";
    assert.equal(
      lateNote(BOOKS, THE_DAY_AFTER),
      `${passed}, so they may charge you for another term.`,
    );
    assert.equal(lateNote(contract({ autoRenews: false }), THE_DAY_AFTER), `${passed}.`);
  });
});
